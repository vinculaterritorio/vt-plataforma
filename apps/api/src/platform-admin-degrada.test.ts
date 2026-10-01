/**
 * Si la capacidad no se puede resolver, se DENIEGA — y el resto de la API sigue.
 *
 * El middleware corre en forRoutes('*'), así que su try/catch decide dos cosas a
 * la vez: qué pasa con la ruta de plataforma y qué pasa con todas las demás.
 * Relanzar convertiría un hipo del pool en 500 en toda la API; devolver true
 * concedería poder de plataforma justo cuando la base no puede desmentirlo.
 *
 * Esta rama tenía cobertura CERO: una revisión adversarial comprobó que cambiar
 * `platformAdmin = false` por `= true` dentro del catch dejaba las siete pruebas
 * del cableado en verde. Una rama de autorización sin prueba es una rama que
 * nadie ha visto fallar.
 *
 * Vive en su propio archivo porque vi.mock se iza a todo el módulo: aquí
 * `isPlatformAdmin` SIEMPRE lanza, y eso invalidaría las demás pruebas.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

vi.mock("./db/platform-admin.repository", async (original) => {
  const real = (await original()) as Record<string, unknown>;
  return {
    ...real,
    isPlatformAdmin: async () => {
      throw new Error("timeout de conexión simulado");
    },
  };
});

import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { MARIA_VT_IDENTITY, MEMBERSHIP_MARIA_UNACH, ORG_UNACH } from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID = "5f000000-0000-4000-8000-00000000d001";

describe("C-16: cuando la capacidad no se puede resolver", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  /** Repone `platform_admin` como estaba; se llama en afterAll (#149). */
  let restaurarAdmins: () => Promise<void>;

  const pedir = (ruta: string) =>
    fetch(`${baseUrl}/api/v1${ruta}`, { headers: { cookie: `vt_sid=${SID}` } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    await app.get(SessionService).registerFixture(SID, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });

    // La fila existe: si la capacidad se resolviera, esto daría 200. Que dé 403
    // es lo que prueba que el fallo deniega en vez de conceder.
    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    restaurarAdmins = await aislarPlatformAdmin(migrador, [MARIA_VT_IDENTITY]);
  });

  afterAll(async () => {
    await restaurarAdmins();
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("la ruta de plataforma deniega con 403, no revienta con 500", async () => {
    const res = await pedir("/admin/organizations");

    expect(res.status, "un fallo al resolver la capacidad no puede conceder ni reventar").toBe(403);
    expect(((await res.json()) as any).error.code).toBe("VT_AUTH_FORBIDDEN");
  });

  it("el resto de la API sigue funcionando: el fallo no se propaga", async () => {
    // Misma sesión, ruta de dominio con membresía real. Si el middleware
    // relanzara, esto sería 500 y la caída sería total, no parcial.
    const res = await pedir("/needs");

    expect(res.status, "el fallo de la capacidad tumbó una ruta que no la usa").toBe(200);
    expect(Array.isArray(await res.json())).toBe(true);
  });

  it("GET /session responde, con la capacidad en false", async () => {
    const res = await pedir("/session");

    expect(res.status).toBe(200);
    expect(((await res.json()) as any).platformAdmin).toBe(false);
  });
});
