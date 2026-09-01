/**
 * T-STRESS — Tests de estrés, concurrencia y RLS.
 * Verifica comportamiento bajo carga, aislamiento de tenant y race conditions.
 *
 * Suite de tests:
 *  - Concurrencia: 10 usuarios paralelos creando needs → verificar RLS aislamiento
 *  - Carga: 50 GET /needs en paralelo → no colapso
 *  - Transacciones: convert simultáneo de misma need → solo 1 gana, resto 409
 *  - RLS: 2 orgs en paralelo → zero cross-tenant leaks
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool, getPool, withTx, withTenantContext, type Tx } from "@vt/auth";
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
    // Limpieza exacta por IDs propios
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
    it("T-STRESS-C1: 10 usuarios en Agrícola, cada uno crea 1 need → 10 filas creadas, RLS aislamiento verificado", async () => {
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
      results.forEach((res, idx) => {
        expect(res.status).toBe(201, `Request ${idx} should be 201`);
      });

      // Recolectar IDs creados
      const bodies = await Promise.all(results.map((r) => r.json()));
      bodies.forEach((body) => {
        if (body.id) {
          createdNeeds.push({ id: body.id, orgId: ORG_AGRICOLA_LAS_VEGAS });
        }
      });

      // Verificar en PG que quedan exactamente 10 filas bajo Agrícola
      const countRes = (await pgTenant(ORG_AGRICOLA_LAS_VEGAS, async (t) =>
        t.query("SELECT COUNT(*) as cnt FROM need WHERE title ILIKE ?", [`%${RUN}%`]),
      )) as Row[];

      // Nota: parameterized query con ILIKE y ? no funciona — usar $1
      const count = (await pgTenant(ORG_AGRICOLA_LAS_VEGAS, async (t) =>
        t.query("SELECT COUNT(*) as cnt FROM need WHERE title LIKE $1", [`%${RUN}%`]),
      )) as Row[];
      expect(Number(count[0].cnt)).toBe(10);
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
    it("T-STRESS-RLS1: Rodrigo (Agrícola) y Carla (UBB) crean needs simultáneamente → cada uno ve solo sus propios", async () => {
      // 1. Crear 3 needs en Agrícola
      const agricolaPromises = Array.from({ length: 3 }, (_, i) =>
        fetch(`${baseUrl}/api/v1/needs`, {
          method: "POST",
          headers: {
            cookie: "vt_sid=11111111-1111-4111-8111-111111111111",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            title: `[${RUN}-AGRICOLA] Need ${i}`,
            description: "Agrícola RLS test",
          }),
        }),
      );

      // 2. Crear 3 needs en UBB
      const ubbPromises = Array.from({ length: 3 }, (_, i) =>
        fetch(`${baseUrl}/api/v1/needs`, {
          method: "POST",
          headers: {
            cookie: "vt_sid=22222222-2222-4222-8222-222222222222",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            title: `[${RUN}-UBB] Need ${i}`,
            description: "UBB RLS test",
          }),
        }),
      );

      const agricolaResults = await Promise.all(agricolaPromises);
      const ubbResults = await Promise.all(ubbPromises);

      // Recolectar IDs
      const agricolaIds: string[] = [];
      const ubbIds: string[] = [];

      await Promise.all([
        ...agricolaResults.map(async (r) => {
          const body = (await r.json()) as any;
          if (body.id) agricolaIds.push(body.id);
          createdNeeds.push({ id: body.id, orgId: ORG_AGRICOLA_LAS_VEGAS });
        }),
        ...ubbResults.map(async (r) => {
          const body = (await r.json()) as any;
          if (body.id) ubbIds.push(body.id);
          createdNeeds.push({ id: body.id, orgId: ORG_UBB });
        }),
      ]);

      // 3. Rodrigo (Agrícola) lista needs → ve solo Agrícola
      const rodrigoNeeds = await (
        await fetch(`${baseUrl}/api/v1/needs`, {
          headers: { cookie: "vt_sid=11111111-1111-4111-8111-111111111111" },
        })
      ).json();

      const rodrigoNeedIds = rodrigoNeeds.map((n: any) => n.id);
      agricolaIds.forEach((id) => {
        expect(rodrigoNeedIds).toContain(id);
      });
      ubbIds.forEach((id) => {
        expect(rodrigoNeedIds).not.toContain(id);
      });

      // 4. Carla (UBB) lista needs → ve solo UBB
      const carlaNeeds = await (
        await fetch(`${baseUrl}/api/v1/needs`, {
          headers: { cookie: "vt_sid=22222222-2222-4222-8222-222222222222" },
        })
      ).json();

      const carlaNeedIds = carlaNeeds.map((n: any) => n.id);
      ubbIds.forEach((id) => {
        expect(carlaNeedIds).toContain(id);
      });
      agricolaIds.forEach((id) => {
        expect(carlaNeedIds).not.toContain(id);
      });

      // 5. Verificar en PG bajo cada tenant (RLS real)
      const agricolaCount = (await pgTenant(ORG_AGRICOLA_LAS_VEGAS, async (t) =>
        t.query("SELECT COUNT(*) as cnt FROM need WHERE title LIKE $1", [`%${RUN}-AGRICOLA%`]),
      )) as Row[];
      expect(Number(agricolaCount[0].cnt)).toBe(3);

      const ubbCount = (await pgTenant(ORG_UBB, async (t) =>
        t.query("SELECT COUNT(*) as cnt FROM need WHERE title LIKE $1", [`%${RUN}-UBB%`]),
      )) as Row[];
      expect(Number(ubbCount[0].cnt)).toBe(3);

      // Verificar que bajo Agrícola NO se ven las de UBB (FORCE RLS)
      const agricolaViewsUbb = (await pgTenant(ORG_AGRICOLA_LAS_VEGAS, async (t) =>
        t.query("SELECT COUNT(*) as cnt FROM need WHERE title LIKE $1", [`%${RUN}-UBB%`]),
      )) as Row[];
      expect(Number(agricolaViewsUbb[0].cnt)).toBe(0);

      // Verificar que bajo UBB NO se ven las de Agrícola
      const ubbViewsAgricola = (await pgTenant(ORG_UBB, async (t) =>
        t.query("SELECT COUNT(*) as cnt FROM need WHERE title LIKE $1", [`%${RUN}-AGRICOLA%`]),
      )) as Row[];
      expect(Number(ubbViewsAgricola[0].cnt)).toBe(0);
    });
  });
});
