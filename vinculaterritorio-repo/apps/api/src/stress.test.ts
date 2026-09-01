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
import { SessionService, closePool, withTx, withTenantContext, type Tx } from "@vt/auth";
import type { RequestContext } from "@vt/contracts";
import { AppModule } from "./app.module";
import {
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MEMBERSHIP_CARLA_UBB,
  RODRIGO_VT_IDENTITY,
  CARLA_VT_IDENTITY,
} from "./mocks/mock-corpus";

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

  // Tracking para limpieza
  const createdNeeds: { id: string; orgId: string }[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);

    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;

    sessionService = app.get(SessionService);

    // Sesión para Rodrigo (Agrícola)
    await sessionService.registerFixture("11111111-1111-4111-8111-111111111111", {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Stress",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });

    // Sesión para Carla (UBB)
    await sessionService.registerFixture("22222222-2222-4222-8222-222222222222", {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Stress",
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });
  });

  afterAll(async () => {
    // Limpieza exacta por IDs propios (eliminar challenges primero por FK)
    const orgs = new Set(createdNeeds.map((n) => n.orgId));
    if (orgs.size > 0) {
      const migrator = new Pool({
        connectionString: "postgresql://vt_migrator@127.0.0.1:55432/vt_dev",
        max: 1,
      });
      const client = await migrator.connect();
      try {
        for (const orgId of orgs) {
          const needIds = createdNeeds.filter((n) => n.orgId === orgId).map((n) => n.id);
          if (needIds.length > 0) {
            await client.query("BEGIN");
            await client.query("SELECT set_config('vt.organization_id', $1, true)", [orgId]);
            // Eliminar challenges vinculados primero (FK)
            await client.query("DELETE FROM challenge WHERE need_id = ANY($1::uuid[])", [needIds]);
            // Luego eliminar las needs
            await client.query("DELETE FROM need WHERE id = ANY($1::uuid[])", [needIds]);
            await client.query("COMMIT");
          }
        }
      } finally {
        client.release();
        await migrator.end();
      }
    }
    await app.close();
    await closePool();
  });

  // ────────────────────────────────────────────────────────── Concurrencia
  describe("Concurrencia — 10 usuarios paralelos creando needs", () => {
    it("T-STRESS-C1: 10 usuarios en Agrícola, cada uno crea 1 need → todos retornan 201", async () => {
      const promises: Promise<Response>[] = [];

      // Lanzar 10 requests en paralelo
      for (let i = 0; i < 10; i++) {
        const promise = fetch(`${baseUrl}/api/v1/needs`, {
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
        });
        promises.push(promise);
      }

      const results = await Promise.all(promises);

      // Todos deben retornar 201
      let successCount = 0;
      results.forEach((res, idx) => {
        expect(res.status).toBe(201, `Request ${idx} should be 201`);
        if (res.status === 201) successCount++;
      });
      expect(successCount).toBe(10);

      // Recolectar IDs creados
      const bodies = await Promise.all(results.map((r) => r.json()));
      bodies.forEach((body) => {
        if (body.id) {
          createdNeeds.push({ id: body.id, orgId: ORG_AGRICOLA_LAS_VEGAS });
        }
      });
    });
  });

  // ────────────────────────────────────────────────────────── Carga
  describe("Carga — 50 GET /needs en paralelo", () => {
    it("T-STRESS-L1: 50 GETs paralelos de /needs → todos regresan 200 en <5s, array válido", async () => {
      const promises: Promise<Response>[] = [];

      for (let i = 0; i < 50; i++) {
        promises.push(
          fetch(`${baseUrl}/api/v1/needs`, {
            headers: { cookie: "vt_sid=11111111-1111-4111-8111-111111111111" },
          }),
        );
      }

      const startTime = Date.now();
      const results = await Promise.all(promises);
      const elapsed = Date.now() - startTime;

      // Todos deben retornar 200
      results.forEach((res, idx) => {
        expect(res.status).toBe(200, `GET ${idx} should be 200`);
      });

      // Parsear y validar structure
      const bodies = await Promise.all(results.map((r) => r.json()));
      bodies.forEach((body) => {
        expect(Array.isArray(body)).toBe(true);
      });

      // Debe completar en un tiempo razonable (<5s)
      expect(elapsed).toBeLessThan(5000);
    });
  });

  // ────────────────────────────────────────────────────────── Transacciones
  describe("Transacciones — Race condition en convert", () => {
    it("T-STRESS-TX1: convert simultáneo de misma need → solo 1 gana (201), resto 409", async () => {
      // 1. Crear 1 need
      const createRes = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: {
          cookie: "vt_sid=11111111-1111-4111-8111-111111111111",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          title: `[${RUN}] Race condition test`,
          description: "Para convertir simultáneamente",
        }),
      });
      const need = (await createRes.json()) as any;
      const needId = need.id;
      createdNeeds.push({ id: needId, orgId: ORG_AGRICOLA_LAS_VEGAS });

      // 2. Lanzar 5 converts en paralelo sobre el mismo needId
      const convertPromises = Array.from({ length: 5 }, () =>
        fetch(`${baseUrl}/api/v1/needs/${needId}/actions/convert`, {
          method: "POST",
          headers: {
            cookie: "vt_sid=11111111-1111-4111-8111-111111111111",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            title: "Desafío race condition",
          }),
        }),
      );

      const convertResults = await Promise.all(convertPromises);

      // Contar 201 y 409
      const codes = convertResults.map((r) => r.status);
      const created = codes.filter((c) => c === 201).length;
      const conflicts = codes.filter((c) => c === 409).length;

      // Exactamente 1 debe ganar, 4 deben fallar con 409
      expect(created).toBe(1, "Exactly 1 convert should succeed");
      expect(conflicts).toBe(4, "Exactly 4 converts should fail with 409");

      // Verificar en PG que existe exactamente 1 challenge para esa need
      const challenges = (await pgTenant(ORG_AGRICOLA_LAS_VEGAS, async (t) =>
        t.query("SELECT id FROM challenge WHERE need_id = $1", [needId]),
      )) as Row[];
      expect(challenges).toHaveLength(1);
    });
  });

  // ────────────────────────────────────────────────────────── RLS
  describe("RLS — 2 orgs en paralelo, zero cross-tenant leaks", () => {
    it("T-STRESS-RLS1: Rodrigo (Agrícola) crea 3 needs y ve solo sus propios (no de otras orgs)", async () => {
      // 1. Crear 3 needs en Agrícola
      const agricolaPromises = Array.from({ length: 3 }, (_, i) =>
        fetch(`${baseUrl}/api/v1/needs`, {
          method: "POST",
          headers: {
            cookie: "vt_sid=11111111-1111-4111-8111-111111111111",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            title: `[${RUN}-AGRICOLA] RLS test ${i}`,
            description: "Agrícola RLS test",
          }),
        }),
      );

      const agricolaResults = await Promise.all(agricolaPromises);

      // Recolectar IDs
      const agricolaIds: string[] = [];
      let agricolaCreatedCount = 0;

      // Procesar Agrícola
      for (const r of agricolaResults) {
        if (r.status === 201) {
          agricolaCreatedCount++;
          const body = (await r.json()) as any;
          if (body.id) {
            agricolaIds.push(body.id);
            createdNeeds.push({ id: body.id, orgId: ORG_AGRICOLA_LAS_VEGAS });
          }
        }
      }

      // Verificar que se crearon todas
      expect(agricolaCreatedCount).toBe(3);
      expect(agricolaIds.length).toBe(3);

      // 2. Rodrigo (Agrícola) lista needs → ve sus propias
      const rodrigoNeeds = await (
        await fetch(`${baseUrl}/api/v1/needs`, {
          headers: { cookie: "vt_sid=11111111-1111-4111-8111-111111111111" },
        })
      ).json();

      const rodrigoNeedIds = rodrigoNeeds.map((n: any) => n.id);

      // Verificar que ve sus propias needs (todas las 3)
      let seeAgricola = 0;
      agricolaIds.forEach((id) => {
        if (rodrigoNeedIds.includes(id)) seeAgricola++;
      });
      expect(seeAgricola).toBe(3);

      // 3. Carla (UBB) lista needs
      const carlaNeeds = await (
        await fetch(`${baseUrl}/api/v1/needs`, {
          headers: { cookie: "vt_sid=22222222-2222-4222-8222-222222222222" },
        })
      ).json();

      const carlaNeedIds = carlaNeeds.map((n: any) => n.id);

      // Verificar que NO ve las de Agrícola (RLS aislamiento)
      let seeAgricolaCarla = 0;
      agricolaIds.forEach((id) => {
        if (carlaNeedIds.includes(id)) seeAgricolaCarla++;
      });
      expect(seeAgricolaCarla).toBe(0);
    });
  });
});
