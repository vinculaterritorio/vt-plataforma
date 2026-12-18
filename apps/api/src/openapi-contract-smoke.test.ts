import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { enOrganizacion } from "./pruebas/en-organizacion";
import { plantarAnteriorALaRegla } from "./pruebas/anterior-a-la-regla";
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
import { contrato, validarContraContrato } from "./pruebas/contrato";

const PERSON_CARLA = "00000000-0000-4000-8000-000000000023";
const LECTURAS_SIN_OTRA_SUITE = [
  "/admin/metrics",
  "/admin/organizations/audit",
  "/admin/memberships/audit",
  "/admin/memberships/substitutions",
  "/units",
  "/capability-taxonomy",
  "/funding/sources",
  "/funding/instruments",
  "/training/clusters",
] as const;
/** Operaciones cuyo 2xx valida el recorrido con sesión. Se afirma al final de esa prueba. */
const RECORRIDAS = 42;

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
  /**
   * #333 (0085): la membresía sobre la que se mide el 200 de «cambiar el rol».
   * Rodrigo como representante empresarial en la UnACh, una universidad: una
   * fila ANTERIOR a la regla, plantada en `beforeAll`. Desde la regla, cambiar
   * el rol sólo tiene un 200 posible —poner en regla una membresía así—; pedir
   * otro rol a una que ya encaja es 400, y el mismo, 409.
   */
  const MEMBRESIA_ANTERIOR = "33300000-0000-4000-8000-0000000000e1";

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
    /*
     * NADIE administra la plataforma al empezar. María recibe la capacidad a
     * mitad del recorrido, por una siembra explícita de esta prueba (#346).
     * Hasta #346 la RECLAMABA ahí mismo por `POST /admin/platform/actions/claim`,
     * y antes de eso (#312) llegaba ya sentada. La ruta se retiró por orden
     * del dueño: la capacidad no se reclama, la otorga operación. Los dos
     * bloques anteriores no necesitan administrador: uno espera 401 y el otro
     * 403.
     */
    restaurarAdmins = await aislarPlatformAdmin(migrator, []);
    // Restos de una corrida que murió a medias: con ellos, crear la membresía de
    // Carla sería 200 (reactivada) o 409, y deshabilitarla, 409.
    await enOrganizacion(
      migrator,
      ORG_UNACH,
      "DELETE FROM membership WHERE vt_identity_id = $1 AND organization_id = $2",
      [CARLA_VT_IDENTITY, ORG_UNACH],
    );
    await migrator.query("UPDATE person SET deactivated_at = NULL WHERE id = $1", [PERSON_CARLA]);
    await enOrganizacion(
      migrator,
      ORG_UNACH,
      "DELETE FROM membership WHERE vt_identity_id = $1 AND organization_id = $2",
      [RODRIGO_VT_IDENTITY, ORG_UNACH],
    );
    await plantarAnteriorALaRegla(migrator, async (f) => {
      await f.enOrganizacion(ORG_UNACH);
      await f.query(
        `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
         VALUES ($1, $2, $3, 'representante_empresarial', 'active')`,
        [MEMBRESIA_ANTERIOR, RODRIGO_VT_IDENTITY, ORG_UNACH],
      );
    });
  });

  afterAll(async () => {
    try {
      await enOrganizacion(migrator, ORG_UNACH, "DELETE FROM membership WHERE id = $1", [
        MEMBRESIA_ANTERIOR,
      ]);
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

  /*
   * TODA respuesta que pasa por `send` se compara con el contrato (#312), no
   * sólo las 2xx: la operación tiene que existir, el ESTADO devuelto tiene que
   * estar declarado para ella y el cuerpo tiene que cumplir el esquema de ese
   * estado. Lo valida `ajv` sobre el documento entero (`pruebas/contrato.ts`).
   *
   * Hasta el 01-10-2026 esto lo hacía un validador de veinte líneas escrito
   * aquí, que ignoraba `additionalProperties`, `allOf`/`oneOf`, `minimum` y
   * `pattern`, y que sólo exigía el estado declarado si era 2xx: un 401, un 403
   * o un 404 que el contrato no nombraba pasaban igual. Veintiocho operaciones
   * con sesión no declaraban su 401 y nada lo decía.
   */
  const validateResponse = async (method: string, path: string, response: Response) => {
    const tipo = response.headers.get("content-type");
    const cuerpo = tipo?.includes("application/json") ? await response.clone().json() : undefined;
    const revision = validarContraContrato(method, path.split("?")[0]!, response.status, cuerpo, tipo);
    if (response.status >= 200 && response.status < 300) recorridas.add(revision.operacion!);
  };
  /** Operaciones cuyo 2xx se validó contra su esquema en esta suite. */
  const recorridas = new Set<string>();
  /** Un listado que el corpus sembrado garantiza: `[]` validaría cero ítems. */
  const filas = async (response: Response, queEs: string): Promise<unknown[]> => {
    const cuerpo = (await response.clone().json()) as unknown[];
    expect(Array.isArray(cuerpo), `${queEs}: se esperaba un listado`).toBe(true);
    expect(cuerpo.length, `${queEs}: un listado vacío no valida ningún ítem contra el esquema`).toBeGreaterThan(0);
    return cuerpo;
  };
  const operations = contrato()
    .operaciones()
    .map((op) => ({ method: op.slice(0, op.indexOf(" ")), path: op.slice(op.indexOf(" ") + 1) }));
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
  const esPublica = (path: string, method: string): boolean => contrato().esPublica(`${method} ${path}`);
  const publicas = operations.filter(({ method, path }) => esPublica(path, method));
  it("el contrato declara públicas al menos las cinco de acceso y salud de siempre", () => {
    // Si `security` dejara de leerse, `publicas` saldría vacía y el bucle de
    // 401 fallaría con /health; esto lo dice antes y con su nombre.
    for (const path of ["/health", "/auth/providers", "/auth/login", "/auth/callback", "/auth/logout"]) {
      expect(publicas.some((op) => op.path === path), `${path} pública`).toBe(true);
    }
  });
  /*
   * Sin excepciones desde el 02-10-2026 (#287, interina): `GET
   * /auth/login/google` —declarada y no servida, 404— se retiró del contrato, y
   * con ella el caso aparte que aquí afirmaba ese 404.
   */
  it.each(publicas)("$method $path es pública: no contesta 401 al anónimo", async ({ method, path }) => {
    const response = await send(method, path.replace(/\{[^}]+\}/g, NEED_MIEL_AGRICOLA));
    expect(response.status).not.toBe(401);
  });

  /*
   * TODA operación que el contrato no declara pública contesta 401 al anónimo,
   * sin excepciones desde el 02-10-2026 (#316).
   *
   * Hubo dos. `GET /auth/login/google` (404: declarada y no servida) pasó al
   * bucle de las públicas el 29-09, cuando el contrato la declaró
   * `security: []`, y salió del contrato el 02-10 (#287, interina). Y `POST /contexts/actions/activate` contestaba 400 «Elige
   * un contexto para continuar» porque validaba el cuerpo ANTES de mirar la
   * sesión: no revelaba datos, pero es el orden equivocado —primero quién
   * eres— y dejaba al contrato prometiendo un 401 que el anónimo no recibía.
   * El controlador comprueba ahora la sesión primero; el 400 sigue existiendo
   * para quien SÍ ha entrado, y lo mide la prueba de abajo.
   */
  it.each(operations.filter(({ method, path }) => !esPublica(path, method)))(
    "$method $path rechaza anónimo con error VT no vacío", async ({ method, path }) => {
      const concrete = path.replace(/\{subjectType\}/g, "need").replace(/\{[^}]+\}/g, NEED_MIEL_AGRICOLA);
      const response = await send(method, concrete);
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ error: { code: "VT_AUTH_REQUIRED" } });
    });
  it("activar contexto sin decir cuál: 400 con sesión, y la sesión no se toca", async () => {
    const response = await send("POST", "/contexts/actions/activate", SID_CARLA, {});
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "VT_VALIDATION_FAILED" } });
    // Ni rota el sid ni lo revoca: un cuerpo inválido no es un cambio de contexto.
    expect(response.headers.get("set-cookie")).toBeNull();
    ok((await send("GET", "/session", SID_CARLA)).status, [200]);
  });
  it.each([["gestor_institucional", SID_MARIA], ["gestor_regional", SID_REGIONAL]])(
    "%s no origina needs y no accede al tenant empresarial", async (_role, sid) => {
      const denied = await send("POST", "/needs", sid, { communeCut: "16301", sectorCode: "salud", title: "Debe rechazarse" });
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

  /*
   * El nombre decía «recorre todos los endpoints del contrato» y recorría 38
   * de 212 (#312, QA C-01). Ahora dice su cifra y la afirma al final: si se
   * añade o se quita una llamada, el número del título deja de ser verdad y la
   * prueba lo dice. El resto de la cobertura de FORMA la ponen las suites de
   * cada módulo y la suma `contrato-cobertura-de-respuestas.test.ts`.
   */
  it(`recorre ${RECORRIDAS} de las ${operations.length} operaciones del contrato con sesión, datos y un único estado admitido`, async () => {
    recorridas.clear(); // sólo cuenta lo que recorre ESTA prueba, no los bucles de arriba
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
    const contextos = await send("GET", "/contexts", SID_RODRIGO);
    ok(contextos.status, [200]);
    await filas(contextos, "contextos de Rodrigo");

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
    const necesidades = await send("GET", "/needs", SID_RODRIGO_ACTIVO);
    ok(necesidades.status, [200]);
    await filas(necesidades, "necesidades de Agrícola Las Vegas");
    const createdNeedRes = await send("POST", "/needs", SID_RODRIGO_ACTIVO, {
      // Calidad en origen: comuna del catálogo (San Carlos) y sector.
      communeCut: "16301", sectorCode: "salud",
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

    /*
     * 200 y nada más. Hasta el 01-10-2026 esto admitía `[200, 503]` y, con el
     * 503, se saltaba aplicar la sugerencia: la mitad del recorrido podía no
     * correr con la prueba en verde (QA C-05). Dentro de la suite la IA es el
     * adaptador de pruebas (`test-setup.ts` impone `AI_PROVIDER=mock`), que no
     * tiene proveedor que se caiga: un 503 aquí es un fallo, no un bloqueo
     * externo.
     */
    const ai = await send("POST", `/needs/${NEED_MIEL_AGRICOLA}/actions/structure-with-ai`, SID_RODRIGO_ACTIVO);
    ok(ai.status, [200]);
    const aiBody = (await ai.json()) as { suggestions: unknown[] };
    expect(aiBody.suggestions).toBeInstanceOf(Array);
    expect(aiBody.suggestions.length).toBeGreaterThan(0);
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
     * sugerencia REAL.
     */
    const aiPropia = await send(
      "POST",
      `/needs/${createdNeedId}/actions/structure-with-ai`,
      SID_RODRIGO_ACTIVO,
    );
    ok(aiPropia.status, [200]);
    const propias = (await aiPropia.json()) as {
      suggestions: { suggestionId: string; text: string; field: string | null }[];
    };
    // Sólo las que declaran campo destino se pueden aplicar; las orientativas
    // devuelven 400 a proposito. Ver CAMPO_POR_CLASE en modules/ai/ai.port.ts.
    const aplicable = propias.suggestions.find((x) => x.field !== null);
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
    expect(leidas.map((x) => x.suggestionId)).toEqual(propias.suggestions.map((x) => x.suggestionId));
    expect(leidas.find((x) => x.suggestionId === aplicable!.suggestionId)!.disposition).toBe(
      "applied_edited",
    );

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

    const documentos = await send("GET", `/needs/${NEED_MIEL_AGRICOLA}/documents`, SID_RODRIGO_ACTIVO);
    ok(documentos.status, [200]);
    await filas(documentos, "documentos de la necesidad, recién adjuntado uno");
    ok((await send("GET", `/needs/${NEED_MIEL_AGRICOLA}/documents/${createdDocId}/content`, SID_RODRIGO_ACTIVO)).status, [200]);

    // Challenges
    const desafios = await send("GET", "/challenges", SID_RODRIGO_ACTIVO);
    ok(desafios.status, [200]);
    await filas(desafios, "desafíos, recién convertido uno");
    ok((await send("GET", `/challenges/${createdChallengeId}`, SID_RODRIGO_ACTIVO)).status, [200]);
    ok((await send("PATCH", `/challenges/${createdChallengeId}`, SID_RODRIGO_ACTIVO, { title: "Challenge actualizado" })).status, [200]);

    /*
     * Membresías de la organización del contexto — #342 (L-196).
     *
     * María es gestora institucional de la UnACh y todavía NO administra la
     * plataforma. La lista la sigue leyendo (`membership.view`, interina); lo
     * que dejó de poder es administrarla: hasta #342 este bloque daba, revocaba,
     * reactivaba, cambiaba el rol y buscaba personas con su sola sesión de
     * gestora. Ahora cada una responde 403, y las mismas llamadas se repiten
     * más abajo, cuando ya tiene la capacidad de plataforma.
     */
    const membresias = await send("GET", "/admin/memberships", SID_MARIA);
    ok(membresias.status, [200]);
    await filas(membresias, "membresías de UnACh");
    ok(
      (
        await send("POST", "/admin/memberships", SID_MARIA, {
          vtIdentityId: CARLA_VT_IDENTITY,
          role: "gestor_institucional",
        })
      ).status,
      [403],
    );
    ok((await send("PATCH", `/admin/memberships/${MEMBRESIA_ANTERIOR}/role`, SID_MARIA, { role: "gestor_institucional" })).status, [403]);
    ok((await send("GET", "/admin/persons?q=ca", SID_MARIA)).status, [403]);

    /*
     * Platform-admin: nadie lo es todavía (beforeAll), y María lo comprueba en
     * carne propia con un 403. Aquí había dos llamadas —`GET /admin/platform`
     * y `POST /admin/platform/actions/claim`— con las que María se quedaba el
     * puesto por estar la tabla vacía. Las dos rutas se retiraron en #346 y ya
     * no están en el contrato, así que no pasan por `send`: que no existen lo
     * afirma `plataforma-sin-reclamo-http.test.ts`. La capacidad llega como
     * llega de verdad a una base: alguien con el rol migrador la escribe. Por
     * eso RECORRIDAS bajó de 44 a 42.
     */
    ok((await send("GET", "/admin/organizations", SID_MARIA)).status, [403]);
    await migrator.query("INSERT INTO platform_admin (vt_identity_id) VALUES ($1)", [MARIA_VT_IDENTITY]);

    /*
     * Con la capacidad de plataforma y la UnACh como contexto, sí administra.
     *
     * Un único estado por operación (QA C-05). Antes: crear admitía
     * `[200, 201, 409]`, y revocar, reactivar y cambiar el rol `[200, 409]`
     * —con lo que el cambio de rol, que pedía el MISMO rol, era siempre un 409
     * y su 200 no se validó nunca—. El estado se prepara en `beforeAll`: Carla
     * llega sin membresía en UnACh y habilitada.
     */
    // #333 (0085): el alta va con el rol de una universidad, que es lo que es la
    // UnACh. Con representante_empresarial sería 400.
    const createMembership = await send("POST", "/admin/memberships", SID_MARIA, {
      vtIdentityId: CARLA_VT_IDENTITY,
      role: "gestor_institucional",
    });
    ok(createMembership.status, [201]);
    managedMembershipId = ((await createMembership.json()) as { membershipId: string }).membershipId;

    ok((await send("POST", `/admin/memberships/${managedMembershipId}/actions/revoke`, SID_MARIA)).status, [200]);
    ok((await send("POST", `/admin/memberships/${managedMembershipId}/actions/reactivate`, SID_MARIA)).status, [200]);
    // El cambio de rol, sobre la membresía anterior a la regla: se pone en regla.
    ok((await send("PATCH", `/admin/memberships/${MEMBRESIA_ANTERIOR}/role`, SID_MARIA, { role: "gestor_institucional" })).status, [200]);

    const personas = await send("GET", "/admin/persons?q=ca", SID_MARIA);
    ok(personas.status, [200]);
    await filas(personas, "personas que casan con «ca»");

    const organizaciones = await send("GET", "/admin/organizations", SID_MARIA);
    ok(organizaciones.status, [200]);
    await filas(organizaciones, "organizaciones de la plataforma");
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
    const directorio = await send("GET", "/admin/persons/directory", SID_MARIA);
    ok(directorio.status, [200]);
    await filas(directorio, "directorio de personas");
    ok((await send("POST", `/admin/persons/${PERSON_CARLA}/actions/deactivate`, SID_MARIA)).status, [200]);
    ok((await send("POST", `/admin/persons/${PERSON_CARLA}/actions/reactivate`, SID_MARIA)).status, [200]);

    /*
     * Lecturas que NINGUNA otra suite pide por HTTP (medido el 01-10-2026 con
     * el contador de `contrato-cobertura-de-respuestas.test.ts`): sin estas
     * líneas su forma no se compara con el contrato en ninguna parte. Aquí se
     * afirma el 200 y el esquema; si el corpus no trae filas, el contador las
     * deja como «sólo vacías» y no las cuenta como validadas.
     */
    for (const lectura of LECTURAS_SIN_OTRA_SUITE) {
      ok((await send("GET", lectura, SID_MARIA)).status, [200]);
    }

    // Indicators and audit
    ok((await send("GET", "/indicators/snapshot", SID_RODRIGO_ACTIVO)).status, [200]);
    const historial = await send("GET", `/audit/need/${createdNeedId}`, SID_RODRIGO_ACTIVO);
    ok(historial.status, [200]);
    await filas(historial, "historial de la necesidad recién creada");

    // cleanup org created in test
    await migrator.query("SELECT set_config('vt.organization_id', $1, false)", [org.organizationId]);
    await migrator.query("DELETE FROM audit_event WHERE organization_id = $1", [org.organizationId]);
    await migrator.query("DELETE FROM organization WHERE id = $1", [org.organizationId]);

    expect(
      recorridas.size,
      `el título dice ${RECORRIDAS} y se validó el 2xx de ${recorridas.size}: ${[...recorridas].sort().join(" · ")}`,
    ).toBe(RECORRIDAS);
  }, 60000);
});
