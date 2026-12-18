/**
 * T-STRESS — Tests de estrés, concurrencia y RLS.
 * Verifica comportamiento bajo carga, aislamiento de tenant y race conditions.
 *
 * Suite de tests:
 *  - Concurrencia: 10 usuarios paralelos creando needs → verificar RLS aislamiento
 *  - Carga: 50 GET /needs en paralelo → no colapso
 *  - Transacciones: convert simultáneo de misma need → solo 1 gana, resto 409
 *  - RLS: 2 orgs en paralelo → zero cross-tenant leaks
 *
 * Configuración:
 *  - Timeout en fetches: 30s (para evitar hanging tests)
 *  - Retry logic: hasta 2 intentos en caso de flakiness
 *  - Logging: cada operación se registra para debuggear fallos
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
// (Aquí se importaba también `getPool`, para buscar en el `beforeAll` la
// membresía de representante de María en la UnACh. Desde #333 esa membresía no
// registra necesidades y la prueba crea la suya en una segunda empresa, con la
// conexión de fixtures: ya nadie lo llama.)
import { SessionService, closePool, withTx, withTenantContext, type Tx } from "@vt/auth";
import type { RequestContext } from "@vt/contracts";
import { AppModule } from "./app.module";
import { enOrganizacion } from "./pruebas/en-organizacion";
import {
  ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  RODRIGO_VT_IDENTITY,
  MARIA_VT_IDENTITY,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { Pool } from "pg";

/**
 * La SEGUNDA empresa de la prueba de aislamiento, y la membresía de María en
 * ella. Son de esta prueba: se crean en `beforeAll` y se borran en `afterAll`.
 *
 * #333 (0085): hasta el 07-10-2026 el segundo lado era la UnACh, con la
 * membresía de María como representante empresarial de una universidad (…016
 * del seed). Una universidad ya no registra necesidades, así que el aislamiento
 * se mide entre dos empresas. No se usa una del corpus: Consultora Andes tiene
 * la membresía REVOCADA de María que otras pruebas necesitan revocada.
 */
const ORG_SEGUNDA_EMPRESA = "57e55000-0000-4000-8000-0000000000e2";
const MEMBRESIA_SEGUNDA_EMPRESA = "57e55000-0000-4000-8000-0000000000a2";

const RUN = `stress-${Date.now().toString(36)}`;
type Row = Record<string, unknown>;

// Configuración global
const FETCH_TIMEOUT_MS = 30_000; // 30s timeout para fetches
const DEBUG = process.env.TEST_DEBUG === "1";

/**
 * Log condicional: solo si TEST_DEBUG=1
 */
function dbg(label: string, data?: unknown) {
  if (DEBUG) {
    console.log(`[${RUN}] ${label}`, data !== undefined ? data : "");
  }
}

/**
 * Fetch con timeout y retry logic
 */
async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  retries = 1,
): Promise<Response> {
  let lastError: Error | undefined;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      return response;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < retries) {
        dbg(`Fetch retry: attempt ${attempt} failed, retrying...`, lastError.message);
        await new Promise((r) => setTimeout(r, 100 * attempt)); // backoff
      }
    }
  }
  throw lastError || new Error("Unknown fetch error");
}

/**
 * SELECT bajo tenant (vt_app + RLS): la misma vía que usan los servicios.
 */
const pgTenant = <T>(organizationId: string, fn: (t: Tx) => Promise<T>): Promise<T> =>
  withTx((tx) => withTenantContext(tx, { organizationId } as unknown as RequestContext, fn));

describe("T-STRESS — Concurrencia, carga y RLS", () => {
  let app: INestApplication;
  let baseUrl: string;
  let sessionService: SessionService;
  let mariaRepresentativeMembershipId: string;

  // Tracking para limpieza
  const createdNeeds: { id: string; orgId: string }[] = [];

  /** Conexión de fixtures (dueño de las tablas): crea y retira la segunda empresa. */
  let migradorDeFixtures: Pool;

  const retirarSegundaEmpresa = async () => {
    const enLaSegunda = (sql: string, params: unknown[] = []) =>
      enOrganizacion(migradorDeFixtures, ORG_SEGUNDA_EMPRESA, sql, params);
    await enLaSegunda(`DELETE FROM field_origin WHERE organization_id = $1`, [ORG_SEGUNDA_EMPRESA]);
    await enLaSegunda(`DELETE FROM challenge WHERE organization_id = $1`, [ORG_SEGUNDA_EMPRESA]);
    await enLaSegunda(`DELETE FROM need WHERE organization_id = $1`, [ORG_SEGUNDA_EMPRESA]);
    await enLaSegunda(`DELETE FROM audit_event WHERE organization_id = $1`, [ORG_SEGUNDA_EMPRESA]);
    await migradorDeFixtures.query(`DELETE FROM vt_session WHERE organization_id = $1`, [
      ORG_SEGUNDA_EMPRESA,
    ]);
    await enLaSegunda(`DELETE FROM membership WHERE organization_id = $1`, [ORG_SEGUNDA_EMPRESA]);
    await migradorDeFixtures.query(`DELETE FROM organization WHERE id = $1`, [ORG_SEGUNDA_EMPRESA]);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);

    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;

    sessionService = app.get(SessionService);

    // La segunda empresa y la membresía de María en ella: una empresa con su
    // representante, que es quien puede registrar (need.create). Se retira
    // primero lo que una corrida cortada a la mitad haya dejado.
    migradorDeFixtures = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL!, max: 1 });
    await retirarSegundaEmpresa();
    await migradorDeFixtures.query(
      `INSERT INTO organization (id, legal_name, kind) VALUES ($1, 'Prueba de estrés · segunda empresa', 'empresa')`,
      [ORG_SEGUNDA_EMPRESA],
    );
    // Con el inquilino de la organización (0073, #254): membership se escribe
    // sólo en la organización del contexto.
    await enOrganizacion(
      migradorDeFixtures,
      ORG_SEGUNDA_EMPRESA,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'representante_empresarial', 'active')`,
      [MEMBRESIA_SEGUNDA_EMPRESA, MARIA_VT_IDENTITY, ORG_SEGUNDA_EMPRESA],
    );
    mariaRepresentativeMembershipId = MEMBRESIA_SEGUNDA_EMPRESA;

    // Sesión para Rodrigo (Agrícola) — puede crear needs
    await sessionService.registerFixture("11111111-1111-4111-8111-111111111111", {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Stress",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });

    // Sesión para María en la SEGUNDA empresa de la prueba (ver arriba).
    await sessionService.registerFixture("22222222-2222-4222-8222-222222222222", {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Stress",
      organizationId: ORG_SEGUNDA_EMPRESA,
      membershipId: mariaRepresentativeMembershipId,
      role: "representante_empresarial",
    });
  });

  afterAll(async () => {
    // Limpieza exacta por IDs propios — RLS-aware (withTx + withTenantContext)
    const orgs = new Set(createdNeeds.map((n) => n.orgId));
    dbg(`Cleanup: ${createdNeeds.length} needs en ${orgs.size} orgs`);

    // N-7 (#335): desde la 0106 el rol de la aplicación no tiene DELETE sobre
    // `need` ni `challenge` (I-21). La limpieza va como el PROPIETARIO, con el
    // inquilino de cada organización (FORCE), y un fallo NO se traga: una
    // limpieza que falla en silencio deja filas que tumban otras pruebas.
    const fallos: string[] = [];
    for (const orgId of orgs) {
      const needIds = createdNeeds.filter((n) => n.orgId === orgId).map((n) => n.id);
      if (needIds.length === 0) continue;
      try {
        // Los desafíos primero (clave challenge.need_id → need.id).
        const delChal = await enOrganizacion(
          migradorDeFixtures,
          orgId,
          "DELETE FROM challenge WHERE need_id = ANY($1::uuid[])",
          [needIds],
        );
        const delNeeds = await enOrganizacion(migradorDeFixtures, orgId, "DELETE FROM need WHERE id = ANY($1::uuid[])", [
          needIds,
        ]);
        dbg(`Cleanup org ${orgId}`, { desafios: delChal.rowCount, necesidades: delNeeds.rowCount });
      } catch (err) {
        fallos.push(`${orgId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    try {
      await retirarSegundaEmpresa();
    } finally {
      await migradorDeFixtures.end();
    }

    await app.close();
    await closePool();
    if (fallos.length > 0) throw new Error(`La limpieza de T-STRESS falló: ${fallos.join("; ")}`);
  });

  // ────────────────────────────────────────────────────────── Concurrencia
  describe("Concurrencia — 10 usuarios paralelos creando needs", () => {
    it("T-STRESS-C1: 10 usuarios en Agrícola, cada uno crea 1 need → todos retornan 201", async () => {
      dbg("Starting T-STRESS-C1: 10 concurrent POSTs to /needs");
      const promises: Promise<Response>[] = [];

      // Lanzar 10 requests en paralelo
      for (let i = 0; i < 10; i++) {
        const promise = fetchWithTimeout(
          `${baseUrl}/api/v1/needs`,
          {
            method: "POST",
            headers: {
              cookie: "vt_sid=11111111-1111-4111-8111-111111111111",
              "content-type": "application/json",
            },
            body: JSON.stringify({
              // Calidad en origen: comuna del catálogo (San Carlos) y sector.
              communeCut: "16301", sectorCode: "salud",
              title: `[${RUN}] Concurrencia test ${i}`,
              description: `Usuario paralelo ${i}`,
              territory: "Concurrencia",
            }),
          },
          2, // retry once
        );
        promises.push(promise);
      }

      const results = await Promise.all(promises);

      // Verificar y logging
      let successCount = 0;
      const failedIndices: number[] = [];

      for (let idx = 0; idx < results.length; idx++) {
        const status = results[idx].status;
        if (status === 201) {
          successCount++;
          dbg(`Request ${idx}: 201 OK`);
        } else {
          failedIndices.push(idx);
          const text = await results[idx].clone().text().catch(() => "(no body)");
          dbg(`Request ${idx}: ${status}`, text);
        }
      }

      expect(successCount, `Expected 10 successful requests, got ${successCount}`).toBe(10);
      expect(failedIndices.length, `Failed requests: ${failedIndices.join(", ")}`).toBe(0);

      // Recolectar IDs creados
      const bodies = await Promise.all(results.map((r) => r.json().catch(() => ({}))));
      let collectedCount = 0;
      for (let idx = 0; idx < bodies.length; idx++) {
        const body = bodies[idx] as any;
        if (body.id) {
          createdNeeds.push({ id: body.id, orgId: ORG_AGRICOLA_LAS_VEGAS });
          collectedCount++;
          dbg(`Collected need ID: ${body.id}`);
        } else {
          dbg(`Warning: No ID in response ${idx}`, body);
        }
      }

      expect(collectedCount, `Collected ${collectedCount} IDs, expected 10`).toBe(10);
      dbg("T-STRESS-C1 completed", { total: createdNeeds.length });
    });
  });

  // ────────────────────────────────────────────────────────── Carga
  describe("Carga — 50 GET /needs en paralelo", () => {
    it("T-STRESS-L1: 50 GETs paralelos de /needs → todos regresan 200 en <5s, array válido", async () => {
      dbg("Starting T-STRESS-L1: 50 concurrent GETs to /needs");
      const promises: Promise<Response>[] = [];

      for (let i = 0; i < 50; i++) {
        promises.push(
          fetchWithTimeout(
            `${baseUrl}/api/v1/needs`,
            {
              headers: { cookie: "vt_sid=11111111-1111-4111-8111-111111111111" },
            },
            2,
          ),
        );
      }

      const startTime = Date.now();
      const results = await Promise.all(promises);
      const elapsed = Date.now() - startTime;
      dbg(`All 50 fetches completed in ${elapsed}ms`);

      // Todos deben retornar 200
      let successCount = 0;
      const failedIndices: number[] = [];
      for (let idx = 0; idx < results.length; idx++) {
        if (results[idx].status === 200) {
          successCount++;
        } else {
          failedIndices.push(idx);
          dbg(`GET ${idx}: ${results[idx].status}`);
        }
      }
      expect(successCount, `Expected 50 successful GETs, got ${successCount}`).toBe(50);
      expect(failedIndices.length, `Failed GETs: ${failedIndices.join(", ")}`).toBe(0);

      // Parsear y validar structure
      const bodies = await Promise.all(results.map((r) => r.json().catch(() => [])));
      let validArrayCount = 0;
      for (let idx = 0; idx < bodies.length; idx++) {
        const body = bodies[idx];
        if (Array.isArray(body)) {
          validArrayCount++;
        } else {
          dbg(`Body ${idx} is not an array:`, typeof body);
        }
      }
      expect(validArrayCount, `Expected 50 valid arrays, got ${validArrayCount}`).toBe(50);

      // Debe completar en un tiempo razonable (<5s)
      expect(elapsed, `Load test took ${elapsed}ms, expected <5000ms`).toBeLessThan(5000);
      dbg("T-STRESS-L1 completed", { elapsed, totalResponses: results.length });
    });
  });

  // ────────────────────────────────────────────────────────── Transacciones
  describe("Transacciones — Race condition en convert", () => {
    it("T-STRESS-TX1: convert simultáneo de misma need → solo 1 gana (201), resto 409", async () => {
      dbg("Starting T-STRESS-TX1: race condition test");

      // 1. Crear 1 need
      const createRes = await fetchWithTimeout(
        `${baseUrl}/api/v1/needs`,
        {
          method: "POST",
          headers: {
            cookie: "vt_sid=11111111-1111-4111-8111-111111111111",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            // Calidad en origen: comuna del catálogo (San Carlos) y sector.
            communeCut: "16301", sectorCode: "salud",
            title: `[${RUN}] Race condition test`,
            description: "Para convertir simultáneamente",
          }),
        },
        2,
      );

      if (createRes.status !== 201) {
        const body = await createRes.text();
        throw new Error(`Failed to create need for race test: ${createRes.status} ${body}`);
      }

      const need = (await createRes.json()) as any;
      const needId = need.id;
      dbg(`Created need for race test: ${needId}`);
      createdNeeds.push({ id: needId, orgId: ORG_AGRICOLA_LAS_VEGAS });

      // 2. Lanzar 5 converts en paralelo sobre el mismo needId
      dbg(`Launching 5 concurrent converts on need ${needId}`);
      const convertPromises = Array.from({ length: 5 }, (_, i) =>
        fetchWithTimeout(
          `${baseUrl}/api/v1/needs/${needId}/actions/convert`,
          {
            method: "POST",
            headers: {
              cookie: "vt_sid=11111111-1111-4111-8111-111111111111",
              "content-type": "application/json",
            },
            body: JSON.stringify({
              title: `Desafío race condition ${i}`,
            }),
          },
          1,
        ),
      );

      const convertResults = await Promise.all(convertPromises);

      // Contar 201 y 409 con logging
      const codes = convertResults.map((r) => r.status);
      const created = codes.filter((c) => c === 201).length;
      const conflicts = codes.filter((c) => c === 409).length;
      const other = codes.filter((c) => c !== 201 && c !== 409).length;

      dbg(`Convert results:`, { created, conflicts, other, codes });

      expect(created, `Expected 1 convert to succeed (201), got ${created}`).toBe(1);
      expect(conflicts, `Expected 4 converts to fail with 409, got ${conflicts}`).toBe(4);
      expect(other, `Unexpected status codes: ${codes.filter((c) => c !== 201 && c !== 409).join(", ")}`).toBe(0);

      // Verificar en PG que existe exactamente 1 challenge para esa need
      const challenges = (await pgTenant(ORG_AGRICOLA_LAS_VEGAS, async (t) =>
        t.query("SELECT id FROM challenge WHERE need_id = $1", [needId]),
      )) as Row[];

      expect(challenges.length, `Expected 1 challenge in DB, found ${challenges.length}`).toBe(1);
      dbg("T-STRESS-TX1 completed", { needId, challengeCount: challenges.length });
    });
  });

  // ────────────────────────────────────────────────────────── RLS
  describe("RLS — 2 orgs en paralelo, zero cross-tenant leaks", () => {
    it("T-STRESS-RLS1: Rodrigo (Agrícola) y María (la segunda empresa) crean needs en paralelo → aislamiento total", async () => {
      dbg("Starting T-STRESS-RLS1: RLS isolation test (Rodrigo + María)");

      // 1. Crear 3 needs en Agrícola (Rodrigo)
      dbg("Phase 1: Rodrigo creates 3 needs in Agrícola");
      const agricolaPromises = Array.from({ length: 3 }, (_, i) =>
        fetchWithTimeout(
          `${baseUrl}/api/v1/needs`,
          {
            method: "POST",
            headers: {
              cookie: "vt_sid=11111111-1111-4111-8111-111111111111",
              "content-type": "application/json",
            },
            body: JSON.stringify({
              // Calidad en origen: comuna del catálogo (San Carlos) y sector.
              communeCut: "16301", sectorCode: "salud",
              title: `[${RUN}-AGRICOLA] RLS test ${i}`,
              description: "Agrícola RLS test",
            }),
          },
          2,
        ),
      );

      const agricolaResults = await Promise.all(agricolaPromises);

      // Recolectar IDs
      const agricolaIds: string[] = [];
      let agricolaCreatedCount = 0;

      // Procesar Agrícola
      for (let idx = 0; idx < agricolaResults.length; idx++) {
        const r = agricolaResults[idx];
        if (r.status === 201) {
          agricolaCreatedCount++;
          const body = (await r.json()) as any;
          if (body.id) {
            agricolaIds.push(body.id);
            createdNeeds.push({ id: body.id, orgId: ORG_AGRICOLA_LAS_VEGAS });
            dbg(`Rodrigo created need ${idx}: ${body.id}`);
          }
        } else {
          dbg(`Rodrigo failed to create need ${idx}: ${r.status}`);
        }
      }

      // Verificar que se crearon todas
      expect(agricolaCreatedCount, `Rodrigo created ${agricolaCreatedCount} needs, expected 3`).toBe(3);
      expect(agricolaIds.length, `Collected ${agricolaIds.length} IDs, expected 3`).toBe(3);
      dbg(`Rodrigo's needs: [${agricolaIds.join(", ")}]`);

      // 2. Rodrigo (Agrícola) lista needs → ve sus propias
      dbg("Phase 2: Rodrigo lists his needs");
      const rodrigoListRes = await fetchWithTimeout(
        `${baseUrl}/api/v1/needs`,
        {
          headers: { cookie: "vt_sid=11111111-1111-4111-8111-111111111111" },
        },
        2,
      );

      if (rodrigoListRes.status !== 200) {
        throw new Error(`Rodrigo list failed: ${rodrigoListRes.status}`);
      }

      const rodrigoNeeds = (await rodrigoListRes.json()) as unknown[];
      const rodrigoNeedIds = rodrigoNeeds
        .map((n: any) => n.id)
        .filter((id: string | undefined): id is string => Boolean(id));
      dbg(`Rodrigo sees ${rodrigoNeedIds.length} needs (first 5):`, rodrigoNeedIds.slice(0, 5));

      // Verificar que ve sus propias needs (todas las 3)
      let seeAgricola = 0;
      for (const id of agricolaIds) {
        if (rodrigoNeedIds.includes(id)) {
          seeAgricola++;
          dbg(`✓ Rodrigo sees his own need: ${id}`);
        } else {
          dbg(`✗ Rodrigo DOES NOT see his own need: ${id}`);
        }
      }
      expect(seeAgricola, `Rodrigo sees ${seeAgricola} of his needs, expected 3`).toBe(3);

      // 3. María (la segunda empresa) crea 2 needs (para verificar RLS aislamiento)
      dbg("Phase 3: María creates 2 needs in the second company");
      const unachPromises = Array.from({ length: 2 }, (_, i) =>
        fetchWithTimeout(
          `${baseUrl}/api/v1/needs`,
          {
            method: "POST",
            headers: {
              cookie: "vt_sid=22222222-2222-4222-8222-222222222222",
              "content-type": "application/json",
            },
            body: JSON.stringify({
              // Calidad en origen: comuna del catálogo (San Carlos) y sector.
              communeCut: "16301", sectorCode: "salud",
              title: `[${RUN}-UNACH] RLS test ${i}`,
              description: "Andes RLS test",
            }),
          },
          2,
        ),
      );

      const unachResults = await Promise.all(unachPromises);
      const unachIds: string[] = [];
      let unachCreatedCount = 0;

      for (let idx = 0; idx < unachResults.length; idx++) {
        const r = unachResults[idx];
        dbg(`María request ${idx}: status ${r.status}`);
        if (r.status === 201) {
          unachCreatedCount++;
          const body = (await r.json()) as any;
          if (body.id) {
            unachIds.push(body.id);
            createdNeeds.push({ id: body.id, orgId: ORG_SEGUNDA_EMPRESA });
            dbg(`María created need ${idx}: ${body.id}`);
          }
        } else {
          const errorBody = await r.clone().text().catch(() => "(no body)");
          dbg(`María creation failed ${idx}:`, { status: r.status, body: errorBody });
        }
      }

      expect(unachCreatedCount, `María created ${unachCreatedCount} needs, expected 2`).toBe(2);
      expect(unachIds.length, `Collected ${unachIds.length} UnACh IDs, expected 2`).toBe(2);
      dbg(`María's needs: [${unachIds.join(", ")}]`);

      // 4. María (la segunda empresa) lista needs
      dbg("Phase 4: María lists her needs");
      const mariaListRes = await fetchWithTimeout(
        `${baseUrl}/api/v1/needs`,
        {
          headers: { cookie: "vt_sid=22222222-2222-4222-8222-222222222222" },
        },
        2,
      );

      if (mariaListRes.status !== 200) {
        throw new Error(`María list failed: ${mariaListRes.status}`);
      }

      const mariaNeeds = (await mariaListRes.json()) as unknown[];
      const mariaNeedIds = mariaNeeds
        .map((n: any) => n.id)
        .filter((id: string | undefined): id is string => Boolean(id));
      dbg(`María sees ${mariaNeedIds.length} needs (first 5):`, mariaNeedIds.slice(0, 5));

      // 5. RLS isolation test: María debe ver solo sus propias needs
      dbg("Phase 5: Verify RLS isolation");

      // María debe ver sus propias needs (todas las 2)
      let seeMariaOwnNeeds = 0;
      for (const id of unachIds) {
        if (mariaNeedIds.includes(id)) {
          seeMariaOwnNeeds++;
          dbg(`✓ María sees her own need: ${id}`);
        } else {
          dbg(`✗ María DOES NOT see her own need: ${id}`);
        }
      }
      expect(seeMariaOwnNeeds, `María sees ${seeMariaOwnNeeds} of her needs, expected 2`).toBe(2);

      // María NO debe ver las de Rodrigo (RLS aislamiento)
      let seeAgricolaMaría = 0;
      for (const id of agricolaIds) {
        if (mariaNeedIds.includes(id)) {
          seeAgricolaMaría++;
          dbg(`✗ LEAK: María SEES Rodrigo's need: ${id}`);
        } else {
          dbg(`✓ María correctly does NOT see Rodrigo's need: ${id}`);
        }
      }
      expect(seeAgricolaMaría, `María sees ${seeAgricolaMaría} of Rodrigo's needs, expected 0 (RLS leak!)`).toBe(0);

      // Rodrigo también NO debe ver las de María
      dbg("Phase 6: Verify Rodrigo doesn't see María's needs");
      const rodrigoListRes2 = await fetchWithTimeout(
        `${baseUrl}/api/v1/needs`,
        {
          headers: { cookie: "vt_sid=11111111-1111-4111-8111-111111111111" },
        },
        2,
      );
      const rodrigoNeeds2 = (await rodrigoListRes2.json()) as unknown[];
      const rodrigoNeedIds2 = rodrigoNeeds2
        .map((n: any) => n.id)
        .filter((id: string | undefined): id is string => Boolean(id));

      let seeUnachRodrigo = 0;
      for (const id of unachIds) {
        if (rodrigoNeedIds2.includes(id)) {
          seeUnachRodrigo++;
          dbg(`✗ LEAK: Rodrigo SEES María's need: ${id}`);
        } else {
          dbg(`✓ Rodrigo correctly does NOT see María's need: ${id}`);
        }
      }
      expect(seeUnachRodrigo, `Rodrigo sees ${seeUnachRodrigo} of María's needs, expected 0 (RLS leak!)`).toBe(0);

      dbg("T-STRESS-RLS1 completed", { agricolaCount: agricolaIds.length, unachCount: unachIds.length });
    });
  });
});
