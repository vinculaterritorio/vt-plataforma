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
// `getPool` lo trae origin/main y el automerge lo perdio: se quedo con ESTA linea
// de import, que es la de HEAD, y con el cuerpo del remoto, que si lo llama -- dos
// veces, en el beforeAll, para buscar la membresia de representante de Maria en vez
// de fijarla por un ID del seed. Sin `getPool` el archivo NO COMPILA: «Cannot find
// name getPool» en `turbo run typecheck`. Ni HEAD ni el remoto estaban rotos; el
// merge automatico si, y en un archivo que nadie marco como conflicto.
import { SessionService, closePool, getPool, withTx, withTenantContext, type Tx } from "@vt/auth";
import type { RequestContext } from "@vt/contracts";
import { AppModule } from "./app.module";
import { enOrganizacion } from "./pruebas/en-organizacion";
import {
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  RODRIGO_VT_IDENTITY,
  MARIA_VT_IDENTITY,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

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

    // Evita depender de un ID fijo del seed: requiere membresía ACTIVA con
    // permiso de ingreso para need.create.
    // Con el inquilino de UnACh (0075, #263): sin autoridad, cero filas.
    const membershipRow = await enOrganizacion<{ id: string }>(
      getPool(),
      ORG_UNACH,
      `SELECT id
         FROM active_membership
        WHERE vt_identity_id = $1
          AND organization_id = $2
          AND role = 'representante_empresarial'
        LIMIT 1`,
      [MARIA_VT_IDENTITY, ORG_UNACH],
    );

    if (membershipRow.rows[0]?.id) {
      mariaRepresentativeMembershipId = membershipRow.rows[0].id;
    } else {
      // Con el inquilino de UnACh (0073, #254): membership se escribe sólo en la
      // organización del contexto.
      const inserted = await enOrganizacion<{ id: string }>(
        getPool(),
        ORG_UNACH,
        `INSERT INTO membership (vt_identity_id, organization_id, role, status)
         VALUES ($1, $2, 'representante_empresarial', 'active')
         RETURNING id`,
        [MARIA_VT_IDENTITY, ORG_UNACH],
      );
      mariaRepresentativeMembershipId = inserted.rows[0]!.id;
    }

    // Sesión para Rodrigo (Agrícola) — puede crear needs
    await sessionService.registerFixture("11111111-1111-4111-8111-111111111111", {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Stress",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });

    // Sesión para María (UnACh) — usa membresía representante_empresarial existente del seed
    // (membresía 000...0016 existe en seed-dev.sql)
    await sessionService.registerFixture("22222222-2222-4222-8222-222222222222", {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Stress",
      organizationId: ORG_UNACH,
      membershipId: mariaRepresentativeMembershipId,
      role: "representante_empresarial",
    });
  });

  afterAll(async () => {
    // Limpieza exacta por IDs propios — RLS-aware (withTx + withTenantContext)
    const orgs = new Set(createdNeeds.map((n) => n.orgId));
    dbg(`Cleanup: ${createdNeeds.length} needs en ${orgs.size} orgs`);

    for (const orgId of orgs) {
      const needIds = createdNeeds.filter((n) => n.orgId === orgId).map((n) => n.id);
      if (needIds.length > 0) {
        try {
          // Eliminar challenges primero (por FK: challenge.need_id → need.id)
          await pgTenant(orgId, async (tx) => {
            const delChal = (await tx.query("DELETE FROM challenge WHERE need_id = ANY($1::uuid[])", [
              needIds,
            ])) as unknown[];
            dbg(`Deleted challenges for org ${orgId}`, {
              needCount: needIds.length,
              deletedChallenges: delChal.length,
            });
          });

          // Luego eliminar needs
          await pgTenant(orgId, async (tx) => {
            const delNeeds = (await tx.query("DELETE FROM need WHERE id = ANY($1::uuid[])", [
              needIds,
            ])) as unknown[];
            dbg(`Deleted needs for org ${orgId}`, {
              deletedNeeds: delNeeds.length,
            });
          });
        } catch (err) {
          console.error(`Cleanup error for org ${orgId}:`, err);
        }
      }
    }

    await app.close();
    await closePool();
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
    it("T-STRESS-RLS1: Rodrigo (Agrícola) y María (UnACh) crean needs en paralelo → aislamiento total", async () => {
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

      // 3. María (UnACh) crea 2 needs (para verificar RLS aislamiento)
      dbg("Phase 3: María creates 2 needs in UnACh");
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
              title: `[${RUN}-UNACH] RLS test ${i}`,
              description: "UnACh RLS test",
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
            createdNeeds.push({ id: body.id, orgId: ORG_UNACH });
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

      // 4. María (UnACh) lista needs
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
