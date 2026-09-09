/**
 * T-QA — matriz de aceptación por rol (login OIDC real → OpenAPI).
 * Contrato: gobernanza/MATRIZ_ACEPTACION_VS01.md. Cero registerFixture.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import type { AddressInfo } from "node:net";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { startOIDCMockServer } from "./modules/auth/oidc-mock.server";
import {
  MARIA_SUB,
  RODRIGO_SUB,
  CARLA_SUB,
  ORG_UNACH,
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_MARIA_ANDES_REVOKED,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MEMBERSHIP_CARLA_UBB,
  NEED_FRAMBUESA_UNACH,
  NEED_MIEL_AGRICOLA,
} from "./mocks/mock-corpus";

const TITLE_FRAMBUESA = "Pérdidas post-cosecha en productores de frambuesa";
const TITLE_MIEL = "Trazabilidad de origen en miel";

function cookieHeader(sid: string): Record<string, string> {
  return { cookie: `vt_sid=${sid}` };
}

function extractSid(res: Response): string {
  const list =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : [res.headers.get("set-cookie") ?? ""];
  const joined = list.join("\n");
  expect(joined.toLowerCase()).toContain("httponly");
  expect(joined.toLowerCase()).toMatch(/samesite=lax/i);
  const m = /vt_sid=([a-f0-9-]+)/i.exec(joined);
  expect(m?.[1]).toBeTruthy();
  return m![1];
}

async function loginViaOidc(baseUrl: string, loginHint: string): Promise<string> {
  process.env.OIDC_REDIRECT_URI = `${baseUrl}/api/v1/auth/callback`;

  const loginRes = await fetch(
    `${baseUrl}/api/v1/auth/login?login_hint=${encodeURIComponent(loginHint)}`,
    { redirect: "manual" },
  );
  expect(loginRes.status, `login ${loginHint}`).toBe(302);
  const authorizeUrl = loginRes.headers.get("location");
  expect(authorizeUrl).toBeTruthy();

  const authzRes = await fetch(authorizeUrl!, { redirect: "manual" });
  expect(authzRes.status, `authorize ${loginHint} (picker HTML = hint inválido)`).toBe(302);
  const callbackUrl = authzRes.headers.get("location");
  expect(callbackUrl).toMatch(/\/api\/v1\/auth\/callback\?/);

  const cbRes = await fetch(callbackUrl!, { redirect: "manual" });
  expect(cbRes.status, `callback ${loginHint}`).toBe(302);
  return extractSid(cbRes);
}

describe("T-QA: matriz aceptación por rol (OIDC → API)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let oidc: ReturnType<typeof startOIDCMockServer>;
  const envBackup: Record<string, string | undefined> = {};

  it("POST logout desde UI revoca la sesion y borra la cookie", async () => {
    const sid = await loginViaOidc(baseUrl, MARIA_SUB);
    const response = await fetch(baseUrl + "/api/v1/auth/logout", {
      method: "POST", headers: cookieHeader(sid), redirect: "manual",
    });
    expect(response.status).toBe(200);
    expect((await response.json()).logoutUrl).toContain("/login");
    expect(response.headers.get("set-cookie")).toMatch(/vt_sid=;/);
    expect(response.headers.get("set-cookie")).toMatch(/Expires=Thu, 01 Jan 1970/i);
    const after = await fetch(baseUrl + "/api/v1/session", { headers: cookieHeader(sid) });
    expect(after.status).toBe(401);
  });

  it("rechaza destinos externos y consume state antes de canjear", async () => {
    process.env.OIDC_REDIRECT_URI = baseUrl + "/api/v1/auth/callback";
    const login = await fetch(baseUrl + "/api/v1/auth/login?login_hint=" + encodeURIComponent(MARIA_SUB) + "&redirect_to=" + encodeURIComponent("//outside.invalid/"), { redirect: "manual" });
    const authorize = await fetch(login.headers.get("location")!, { redirect: "manual" });
    const callback = authorize.headers.get("location")!;
    const response = await fetch(callback, { redirect: "manual" });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).not.toContain("outside.invalid");
    await app.get(SessionService).destroySession(extractSid(response));
    const replay = await fetch(callback, { redirect: "manual" });
    expect(replay.status).toBe(401);
    const secondLogin = await fetch(baseUrl + "/api/v1/auth/login", { redirect: "manual" });
    const state = new URL(secondLogin.headers.get("location")!).searchParams.get("state");
    const badCallback = baseUrl + "/api/v1/auth/callback?code=invalid&state=" + state;
    expect((await fetch(badCallback)).status).toBe(401);
    const retry = await fetch(badCallback);
    expect(retry.status).toBe(401);
    expect((await retry.json()).error.message).toContain("ya expir");
  });

  beforeAll(async () => {
    envBackup.AUTH0_DOMAIN = process.env.AUTH0_DOMAIN;
    envBackup.OIDC_REDIRECT_URI = process.env.OIDC_REDIRECT_URI;
    envBackup.AUTH0_CLIENT_ID = process.env.AUTH0_CLIENT_ID;
    envBackup.AUTH0_CLIENT_SECRET = process.env.AUTH0_CLIENT_SECRET;

    oidc = startOIDCMockServer(0);
    if (!oidc.listening) {
      await new Promise<void>((resolve, reject) => {
        oidc.once("listening", () => resolve());
        oidc.once("error", reject);
      });
    }
    const oidcPort = (oidc.address() as AddressInfo).port;
    process.env.AUTH0_DOMAIN = `http://127.0.0.1:${oidcPort}`;
    process.env.AUTH0_CLIENT_ID = "vt-local-dev";
    process.env.AUTH0_CLIENT_SECRET = "vt-local-dev-secret";

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);

    const address = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
    process.env.OIDC_REDIRECT_URI = `${baseUrl}/api/v1/auth/callback`;

    // La factory de OAuthService horneó AUTH0_DOMAIN (OIDC efímero). redirect_uri
    // del token no lo valida el mock; login() lee OIDC_REDIRECT_URI en vivo.
    void app.get(SessionService);
  });

  afterAll(async () => {
    await app.close();
    await new Promise<void>((resolve) => oidc.close(() => resolve()));
    await closePool();
    for (const [k, v] of Object.entries(envBackup)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("sin cookie → 401 VT_AUTH_REQUIRED (no 400)", async () => {
    const res = await fetch(`${baseUrl}/api/v1/needs`);
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("VT_AUTH_REQUIRED");
  });

  describe("María Fuentes", () => {
    let sid: string;

    beforeAll(async () => {
      sid = await loginViaOidc(baseUrl, MARIA_SUB);
    });

    it("login OIDC → cookie vt_sid; session displayName del seed; activeContext null", async () => {
      const res = await fetch(`${baseUrl}/api/v1/session`, { headers: cookieHeader(sid) });
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        displayName: string;
        activeContext: unknown;
      };
      expect(body.displayName).toBe("María Fuentes");
      expect(body.displayName).not.toBe("Mock User");
      expect(body.activeContext).toBeNull();
    });

    it("GET /contexts = 3 activas; revocada excluida", async () => {
      const res = await fetch(`${baseUrl}/api/v1/contexts`, { headers: cookieHeader(sid) });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { membershipId: string; role: string }[];
      expect(Array.isArray(body)).toBe(true);
      const ids = body.map((c) => c.membershipId);
      expect(ids).toEqual(expect.arrayContaining([MEMBERSHIP_MARIA_UNACH, MEMBERSHIP_MARIA_ST_NUBLE]));
      expect(ids).not.toContain(MEMBERSHIP_MARIA_ANDES_REVOKED);
      expect(ids).toHaveLength(3);
    });

    it("activate Andes revocada → 403 VT_CONTEXT_INVALID", async () => {
      const res = await fetch(`${baseUrl}/api/v1/contexts/actions/activate`, {
        method: "POST",
        headers: { ...cookieHeader(sid), "content-type": "application/json" },
        body: JSON.stringify({ membershipId: MEMBERSHIP_MARIA_ANDES_REVOKED }),
      });
      expect(res.status).toBe(403);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe("VT_CONTEXT_INVALID");
    });

    it("activate UnACh 200; organizationId atacante ignorado; needs = frambuesa", async () => {
      const res = await fetch(`${baseUrl}/api/v1/contexts/actions/activate`, {
        method: "POST",
        headers: { ...cookieHeader(sid), "content-type": "application/json" },
        body: JSON.stringify({
          membershipId: MEMBERSHIP_MARIA_UNACH,
          organizationId: "org-atacante",
        }),
      });
      expect(res.status).toBe(200);
      const session = (await res.json()) as {
        displayName: string;
        activeContext: { organizationId: string; role: string };
      };
      expect(session.displayName).toBe("María Fuentes");
      expect(session.activeContext.organizationId).toBe(ORG_UNACH);
      expect(session.activeContext.role).toBe("gestor_institucional");

      const needsRes = await fetch(`${baseUrl}/api/v1/needs`, { headers: cookieHeader(sid) });
      expect(needsRes.status).toBe(200);
      const needs = (await needsRes.json()) as { id: string; title: string; territory: string }[];
      expect(Array.isArray(needs)).toBe(true);
      expect(needs.some((n) => "total" in (n as object))).toBe(false);
      const seed = needs.filter((n) => n.id === NEED_FRAMBUESA_UNACH);
      expect(seed).toHaveLength(1);
      expect(seed[0].title).toBe(TITLE_FRAMBUESA);
      expect(seed[0].territory).toBe("San Carlos");
      expect(needs.some((n) => n.id === NEED_MIEL_AGRICOLA)).toBe(false);
    });

    // R-2 (2026-09-01): la aserción original `needs.toEqual([])` era frágil en
    // vt_dev COMPARTIDA (sesiones manuales legítimas crean drafts en ST Ñuble).
    // El intento de CB2-6 es NO-FUGA cross-tenant, no "cero filas": se afirma
    // que las needs del seed de UnACh y Agrícola jamás aparecen bajo ST.
    it("ST Ñuble → GET /needs sin fuga cross-tenant (CB2-6)", async () => {
      const act = await fetch(`${baseUrl}/api/v1/contexts/actions/activate`, {
        method: "POST",
        headers: { ...cookieHeader(sid), "content-type": "application/json" },
        body: JSON.stringify({ membershipId: MEMBERSHIP_MARIA_ST_NUBLE }),
      });
      expect(act.status).toBe(200);
      const st = (await act.json()) as { activeContext: { organizationId: string; role: string } };
      expect(st.activeContext.organizationId).toBe(ORG_ST_NUBLE);
      expect(st.activeContext.role).toBe("gestor_regional");

      const needsRes = await fetch(`${baseUrl}/api/v1/needs`, { headers: cookieHeader(sid) });
      expect(needsRes.status).toBe(200);
      const needs = (await needsRes.json()) as { id: string; title: string }[];
      expect(Array.isArray(needs)).toBe(true);
      expect(needs.some((n) => n.id === NEED_FRAMBUESA_UNACH)).toBe(false);
      expect(needs.some((n) => n.id === NEED_MIEL_AGRICOLA)).toBe(false);
      expect(needs.some((n) => n.title === TITLE_FRAMBUESA || n.title === TITLE_MIEL)).toBe(false);
    });

    it("UnACh: POST /needs 403 — el ingreso es de la industria (C1 Brief L35)", async () => {
      const act = await fetch(`${baseUrl}/api/v1/contexts/actions/activate`, {
        method: "POST",
        headers: { ...cookieHeader(sid), "content-type": "application/json" },
        body: JSON.stringify({ membershipId: MEMBERSHIP_MARIA_UNACH }),
      });
      expect(act.status).toBe(200);

      const created = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: { ...cookieHeader(sid), "content-type": "application/json" },
        body: JSON.stringify({
          title: "Acopio en Chillán (T-QA)",
          description: "Texto original del borrador T-QA.",
          territory: "Chillán",
        }),
      });
      expect(created.status).toBe(403);
      const body = (await created.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe("VT_AUTH_FORBIDDEN");
      expect(body.error.message).toContain("industria");
    });

    it("logout → cookie muerta", async () => {
      const out = await fetch(`${baseUrl}/api/v1/auth/logout`, {
        headers: cookieHeader(sid),
        redirect: "manual",
      });
      expect([302, 303]).toContain(out.status);
      const after = await fetch(`${baseUrl}/api/v1/session`, { headers: cookieHeader(sid) });
      expect(after.status).toBe(401);
    });
  });

  describe("Rodrigo Pérez", () => {
    let sid: string;

    beforeAll(async () => {
      sid = await loginViaOidc(baseUrl, RODRIGO_SUB);

      // Cleanup: eliminar membresías extras creadas en sesiones anteriores
      // Rodrigo debe tener SOLO MEMBERSHIP_RODRIGO_AGRICOLA
      const migrator = new Pool({
        connectionString: process.env.DATABASE_MIGRATION_URL,
        max: 1,
      });
      try {
        // Usar uuid hardcodeado para Rodrigo (RODRIGO_VT_IDENTITY del mock-corpus)
        // NO confiar en la query de authentication_identity, puede fallar
        const RODRIGO_VT_IDENTITY = "00000000-0000-4000-8000-000000000032";

        await migrator.query("SELECT pg_advisory_lock(909004)");
        try {
          // Eliminar TODAS las membresías de Rodrigo excepto la que necesita
          const result = await migrator.query(
            `DELETE FROM membership WHERE vt_identity_id = $1 AND id != $2`,
            [RODRIGO_VT_IDENTITY, MEMBERSHIP_RODRIGO_AGRICOLA],
          );
          console.log(`✓ Cleanup: deleted ${result.rowCount} extra memberships for Rodrigo`);
        } finally {
          await migrator.query("SELECT pg_advisory_unlock(909004)");
        }
      } finally {
        await migrator.end();
      }

      // Activar contexto al inicio para todos los tests
      const actRes = await fetch(`${baseUrl}/api/v1/contexts/actions/activate`, {
        method: "POST",
        headers: { ...cookieHeader(sid), "content-type": "application/json" },
        body: JSON.stringify({ membershipId: MEMBERSHIP_RODRIGO_AGRICOLA }),
      });
      if (actRes.status !== 200) {
        throw new Error(`Failed to activate context in beforeAll: ${actRes.status}`);
      }
    });

    it("login → displayName seed; 1 contexto Agrícola; needs = miel", async () => {
      const sessionRes = await fetch(`${baseUrl}/api/v1/session`, { headers: cookieHeader(sid) });
      expect(sessionRes.status).toBe(200);
      const session = (await sessionRes.json()) as { displayName: string; activeContext: unknown };
      expect(session.displayName).toBe("Rodrigo Pérez");
      // Contexto ya fue activado en beforeAll, así que no es null
      expect(session.activeContext).not.toBeNull();

      const ctxRes = await fetch(`${baseUrl}/api/v1/contexts`, { headers: cookieHeader(sid) });
      expect(ctxRes.status).toBe(200);
      const ctxs = (await ctxRes.json()) as { membershipId: string; organizationId: string }[];
      expect(ctxs).toHaveLength(1);
      expect(ctxs[0].membershipId).toBe(MEMBERSHIP_RODRIGO_AGRICOLA);
      expect(ctxs[0].organizationId).toBe(ORG_AGRICOLA_LAS_VEGAS);

      const act = await fetch(`${baseUrl}/api/v1/contexts/actions/activate`, {
        method: "POST",
        headers: { ...cookieHeader(sid), "content-type": "application/json" },
        body: JSON.stringify({ membershipId: MEMBERSHIP_RODRIGO_AGRICOLA }),
      });
      expect(act.status).toBe(200);

      const needsRes = await fetch(`${baseUrl}/api/v1/needs`, { headers: cookieHeader(sid) });
      expect(needsRes.status).toBe(200);
      const needs = (await needsRes.json()) as { id: string; title: string; territory: string }[];
      expect(needs.some((n) => n.id === NEED_MIEL_AGRICOLA)).toBe(true);
      expect(needs.find((n) => n.id === NEED_MIEL_AGRICOLA)?.title).toBe(TITLE_MIEL);
      expect(needs.find((n) => n.id === NEED_MIEL_AGRICOLA)?.territory).toBe("Quillón");
      expect(needs.some((n) => n.id === NEED_FRAMBUESA_UNACH)).toBe(false);
    });

    it("GET need UnACh → 404", async () => {
      const res = await fetch(`${baseUrl}/api/v1/needs/${NEED_FRAMBUESA_UNACH}`, {
        headers: cookieHeader(sid),
      });
      expect(res.status).toBe(404);
    });

    it("POST /needs 201 draft+private Ñuble; PATCH no toca originalText ni visibility", async () => {
      const created = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: { ...cookieHeader(sid), "content-type": "application/json" },
        body: JSON.stringify({
          title: "Frío de campo para arándano en Bulnes",
          description: "Texto original: falta cadena de frío en origen para el arándano de Bulnes.",
          territory: "Bulnes",
        }),
      });
      expect(created.status).toBe(201);
      const need = (await created.json()) as {
        id: string;
        status: string;
        visibility: string;
        originalText: string | null;
        title: string;
        territory: string;
      };
      expect(need.status).toBe("draft");
      expect(need.visibility).toBe("private");
      expect(need.territory).toBe("Bulnes");
      expect(need.originalText).toBe(
        "Texto original: falta cadena de frío en origen para el arándano de Bulnes.",
      );

      const patched = await fetch(`${baseUrl}/api/v1/needs/${need.id}`, {
        method: "PATCH",
        headers: { ...cookieHeader(sid), "content-type": "application/json" },
        body: JSON.stringify({
          title: "Frío de campo para arándano en Bulnes (editado)",
          description: "Descripción editada.",
          visibility: "public",
        }),
      });
      expect(patched.status).toBe(200);
      const after = (await patched.json()) as {
        title: string;
        originalText: string | null;
        visibility: string;
      };
      expect(after.title).toBe("Frío de campo para arándano en Bulnes (editado)");
      expect(after.originalText).toBe(
        "Texto original: falta cadena de frío en origen para el arándano de Bulnes.",
      );
      expect(after.visibility).toBe("private");
    });
  });

  describe("Carla Muñoz", () => {
    it("login → UBB; GET /needs []; no ve UnACh ni Agrícola", async () => {
      const sid = await loginViaOidc(baseUrl, CARLA_SUB);
      const sessionRes = await fetch(`${baseUrl}/api/v1/session`, { headers: cookieHeader(sid) });
      expect(sessionRes.status).toBe(200);
      const session = (await sessionRes.json()) as { displayName: string };
      expect(session.displayName).toBe("Carla Muñoz");

      const ctxRes = await fetch(`${baseUrl}/api/v1/contexts`, { headers: cookieHeader(sid) });
      const ctxs = (await ctxRes.json()) as { membershipId: string; organizationId: string }[];
      expect(ctxs).toHaveLength(1);
      expect(ctxs[0].membershipId).toBe(MEMBERSHIP_CARLA_UBB);
      expect(ctxs[0].organizationId).toBe(ORG_UBB);

      const act = await fetch(`${baseUrl}/api/v1/contexts/actions/activate`, {
        method: "POST",
        headers: { ...cookieHeader(sid), "content-type": "application/json" },
        body: JSON.stringify({ membershipId: MEMBERSHIP_CARLA_UBB }),
      });
      expect(act.status).toBe(200);

      const needsRes = await fetch(`${baseUrl}/api/v1/needs`, { headers: cookieHeader(sid) });
      expect(needsRes.status).toBe(200);
      const needs = (await needsRes.json()) as { id: string }[];
      expect(needs).toEqual([]);

      const unach = await fetch(`${baseUrl}/api/v1/needs/${NEED_FRAMBUESA_UNACH}`, {
        headers: cookieHeader(sid),
      });
      expect(unach.status).toBe(404);
      const agricola = await fetch(`${baseUrl}/api/v1/needs/${NEED_MIEL_AGRICOLA}`, {
        headers: cookieHeader(sid),
      });
      expect(agricola.status).toBe(404);
    });
  });
});
