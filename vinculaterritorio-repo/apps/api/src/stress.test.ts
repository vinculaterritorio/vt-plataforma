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
