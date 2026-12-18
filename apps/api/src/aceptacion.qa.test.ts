/**
 * T-QA — matriz de aceptación por rol (login OIDC real → OpenAPI).
 *
 * Y VT-TST-SEC-AUTHZ-001 (P0), «probar default deny en acciones sin política
 * válida»: aquí está por los dos lados —una membresía revocada da 403
 * `VT_CONTEXT_INVALID` al activarla, y sin cookie es 401 y no 400—. Denegar por
 * defecto sólo se sabe probado cuando alguien intenta pasar sin permiso.
 * Contrato: gobernanza/MATRIZ_ACEPTACION_VS01.md. Cero registerFixture.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import type { AddressInfo } from "node:net";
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
  ORG_TERRITORIAL_CHILLAN,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_MARIA_ANDES_REVOKED,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MEMBERSHIP_CARLA_UBB,
  MEMBERSHIP_CARLA_CHILLAN,
  NEED_FRAMBUESA_UNACH,
  NEED_MIEL_AGRICOLA,
} from "./mocks/mock-corpus";
import { HOST_DE_PRUEBA, escucharEnLoopback } from "./pruebas/escuchar";

const TITLE_FRAMBUESA = "Pérdidas post-cosecha en productores de frambuesa";
const TITLE_MIEL = "Trazabilidad de origen en miel";

/*
 * `?limit=10000` en las cuatro llamadas al listado — corregido el 07-09-2026.
 *
 * Las cuatro pedían `/needs` a secas y llevaban meses en verde. Una se puso roja
 * SOLA, sin que nadie la tocara, el día que Agrícola pasó de CIEN necesidades:
 * el listado tiene tope desde el 06-09, la de la miel es del corpus —o sea la más
 * vieja, o sea la última con `ORDER BY updated_at DESC`— y se cayó de la primera
 * página.
 *
 * El defecto que eso destapó no era el tope, que está bien, sino que **el tope no
 * se decía**: cien filas de cien y cien filas de ciento tres se leen igual. Se
 * arregló con `X-Total-Count` (ver `listado-con-tope-http.test.ts`).
 *
 * Aquí lo que se mide es el AISLAMIENTO entre organizaciones, no la paginación,
 * así que estas cuatro piden todo lo que quepa. Las otras tres se cambian
 * también aunque hoy pasarían: están a una necesidad de romperse por lo mismo, y
 * arreglar sólo la que duele es esperar a que duelan las otras.
 */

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

/**
 * Activa un contexto y devuelve el sid NUEVO.
 *
 * Cambiar de contexto ROTA el identificador de sesion: un sid capturado antes
 * del cambio no sirve despues, que es justo lo que cierra la fijacion de
 * sesion. El endpoint responde con la cookie nueva; quien no la recoja se
 * queda con una sesion revocada y lee su propio 401 como fallo del producto.
 * Eso pasaba hasta el 04-09-2026 y costaba siete tests de esta matriz.
 */
async function activarContexto(
  baseUrl: string,
  sid: string,
  cuerpo: Record<string, unknown>,
): Promise<{ res: Response; sidNuevo: string }> {
  const res = await fetch(`${baseUrl}/api/v1/contexts/actions/activate`, {
    method: "POST",
    headers: { ...cookieHeader(sid), "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  if (res.status !== 200) return { res, sidNuevo: sid };
  return { res, sidNuevo: extractSid(res) };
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
    expect((await response.json()).logoutUrl).toMatch(/\/login\?reason=cerrada/);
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
    // Reutilizar el callback ya consumido NO puede devolver un envelope JSON:
    // es una navegación. Vuelve a `/login` diciendo que el enlace caducó.
    const replay = await fetch(callback, { redirect: "manual" });
    expect(replay.status).toBe(302);
    expect(replay.headers.get("location")).toContain("reason=VT_AUTH_STATE_INVALID");
    const secondLogin = await fetch(baseUrl + "/api/v1/auth/login", { redirect: "manual" });
    const state = new URL(secondLogin.headers.get("location")!).searchParams.get("state");
    const badCallback = baseUrl + "/api/v1/auth/callback?code=invalid&state=" + state;
    const primero = await fetch(badCallback, { redirect: "manual" });
    expect(primero.status).toBe(302);
    // El state se consume al primer intento: el segundo ya no lo encuentra y
    // sale por el mismo sitio, sin filtrar por qué falló exactamente.
    const retry = await fetch(badCallback, { redirect: "manual" });
    expect(retry.status).toBe(302);
    expect(retry.headers.get("location")).toContain("reason=VT_AUTH_STATE_INVALID");
  });

  beforeAll(async () => {
    envBackup.AUTH0_DOMAIN = process.env.AUTH0_DOMAIN;
    envBackup.OIDC_REDIRECT_URI = process.env.OIDC_REDIRECT_URI;
    envBackup.AUTH0_CLIENT_ID = process.env.AUTH0_CLIENT_ID;
    envBackup.AUTH0_CLIENT_SECRET = process.env.AUTH0_CLIENT_SECRET;

    oidc = startOIDCMockServer(0, HOST_DE_PRUEBA);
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
    await escucharEnLoopback(app);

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
      const activacion = await activarContexto(baseUrl, sid, {
        membershipId: MEMBERSHIP_MARIA_UNACH,
        organizationId: "org-atacante",
      });
      const res = activacion.res;
      expect(res.status).toBe(200);
      // Activar ROTA el sid: el viejo queda revocado y la sesion sigue en el nuevo.
      const sidViejo = sid;
      sid = activacion.sidNuevo;
      expect(sid).not.toBe(sidViejo);
      const session = (await res.json()) as {
        displayName: string;
        activeContext: { organizationId: string; role: string };
      };
      expect(session.displayName).toBe("María Fuentes");
      expect(session.activeContext.organizationId).toBe(ORG_UNACH);
      expect(session.activeContext.role).toBe("gestor_institucional");

      const needsRes = await fetch(`${baseUrl}/api/v1/needs?limit=10000`, { headers: cookieHeader(sid) });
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
    // vt COMPARTIDA (sesiones manuales legítimas crean drafts en ST Ñuble).
    // El intento de CB2-6 es NO-FUGA cross-tenant, no "cero filas": se afirma
    // que las needs del seed de UnACh y Agrícola jamás aparecen bajo ST.
    it("ST Ñuble → GET /needs sin fuga cross-tenant (CB2-6)", async () => {
      const activacion = await activarContexto(baseUrl, sid, { membershipId: MEMBERSHIP_MARIA_ST_NUBLE });
      const act = activacion.res;
      expect(act.status).toBe(200);
      // Activar ROTA el sid: el viejo queda revocado y la sesion sigue en el nuevo.
      const sidViejo = sid;
      sid = activacion.sidNuevo;
      expect(sid).not.toBe(sidViejo);
      const st = (await act.json()) as { activeContext: { organizationId: string; role: string } };
      expect(st.activeContext.organizationId).toBe(ORG_ST_NUBLE);
      expect(st.activeContext.role).toBe("gestor_regional");

      const needsRes = await fetch(`${baseUrl}/api/v1/needs?limit=10000`, { headers: cookieHeader(sid) });
      expect(needsRes.status).toBe(200);
      const needs = (await needsRes.json()) as { id: string; title: string }[];
      expect(Array.isArray(needs)).toBe(true);
      expect(needs.some((n) => n.id === NEED_FRAMBUESA_UNACH)).toBe(false);
      expect(needs.some((n) => n.id === NEED_MIEL_AGRICOLA)).toBe(false);
      expect(needs.some((n) => n.title === TITLE_FRAMBUESA || n.title === TITLE_MIEL)).toBe(false);
    });

    it("UnACh: POST /needs 403 — el ingreso es de la industria (C1 Brief L35)", async () => {
      const activacion = await activarContexto(baseUrl, sid, { membershipId: MEMBERSHIP_MARIA_UNACH });
      const act = activacion.res;
      expect(act.status).toBe(200);
      // Activar ROTA el sid: el viejo queda revocado y la sesion sigue en el nuevo.
      const sidViejo = sid;
      sid = activacion.sidNuevo;
      expect(sid).not.toBe(sidViejo);

      const created = await fetch(`${baseUrl}/api/v1/needs`, {
        method: "POST",
        headers: { ...cookieHeader(sid), "content-type": "application/json" },
        body: JSON.stringify({
          // Calidad en origen: comuna del catálogo (San Carlos) y sector.
          communeCut: "16301", sectorCode: "salud",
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
    });

    it("login → displayName seed; 1 contexto Agrícola; needs = miel", async () => {
      const sessionRes = await fetch(`${baseUrl}/api/v1/session`, { headers: cookieHeader(sid) });
      expect(sessionRes.status).toBe(200);
      const session = (await sessionRes.json()) as { displayName: string; activeContext: unknown };
      expect(session.displayName).toBe("Rodrigo Pérez");
      expect(session.activeContext).toBeNull();

      const ctxRes = await fetch(`${baseUrl}/api/v1/contexts`, { headers: cookieHeader(sid) });
      expect(ctxRes.status).toBe(200);
      const ctxs = (await ctxRes.json()) as { membershipId: string; organizationId: string }[];
      expect(ctxs).toHaveLength(1);
      expect(ctxs[0].membershipId).toBe(MEMBERSHIP_RODRIGO_AGRICOLA);
      expect(ctxs[0].organizationId).toBe(ORG_AGRICOLA_LAS_VEGAS);

      const activacion = await activarContexto(baseUrl, sid, { membershipId: MEMBERSHIP_RODRIGO_AGRICOLA, organizationId: ORG_UNACH });
      const act = activacion.res;
      expect(act.status).toBe(200);
      // Activar ROTA el sid: el viejo queda revocado y la sesion sigue en el nuevo.
      const sidViejo = sid;
      sid = activacion.sidNuevo;
      expect(sid).not.toBe(sidViejo);

      const needsRes = await fetch(`${baseUrl}/api/v1/needs?limit=10000`, { headers: cookieHeader(sid) });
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
          // Calidad en origen (17-12-2026): comuna del catálogo (Bulnes) y sector; el
          // territorio sale del catálogo, no del texto del cliente.
          communeCut: "16102",
          sectorCode: "salud",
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
      let sid = await loginViaOidc(baseUrl, CARLA_SUB);
      const sessionRes = await fetch(`${baseUrl}/api/v1/session`, { headers: cookieHeader(sid) });
      expect(sessionRes.status).toBe(200);
      const session = (await sessionRes.json()) as { displayName: string };
      expect(session.displayName).toBe("Carla Muñoz");

      const ctxRes = await fetch(`${baseUrl}/api/v1/contexts`, { headers: cookieHeader(sid) });
      const ctxs = (await ctxRes.json()) as { membershipId: string; organizationId: string }[];
      // La 0118 le suma a Carla la territorial de Chillán (gestor_regional).
      // La UBB sigue siendo la que esta prueba activa.
      expect(ctxs).toHaveLength(2);
      const ubb = ctxs.find((c) => c.membershipId === MEMBERSHIP_CARLA_UBB);
      const chillan = ctxs.find((c) => c.membershipId === MEMBERSHIP_CARLA_CHILLAN);
      expect(ubb?.organizationId).toBe(ORG_UBB);
      expect(chillan?.organizationId).toBe(ORG_TERRITORIAL_CHILLAN);

      const activacion = await activarContexto(baseUrl, sid, { membershipId: MEMBERSHIP_CARLA_UBB });
      const act = activacion.res;
      expect(act.status).toBe(200);
      // Activar ROTA el sid: el viejo queda revocado y la sesion sigue en el nuevo.
      const sidViejo = sid;
      sid = activacion.sidNuevo;
      expect(sid).not.toBe(sidViejo);

      const needsRes = await fetch(`${baseUrl}/api/v1/needs?limit=10000`, { headers: cookieHeader(sid) });
      expect(needsRes.status).toBe(200);
      const needs = (await needsRes.json()) as { id: string; organizationId?: string }[];
      // El seed no pone ninguna necesidad en la UBB, así que aquí Carla no ve
      // nada. Si esta línea falla con una lista llena, hay dos causas posibles
      // y conviene distinguirlas antes de tocar nada: o RLS dejó pasar lo de
      // otra organización —el defecto grave—, o alguien dejó filas en la base
      // de desarrollo. El 06-09-2026 fueron 24 necesidades «M12-AUD …», y la
      // primera explicación —«las dejó un script de auditoría de otra sesión»—
      // era falsa: las deja `apps/web/e2e/m12-ia.spec.ts` en cada corrida, tres
      // por vez, y su cabecera lo daba por bueno. Se vio comparando las horas.
      // Ese spec ya recoge lo suyo. La puerta de verificación, que arranca de
      // una base vacía, no habría visto nunca ninguna de las dos cosas.
      const ajenas = needs.filter((n) => n.organizationId && n.organizationId !== ORG_UBB);
      expect(ajenas, "RLS dejó pasar necesidades de otra organización").toEqual([]);
      expect(
        needs,
        "la UBB no tiene necesidades sembradas: si aparecen, o son de otra organización " +
          "(defecto) o son restos de una corrida en la base compartida (basura)",
      ).toEqual([]);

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

  /*
   * #250 — volver a entrar al mismo contexto.
   *
   * `vt_session` conserva las sesiones revocadas: se revocan, no se borran. La
   * migración 0065 puso UNIQUE (vt_identity_id, active_membership_id) sin
   * excluirlas, y la sesión cerrada con el contexto UBB bloqueaba para siempre
   * a la siguiente: el segundo `activate` respondía 500 por duplicate key. La
   * 0070 la retira. Se prueba por la puerta del usuario —login OIDC, activar,
   * salir, volver—, no con un INSERT: el síntoma era un 500 en pantalla.
   */
  describe("#250 — reingreso al mismo contexto", () => {
    it("salir y volver a entrar a la UBB → 200, no 500", async () => {
      const primera = await activarContexto(baseUrl, await loginViaOidc(baseUrl, CARLA_SUB), {
        membershipId: MEMBERSHIP_CARLA_UBB,
      });
      expect(primera.res.status, "primer activate").toBe(200);

      const salida = await fetch(`${baseUrl}/api/v1/auth/logout`, {
        method: "POST",
        headers: cookieHeader(primera.sidNuevo),
        redirect: "manual",
      });
      expect(salida.status, "logout").toBe(200);
      // La fila queda REVOCADA con el contexto UBB puesto: es el caso de #250.
      const muerta = await fetch(`${baseUrl}/api/v1/session`, {
        headers: cookieHeader(primera.sidNuevo),
      });
      expect(muerta.status).toBe(401);

      const segunda = await activarContexto(baseUrl, await loginViaOidc(baseUrl, CARLA_SUB), {
        membershipId: MEMBERSHIP_CARLA_UBB,
      });
      expect(segunda.res.status, "activate tras logout (500 = #250)").toBe(200);
      const cuerpo = (await segunda.res.json()) as { activeContext: { organizationId: string } };
      expect(cuerpo.activeContext.organizationId).toBe(ORG_UBB);

      const sesion = await fetch(`${baseUrl}/api/v1/session`, {
        headers: cookieHeader(segunda.sidNuevo),
      });
      expect(sesion.status).toBe(200);
    });

    it("dos dispositivos vivos en el mismo contexto → los dos 200", async () => {
      const sidA = await loginViaOidc(baseUrl, CARLA_SUB);
      const sidB = await loginViaOidc(baseUrl, CARLA_SUB);

      const a = await activarContexto(baseUrl, sidA, { membershipId: MEMBERSHIP_CARLA_UBB });
      const b = await activarContexto(baseUrl, sidB, { membershipId: MEMBERSHIP_CARLA_UBB });
      expect(a.res.status, "dispositivo A").toBe(200);
      expect(b.res.status, "dispositivo B (500 = #250)").toBe(200);

      for (const sid of [a.sidNuevo, b.sidNuevo]) {
        const res = await fetch(`${baseUrl}/api/v1/session`, { headers: cookieHeader(sid) });
        expect(res.status, "las dos sesiones siguen vivas").toBe(200);
        const s = (await res.json()) as { activeContext: { organizationId: string } };
        expect(s.activeContext.organizationId).toBe(ORG_UBB);
      }
    });
  });
});
