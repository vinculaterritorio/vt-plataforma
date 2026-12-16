/**
 * Cobertura OpenAPI de `GET|PATCH /admin/practicas/politicas` (#477 / M07 UX).
 * La UI /admin/practicas queda fuera de alcance; el contrato y el trinquete
 * exigen un 2xx real con filas. María con platform_admin aislada.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { MARIA_VT_IDENTITY, ORG_UNACH } from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

describe("M07 · políticas de prácticas (admin, HTTP)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let sessionService: SessionService;
  let migrator: Pool;
  let restaurarAdmins: () => Promise<void>;
  const SID = "bbbb1111-2222-4333-8444-555555550091";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;
    sessionService = app.get(SessionService);
    await sessionService.registerFixture(SID, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: "00000000-0000-4000-8000-000000000011",
      role: "gestor_institucional",
    });
    migrator = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    restaurarAdmins = await aislarPlatformAdmin(migrator, [MARIA_VT_IDENTITY]);
  });

  afterAll(async () => {
    try {
      await restaurarAdmins();
    } finally {
      await migrator.end().catch(() => undefined);
      await app.close();
      await closePool();
    }
  });

  const get = (path: string) =>
    fetch(`${baseUrl}/api/v1${path}`, { headers: { cookie: `vt_sid=${SID}` } });
  const patch = (path: string, body: unknown) =>
    fetch(`${baseUrl}/api/v1${path}`, {
      method: "PATCH",
      headers: { cookie: `vt_sid=${SID}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  it("GET /admin/practicas/politicas devuelve la fila de interruptores", async () => {
    const res = await get("/admin/practicas/politicas");
    expect(res.status, await res.clone().text()).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      allowUniversityApply: expect.any(Boolean),
      allowCompanyRegister: expect.any(Boolean),
      allowStudentApply: expect.any(Boolean),
      openMarketWithoutFramework: expect.any(Boolean),
      requireFrameworkForDirectedSlots: expect.any(Boolean),
    });
  });

  it("PATCH /admin/practicas/politicas aplica un parche parcial y lo deja como estaba", async () => {
    const antesRes = await get("/admin/practicas/politicas");
    expect(antesRes.status).toBe(200);
    const antes = (await antesRes.json()) as {
      allowUniversityApply: boolean;
      allowCompanyRegister: boolean;
      allowStudentApply: boolean;
      openMarketWithoutFramework: boolean;
      requireFrameworkForDirectedSlots: boolean;
    };

    const parche = await patch("/admin/practicas/politicas", {
      allowUniversityApply: !antes.allowUniversityApply,
    });
    expect(parche.status, await parche.clone().text()).toBe(200);
    const medio = (await parche.json()) as typeof antes;
    expect(medio.allowUniversityApply).toBe(!antes.allowUniversityApply);

    const restaura = await patch("/admin/practicas/politicas", {
      allowUniversityApply: antes.allowUniversityApply,
    });
    expect(restaura.status, await restaura.clone().text()).toBe(200);
    const despues = (await restaura.json()) as typeof antes;
    expect(despues.allowUniversityApply).toBe(antes.allowUniversityApply);
  });
});
