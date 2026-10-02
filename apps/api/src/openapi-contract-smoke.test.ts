import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { enOrganizacion } from "./pruebas/en-organizacion";
import {
  CARLA_VT_IDENTITY,
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  ORG_ST_NUBLE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  NEED_MIEL_AGRICOLA,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UNACH,
  RODRIGO_VT_IDENTITY,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const PERSON_CARLA = "00000000-0000-4000-8000-000000000023";

describe("OpenAPI contract smoke: endpoint por endpoint", () => {
  let app: INestApplication;
  let baseUrl: string;
  let sessionService: SessionService;
  let migrator: Pool;
  /** Repone `platform_admin` y suelta el candado; se llama en afterAll (#149). */
  let restaurarAdmins: () => Promise<void>;

  const SID_MARIA = "cccc1111-2222-4333-8444-555555550001";
  const SID_RODRIGO = "cccc1111-2222-4333-8444-555555550002";
  const SID_CARLA = "cccc1111-2222-4333-8444-555555550003";
  const SID_REGIONAL = "cccc1111-2222-4333-8444-555555550004";

  let createdNeedId = "";
  let createdChallengeId = "";
  let createdDocId = "";
  let managedMembershipId = "";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;
    sessionService = app.get(SessionService);

    await sessionService.registerFixture(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await sessionService.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await sessionService.registerFixture(SID_CARLA, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
    });

    await sessionService.registerFixture(SID_REGIONAL, {
      identityId: MARIA_VT_IDENTITY, displayName: "María Fuentes",
      organizationId: ORG_ST_NUBLE, membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
      role: "gestor_regional",
    });
    migrator = new Pool({
      connectionString: process.env.DATABASE_MIGRATION_URL,
      max: 1,
    });
    /*
     * El candado se toma aqui y NO se suelta hasta `afterAll` (#149b). Antes se
     * soltaba al acabar este bloque y se volvia a tomar para reponer: en la
     * ventana de en medio, otro fichero de la suite capturaba el estado
     * INTERMEDIO —Maria administradora— y lo reponia despues encima del real.
     * Medido: correr la suite contra `vt_dev` dejaba `platform_admin` en cero
     * pese a que los cuatro ficheros guardan y reponen.
     */
    restaurarAdmins = await aislarPlatformAdmin(migrator, [MARIA_VT_IDENTITY]);
  });

  afterAll(async () => {
    try {
      if (createdChallengeId) {
        await migrator.query("SELECT set_config('vt.organization_id', $1, false)", [ORG_AGRICOLA_LAS_VEGAS]);
        await migrator.query("DELETE FROM challenge WHERE id = $1", [createdChallengeId]);
      }
      if (createdNeedId) {
        await migrator.query("SELECT set_config('vt.organization_id', $1, false)", [ORG_AGRICOLA_LAS_VEGAS]);
        await migrator.query("DELETE FROM need WHERE id = $1", [createdNeedId]);
      }
      if (managedMembershipId) {
        // Con el inquilino de UnACh, donde la creó María (0073, #254): sin él
        // este DELETE borraba cero filas en silencio y dejaba a Carla en UnACh.
        await enOrganizacion(migrator, ORG_UNACH, "DELETE FROM membership WHERE id = $1", [
          managedMembershipId,
        ]);
      }
      await migrator.query("UPDATE person SET deactivated_at = NULL WHERE id = $1", [PERSON_CARLA]);

      // Repone `platform_admin` como estaba y suelta el candado tomado en
      // `beforeAll`. Sin esto, esta suite decide quien administra la plataforma
      // para todas las que corran despues.
      await restaurarAdmins();
    } finally {
      await migrator?.end();
      await app?.close();
      await closePool();
    }
  });

  const send = async (method: string, path: string, sid?: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      redirect: "manual",
      headers: {
        ...(sid ? { cookie: `vt_sid=${sid}` } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    await validateResponse(method, path, response);
    return response;
  };

  const ok = (status: number, allowed: number[]) => {
    expect(status, `HTTP esperado ${allowed.join("|")}`).toBeOneOf(allowed);
  };

  const document = parse(readFileSync(resolve(__dirname, "../../../specs/001-vs01/contracts/openapi.yaml"), "utf8"));
  const dereference = (schema: any): any => schema?.$ref
    ? schema.$ref.slice(2).split("/").reduce((value: any, key: string) => value[key], document) : schema;
  const validateSchema = (value: any, raw: any, label: string): void => {
    const schema = dereference(raw);
    if (!schema || (value === null && schema.nullable)) return;
    if (schema.enum) expect(schema.enum, label).toContain(value);
    if (schema.type === "object") {
      expect(value, label).toBeTypeOf("object");
      expect(value, label).not.toBeNull();
      expect(Array.isArray(value), label).toBe(false);
      for (const key of schema.required ?? []) expect(value, `${label}.${key}`).toHaveProperty(key);
      for (const [key, child] of Object.entries(schema.properties ?? {})) {
        if (key in value) validateSchema(value[key], child, `${label}.${key}`);
      }
    } else if (schema.type === "array") {
      expect(Array.isArray(value), label).toBe(true);
      value.forEach((item: any, i: number) => validateSchema(item, schema.items, `${label}[${i}]`));
    } else if (schema.type === "integer") {
      expect(Number.isInteger(value), label).toBe(true);
    } else if (schema.type) expect(typeof value, label).toBe(schema.type);
    if (schema.format === "uuid") expect(value, label).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    if (schema.format === "date-time") expect(Number.isFinite(Date.parse(value)), label).toBe(true);
    // Un `date` es un día, no un instante (#285, H-71-02): «2026-12-01T03:00:00.000Z»
    // pasaba el `typeof string` de arriba y se leía la víspera en Chile.
    if (schema.format === "date") expect(value, label).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  };
  const validateResponse = async (method: string, path: string, response: Response) => {
    /*
     * Se comparan SEGMENTOS, no una expresión regular construida con el texto de
     * la plantilla. La versión anterior hacía
     * `new RegExp('^' + template.replace(/\{[^}]+\}/g, "[^/]+") + '$')`, y eso
     * tiene dos problemas: el lint de seguridad lo marca con razón —una regex
     * armada con una cadena que viene de un archivo— y, sobre todo, cualquier
     * carácter con significado en una expresión regular dentro de una ruta del
     * contrato (un punto basta) haría que la plantilla casara de más. Comparar
     * segmento a segmento dice exactamente lo mismo y no puede sorprender.
     */
    const casa = (template: string, ruta: string) => {
      const t = template.split("/");
      const r = ruta.split("/");
      if (t.length !== r.length) return false;
      return t.every((seg, i) =>
        seg.startsWith("{") && seg.endsWith("}") ? r[i]!.length > 0 : seg === r[i]);
    };
    const sinQuery = path.split("?")[0]!;
    /*
     * La plantilla MÁS LITERAL que declara ese verbo, no la primera que case
     * (#71, 29-09-2026). Con el contrato completo hay plantillas que se pisan
     * —`/organizations/mine` y `/organizations/{id}`, `/admin/organizations/import`
     * y `/admin/organizations/{id}`— y quedarse con la primera validaba la
     * respuesta contra la operación equivocada. Es lo que hace el router: un
     * segmento literal gana a un parámetro.
     */
    const parametros = (template: string) => (template.match(/\{/g) ?? []).length;
    const route = Object.keys(document.paths)
      .filter((template) => casa(template, sinQuery) && document.paths[template][method.toLowerCase()])
      .sort((a, b) => parametros(a) - parametros(b))[0];
    expect(route, `${method} ${path} in OpenAPI`).toBeDefined();
    const operation = document.paths[route!][method.toLowerCase()];
    expect(operation, `${method} ${route}`).toBeDefined();
    const declared = dereference(operation.responses[String(response.status)]);
    const label = `${method} ${route} HTTP ${response.status}`;
    if (response.status < 300) expect(declared, `${label} documented status`).toBeDefined();
    if (response.headers.get("content-type")?.includes("application/json")) {
      const body = await response.clone().json();
      const schema = declared?.content?.["application/json"]?.schema;
      if (schema) validateSchema(body, schema, label);
      else if (response.status >= 400) validateSchema(body, document.components.schemas.Error, label);
      else expect(body, `${label} nonempty body`).not.toEqual({});
    }
  };
  const operations = Object.entries(document.paths).flatMap(([path, methods]: [string, any]) =>
    Object.keys(methods).filter((method) => ["get", "post", "patch", "put", "delete"].includes(method))
      .map((method) => ({ method: method.toUpperCase(), path })));
  /*
   * Qué operaciones son públicas lo dice el CONTRATO, no una lista de aquí
   * (#71, 29-09-2026). Desde que el contrato declara `security` —global
   * `vtSession` y `security: []` (o `[{}, …]`, sesión opcional) en las que no
   * la exigen—, esa declaración es una afirmación y se mide en los dos
   * sentidos: las que exigen sesión rechazan al anónimo con 401 (bucle de
   * abajo) y las públicas NO le contestan 401 (el siguiente). Con la lista a
   * mano, las rutas de salud añadidas el 29-09 habrían entrado al primer
   * bucle y lo habrían puesto rojo por la razón equivocada; con la lista
   * derivada, marcar pública en el papel una ruta que pide sesión también sale
   * rojo.
   */
  const esPublica = (path: string, method: string): boolean => {
    const security = document.paths[path]?.[method.toLowerCase()]?.security;
    return Array.isArray(security) && (security.length === 0 || security.some((s: object) => Object.keys(s).length === 0));
  };
  const publicas = operations.filter(({ method, path }) => esPublica(path, method));
  it("el contrato declara públicas al menos las cinco de acceso y salud de siempre", () => {
    // Si `security` dejara de leerse, `publicas` saldría vacía y el bucle de
    // 401 fallaría con /health; esto lo dice antes y con su nombre.
    for (const path of ["/health", "/auth/providers", "/auth/login", "/auth/callback", "/auth/logout"]) {
      expect(publicas.some((op) => op.path === path), `${path} pública`).toBe(true);
    }
  });
  it.each(publicas)("$method $path es pública: no contesta 401 al anónimo", async ({ method, path }) => {
    const response = await send(method, path.replace(/\{[^}]+\}/g, NEED_MIEL_AGRICOLA));
    expect(response.status).not.toBe(401);
  });

  /*
   * Una ruta del contrato que exige sesión no contesta 401 a un anónimo, y es
   * un hecho medido el 07-09-2026, no una excepción de conveniencia. Se lista
   * con lo que SÍ devuelve, para que este bucle siga siendo una afirmación y no
   * un permiso: si cambiara de código, esta prueba se pone roja igual.
   *
   * (Hasta el 29-09-2026 había una segunda, `GET /auth/login/google`, que sale
   * 404 porque está declarada y no servida. Desde que el contrato la declara
   * `security: []` va al bucle de las públicas, que sólo exige que no conteste
   * 401; su rotura la sigue vigilando `ROTURAS_CONOCIDAS`.)
   *
   *   · POST /contexts/actions/activate — 400. La validación del cuerpo corre
   *     ANTES del guardián de sesión, así que a quien no ha entrado se le
   *     contesta «Elige un contexto para continuar» en vez de «no has iniciado
   *     sesión». No es una fuga grave —no revela datos, sólo la forma del
   *     cuerpo— pero es un orden equivocado: primero se comprueba quién eres.
   *     Queda anotado como deuda; cambiarlo toca el orden de los pipes de Nest
   *     en ese controlador y merece su propio commit y su propia prueba.
   */
  const ANONIMO_NO_ES_401: Record<string, { status: number; code?: string }> = {
    "POST /contexts/actions/activate": { status: 400, code: "VT_VALIDATION_FAILED" },
  };

  it.each(operations.filter(({ method, path }) => !esPublica(path, method)))(
    "$method $path rechaza anónimo con error VT no vacío", async ({ method, path }) => {
      const concrete = path.replace(/\{subjectType\}/g, "need").replace(/\{[^}]+\}/g, NEED_MIEL_AGRICOLA);
      const response = await send(method, concrete);
      const excepcion = ANONIMO_NO_ES_401[`${method} ${path}`];
      if (excepcion) {
        expect(response.status, `${method} ${path}`).toBe(excepcion.status);
        if (excepcion.code) {
          expect(await response.json()).toMatchObject({ error: { code: excepcion.code } });
        }
        return;
      }
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ error: { code: "VT_AUTH_REQUIRED" } });
    });
  it.each([["gestor_institucional", SID_MARIA], ["gestor_regional", SID_REGIONAL]])(
    "%s no origina needs y no accede al tenant empresarial", async (_role, sid) => {
      const denied = await send("POST", "/needs", sid, { title: "Debe rechazarse" });
      expect(denied.status).toBe(403);
      expect(await denied.json()).toMatchObject({ error: { code: "VT_AUTH_FORBIDDEN" } });
      const foreign = await send("GET", `/needs/${NEED_MIEL_AGRICOLA}`, sid);
      expect(foreign.status).toBe(404);
      expect(await foreign.json()).toMatchObject({ error: { code: "VT_NOT_FOUND" } });
    });
  it("representante empresarial no administra membresías ni plataforma", async () => {
    for (const path of ["/admin/memberships", "/admin/organizations", "/admin/persons/directory"]) {
      const response = await send("GET", path, SID_RODRIGO);
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ error: { code: "VT_AUTH_FORBIDDEN" } });
    }
  });

  it("recorre todos los endpoints del contrato con estados esperados", async () => {
    // Session/Auth
    const health = await send("GET", "/health");
    expect(health.status).toBe(200);
    /*
     * El cuerpo real, medido contra el proceso vivo el 07-09-2026:
     *   {"estado":"ok","comprobaciones":[{"nombre":"base-de-datos","estado":"ok",...}]}
     * El merge afirmaba {status:"healthy", database:"connected"}, que es el cuerpo
     * de otra implementación. Se afirma sobre el de verdad, y sobre la comprobación
     * que importa: que la base contesta. Un `estado: ok` global sin mirar dentro
     * dejaría pasar un «ok» con la base caída si algún día se invirtiera el cálculo.
     */
    const cuerpo = (await health.json()) as {
      estado: string;
      comprobaciones: { nombre: string; estado: string }[];
    };
    expect(cuerpo.estado).toBe("ok");
    expect(cuerpo.comprobaciones.find((c) => c.nombre === "base-de-datos")?.estado).toBe("ok");
    ok((await send("GET", "/auth/providers")).status, [200]);
    ok((await send("GET", "/auth/login")).status, [302]);
    // 302 y no 400: sin code ni state vuelve a /login con el motivo, porque es
    // una navegación y no una llamada de API. Ver ADR-070 y `ingresoFallido`.
    ok((await send("GET", "/auth/callback")).status, [302]);
    ok((await send("GET", "/auth/logout")).status, [302]);
    ok((await send("GET", "/auth/status", SID_RODRIGO)).status, [200]);
    ok((await send("GET", "/session", SID_RODRIGO)).status, [200]);

    // Context
    ok((await send("GET", "/contexts", SID_RODRIGO)).status, [200]);

    /*
     * ACTIVAR CONTEXTO ROTA EL SID, y a partir de aquí hay que usar el nuevo.
     *
     * El merge del 07-09-2026 traía este bloque escrito contra una implementación
     * que hacía UPDATE en sitio y nunca reemitía la cookie. Ésta rota: cambiar de
     * contexto cambia los privilegios, y un identificador capturado antes del
     * cambio no puede seguir sirviendo después —es el cierre de la fijación de
     * sesión, y está explicado en `context.controller.ts`—.
     *
     * Reutilizar `SID_RODRIGO` después de activar daba 401 en las nueve llamadas
     * siguientes, y el fallo se leía como «/needs está roto». No lo estaba: la
     * prueba se había quedado con una credencial caducada. Se toma la nueva de
     * `Set-Cookie`, que es lo que hace un cliente de verdad.
     */
    const activada = await send("POST", "/contexts/actions/activate", SID_RODRIGO, {
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });
    ok(activada.status, [200]);
    const rotado = /vt_sid=([^;]+)/.exec(activada.headers.get("set-cookie") ?? "")?.[1];
    expect(rotado, "activar contexto debe reemitir vt_sid").toBeTruthy();
    expect(rotado, "el sid rotado no puede ser el mismo").not.toBe(SID_RODRIGO);
    const SID_RODRIGO_ACTIVO = rotado!;

    // Needs base and creation
    ok((await send("GET", "/needs", SID_RODRIGO_ACTIVO)).status, [200]);
    const createdNeedRes = await send("POST", "/needs", SID_RODRIGO_ACTIVO, {
      title: `Smoke contrato ${Date.now().toString(36)}`,
      description: "Cobertura endpoint a endpoint",
    });
    ok(createdNeedRes.status, [201]);
    createdNeedId = ((await createdNeedRes.json()) as { id: string }).id;

    ok((await send("GET", `/needs/${createdNeedId}`, SID_RODRIGO_ACTIVO)).status, [200]);
    ok(
      (await send("PATCH", `/needs/${createdNeedId}`, SID_RODRIGO_ACTIVO, {
        description: "Guardado progresivo",
      })).status,
      [200],
    );

    const ai = await send("POST", `/needs/${NEED_MIEL_AGRICOLA}/actions/structure-with-ai`, SID_RODRIGO_ACTIVO);
    ok(ai.status, [200, 503]);
    const aiBody = await ai.json();
    if (ai.status === 503) {
      expect(aiBody).toMatchObject({ error: { code: "VT_AI_PROVIDER_UNAVAILABLE" } });
      console.warn("BLOQUEO EXTERNO IA: HTTP 503 VT_AI_PROVIDER_UNAVAILABLE; proveedor no acreditado");
    } else {
      expect(aiBody.suggestions).toBeInstanceOf(Array);
      expect(aiBody.suggestions.length).toBeGreaterThan(0);
    }
    /*
     * Aplicar exige que la sugerencia EXISTA para ESTA necesidad.
     *
     * Antes se pedia asistencia para `NEED_MIEL_AGRICOLA` y se aplicaba «sug-1»
     * sobre `createdNeedId`, que es otra necesidad. Pasaba porque el servidor se
     * creia cualquier `suggestionId`: no comprobaba nada y escribia siempre en
     * `description`. Desde el 13-09-2026 busca lo que el modelo propuso —para
     * deducir si la persona lo edito— y responde 404 si no hay nada suyo.
     *
     * Asi que se pide asistencia para la MISMA necesidad y se aplica una
     * sugerencia REAL. Si el proveedor no esta disponible no hay sugerencia que
     * aplicar y el paso se salta: dar por rojo el contrato porque falta una
     * clave de Gemini seria medir otra cosa.
     */
    const aiPropia = await send(
      "POST",
      `/needs/${createdNeedId}/actions/structure-with-ai`,
      SID_RODRIGO_ACTIVO,
    );
    ok(aiPropia.status, [200, 503]);
    if (aiPropia.status === 200) {
      const cuerpo = (await aiPropia.json()) as {
        suggestions: { suggestionId: string; text: string; field: string | null }[];
      };
      // Sólo las que declaran campo destino se pueden aplicar; las orientativas
      // devuelven 400 a proposito. Ver CAMPO_POR_CLASE en modules/ai/ai.port.ts.
      const aplicable = cuerpo.suggestions.find((x) => x.field !== null);
      expect(aplicable, "el contrato promete al menos una sugerencia aplicable").toBeDefined();
      ok(
        (await send("POST", `/needs/${createdNeedId}/actions/apply-suggestion`, SID_RODRIGO_ACTIVO, {
          suggestionId: aplicable!.suggestionId,
          finalText: `${aplicable!.text} Texto final aplicado por persona.`,
          disposition: "applied_edited",
        })).status,
        [200],
      );
      // La lectura del juego vigente (01-10-2026), DESPUÉS de aplicar: así el
      // esquema `NeedSuggestions` se valida con una disposición que no es null
      // y con las pendientes a la vez.
      const vigentes = await send("GET", `/needs/${createdNeedId}/suggestions`, SID_RODRIGO_ACTIVO);
      ok(vigentes.status, [200]);
      const leidas = ((await vigentes.json()) as {
        suggestions: { suggestionId: string; disposition: string | null }[];
      }).suggestions;
      expect(leidas.map((x) => x.suggestionId)).toEqual(cuerpo.suggestions.map((x) => x.suggestionId));
      expect(leidas.find((x) => x.suggestionId === aplicable!.suggestionId)!.disposition).toBe(
        "applied_edited",
      );
    } else {
      console.warn("BLOQUEO EXTERNO IA: sin sugerencia propia, se salta apply-suggestion");
    }

    const convertRes = await send("POST", `/needs/${createdNeedId}/actions/convert`, SID_RODRIGO_ACTIVO, {
      title: "Desafío de smoke contractual",
      objective: "Verificar endpoint /challenges",
    });
    ok(convertRes.status, [201]);
    createdChallengeId = ((await convertRes.json()) as { id: string }).id;

    // Documents
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(Buffer.from("smoke docs", "utf8"))], { type: "text/plain" }), "smoke.txt");
    const upload = await fetch(`${baseUrl}/api/v1/needs/${NEED_MIEL_AGRICOLA}/documents`, {
      method: "POST",
      headers: { cookie: `vt_sid=${SID_RODRIGO_ACTIVO}` },
      body: form,
    });
    ok(upload.status, [201]);
    await validateResponse("POST", `/needs/${NEED_MIEL_AGRICOLA}/documents`, upload);
    createdDocId = ((await upload.json()) as { id: string }).id;

    ok((await send("GET", `/needs/${NEED_MIEL_AGRICOLA}/documents`, SID_RODRIGO_ACTIVO)).status, [200]);
    ok((await send("GET", `/needs/${NEED_MIEL_AGRICOLA}/documents/${createdDocId}/content`, SID_RODRIGO_ACTIVO)).status, [200]);

    // Challenges
    ok((await send("GET", "/challenges", SID_RODRIGO_ACTIVO)).status, [200]);
    ok((await send("GET", `/challenges/${createdChallengeId}`, SID_RODRIGO_ACTIVO)).status, [200]);
    ok((await send("PATCH", `/challenges/${createdChallengeId}`, SID_RODRIGO_ACTIVO, { title: "Challenge actualizado" })).status, [200]);

    // Admin memberships and persons (org-admin)
    ok((await send("GET", "/admin/memberships", SID_MARIA)).status, [200]);
    const createMembership = await send("POST", "/admin/memberships", SID_MARIA, {
      vtIdentityId: CARLA_VT_IDENTITY,
      role: "representante_empresarial",
    });
    ok(createMembership.status, [200, 201, 409]);
    if (createMembership.status === 200 || createMembership.status === 201) {
      managedMembershipId = ((await createMembership.json()) as { membershipId: string }).membershipId;
    } else {
      const list = (await (await send("GET", "/admin/memberships", SID_MARIA)).json()) as Array<{
        membershipId: string;
        vtIdentityId: string;
      }>;
      managedMembershipId = list.find((m) => m.vtIdentityId === CARLA_VT_IDENTITY)?.membershipId ?? "";
    }

    ok((await send("POST", `/admin/memberships/${managedMembershipId}/actions/revoke`, SID_MARIA)).status, [200, 409]);
    ok((await send("POST", `/admin/memberships/${managedMembershipId}/actions/reactivate`, SID_MARIA)).status, [200, 409]);
    ok((await send("PATCH", `/admin/memberships/${managedMembershipId}/role`, SID_MARIA, { role: "representante_empresarial" })).status, [200, 409]);

    ok((await send("GET", "/admin/persons?q=ca", SID_MARIA)).status, [200]);

    // Platform-admin
    ok((await send("GET", "/admin/platform", SID_MARIA)).status, [200]);
    ok((await send("POST", "/admin/platform/actions/claim", SID_MARIA)).status, [200, 409]);

    ok((await send("GET", "/admin/organizations", SID_MARIA)).status, [200]);
    const createdOrg = await send("POST", "/admin/organizations", SID_MARIA, {
      legalName: `Org Smoke ${Date.now().toString(36)}`,
      kind: "empresa",
    });
    ok(createdOrg.status, [201]);
    const org = (await createdOrg.json()) as { organizationId: string };
    /*
     * 403, no 200, y no es una prueba que se rinde.
     *
     * El merge del 07-09-2026 traía aquí `[200]`, escrito contra una rama donde
     * act-as estaba abierto. En esta el controlador lo cierra a propósito
     * —`platform-admin.controller.ts`, con treinta líneas de motivo—: el acceso
     * de soporte de Digital Ventures depende de `CR-VT-0001`, que sigue SIN
     * FIRMAR, y los dos requisitos de acceso de soporte del registro maestro
     * están declarados «parado en una decisión» justo por eso.
     *
     * NO SE ESCRIBEN AQUÍ SUS IDENTIFICADORES, y esto no es una omisión: el
     * barrido de `check-trazabilidad.mjs` cuenta una mención en un comentario
     * como una CITA, y citarlos desde aquí haría caducar sus declaraciones y
     * pondría la puerta roja diciendo «declarado como no citado, pero está
     * citado». Medido el 07-09-2026 al hacer exactamente eso. Un requisito se
     * cita desde el código que lo cumple, y este no lo cumple: lo deja cerrado.
     *
     * Afirmar 403 no es documentar una carencia: es fijar que la puerta está
     * cerrada. El día que se firme el CR, esta línea se pone roja y obliga a
     * mirarla — que es exactamente lo que se quiere que pase.
     */
    ok((await send("POST", `/admin/organizations/${org.organizationId}/actions/act-as`, SID_MARIA)).status, [403]);

    // Persons directory and disable/enable
    ok((await send("GET", "/admin/persons/directory", SID_MARIA)).status, [200]);
    ok((await send("POST", `/admin/persons/${PERSON_CARLA}/actions/deactivate`, SID_MARIA)).status, [200, 409]);
    ok((await send("POST", `/admin/persons/${PERSON_CARLA}/actions/reactivate`, SID_MARIA)).status, [200, 409]);

    // Indicators and audit
    ok((await send("GET", "/indicators/snapshot", SID_RODRIGO_ACTIVO)).status, [200]);
    ok((await send("GET", `/audit/need/${createdNeedId}`, SID_RODRIGO_ACTIVO)).status, [200]);

    // cleanup org created in test
    await migrator.query("SELECT set_config('vt.organization_id', $1, false)", [org.organizationId]);
    await migrator.query("DELETE FROM audit_event WHERE organization_id = $1", [org.organizationId]);
    await migrator.query("DELETE FROM organization WHERE id = $1", [org.organizationId]);
  }, 60000);
});
