/**
 * #346 — la administración de la plataforma NO SE RECLAMA. HTTP real, PG real.
 *
 * Orden del dueño del 07-10-2026: «esto jamás debe y puede ser un ofrecimiento
 * real». Hasta #346 existía `POST /admin/platform/actions/claim`: con
 * `platform_admin` vacía, la primera identidad autenticada que lo llamara se
 * quedaba la administración de la plataforma entera, sin que nadie se la diera.
 * Y `GET /admin/platform` le decía a cualquier sesión si el puesto estaba libre.
 * Las dos rutas se retiraron; no quedaron «deshabilitadas».
 *
 * Lo que este fichero afirma, con la tabla VACÍA —que es el único estado en el
 * que el reclamo valía—:
 *
 *   1. Las dos rutas no existen, con ningún verbo: el router no las tiene y
 *      responden el 404 de «esa dirección no existe», no un 404 de dominio.
 *   2. Quien entra no se queda el puesto: ni la tabla gana una fila, ni la
 *      sesión dice `platformAdmin`, ni hay evento de otorgamiento.
 *   3. Con la tabla vacía NADIE administra: toda ruta `platform.admin` del
 *      router real niega. Una tabla vacía no es «el primero que llegue».
 *   4. Ninguna ruta SIN política, lea o escriba, deja a nadie en la tabla. Ahí
 *      es donde vivía el reclamo («exigir platform.admin para reclamar
 *      platform.admin es circular»), así que se recorren todas las que haya,
 *      leídas del router y no de una lista: reponerlo con otro nombre también
 *      lo pone en rojo. Desde #342 entran también las que sólo leen: QA
 *      escondió el INSERT en `GET /contexts`.
 *   5. El rol de la aplicación NO PUEDE escribir en `platform_admin` (0087,
 *      #342 paso C): ni INSERT ni DELETE, medido con el permiso y con el
 *      intento. Tampoco puede crear un otorgamiento pendiente ni reabrir uno
 *      ya consumido. La capacidad sólo la da una función de la base,
 *      `vt_conceder_plataforma_pendiente()`, y sólo consumiendo un pendiente
 *      vivo que registró operación: sin él, llamarla no da nada.
 *   6. La base no admite un otorgamiento NUEVO con origen de reclamo, lo
 *      escriba el runtime o el dueño de la tabla; y una fila reclamada antes de
 *      #346 se sigue leyendo y se puede retirar.
 *
 * Cómo nace entonces el primer administrador: operación registra el correo con
 * `tools/aprovisionar-cuenta` (fila en `platform_admin_pendiente`, rol
 * migrador) y la persona entra con ese correo verificado. Eso lo miden
 * `platform-admin-quien-otorgo.test.ts`, `tools/aprovisionar-cuenta.test.ts` e
 * `modules/auth/ingreso-plataforma-no-aplicada.test.ts`.
 *
 * POR QUÉ EL PUNTO 5 DEJÓ DE SER UN CABLE TRAMPA. Hasta la 0087 la base dejaba
 * al runtime insertar en `platform_admin` (0009), y la garantía era que ningún
 * código lo hiciera: aquí se contaban los `INSERT INTO platform_admin` del
 * código de producción y tenía que haber uno. La revisión de QA de #346 lo
 * rompió sin tocar esa cuenta: escondió el INSERT como efecto lateral de una
 * ruta con política (`GET /contexts`), que el recorrido del punto 4 no ve, y
 * entregó el puesto con todo en verde. Ahora ese INSERT, esté donde esté y se
 * escriba como se escriba, recibe «permission denied». La cuenta del código se
 * conserva —tiene que dar CERO— porque dice dónde mirar si alguien lo intenta,
 * pero ya no es lo que lo impide.
 *
 * LO QUE NO MIDE: que el correo esté verificado lo afirma quien llama a la
 * función; la base no puede comprobarlo. Un código de la aplicación que
 * mintiera en ese argumento podría consumir un pendiente VIVO a nombre de otra
 * identidad, mientras esté vivo. Lo mide, por el camino del ingreso,
 * `modules/auth/ingreso-plataforma-no-aplicada.test.ts`.
 *
 * Limpia sólo lo que inserta y devuelve `platform_admin` a como estaba.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { Pool } from "pg";
import { SessionService, closePool, getPool } from "@vt/auth";
import { AppModule } from "./app.module";
import { REQUIRE_POLICY } from "./guards/policy.guard";
import { concederPlataformaPendiente, isPlatformAdmin } from "./db/platform-admin.repository";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { disparadorSinReclamoEncendido, plantarReclamoAnterior } from "./pruebas/reclamo-anterior";
import { escucharEnLoopback } from "./pruebas/escuchar";
import {
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_AGRICOLA_LAS_VEGAS,
  RODRIGO_VT_IDENTITY,
} from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

/**
 * Quien acaba de entrar: identidad propia de esta prueba, sin membresía ni
 * contexto. Es el caso al que se le ofrecía el reclamo («Mi trabajo» sin
 * contexto). Propia y no del corpus porque el recorrido cierra su sesión.
 */
const NUEVA = {
  persona: "00000000-0000-4000-8000-0000000346a1",
  identidad: "00000000-0000-4000-8000-0000000346b1",
};
/**
 * A quien operación SÍ le dejó un otorgamiento pendiente (0087): el lado que
 * debe pasar. Aparte de NUEVA a propósito: el último caso afirma que NUEVA no
 * recibió ningún otorgamiento en todo el fichero.
 */
const CON_PENDIENTE = {
  persona: "00000000-0000-4000-8000-0000000346a2",
  identidad: "00000000-0000-4000-8000-0000000346b2",
};
/** Quien reclamó la plataforma antes de #346: su fila se planta, no se inserta. */
const RECLAMO_ANTERIOR = {
  persona: "00000000-0000-4000-8000-0000000346a3",
  identidad: "00000000-0000-4000-8000-0000000346b3",
};
const PROPIAS = [NUEVA, CON_PENDIENTE, RECLAMO_ANTERIOR];
const SID_NUEVA = "34600000-0000-4000-8000-000000000001";
/** La misma identidad, en la sesión que el recorrido puede cerrar. */
const SID_RECORRIDO = "34600000-0000-4000-8000-000000000002";
/** Con contexto de trabajo: tener organización tampoco da el puesto. */
const SID_CON_CONTEXTO = "34600000-0000-4000-8000-000000000003";

const RETIRADAS = ["/admin/platform", "/admin/platform/actions/claim"] as const;
const VERBOS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const ESCRIBEN = new Set(["POST", "PUT", "PATCH", "DELETE"]);
/** Con forma de uuid y de nadie: lo que va en `:id` al recorrer el router. */
const DE_NADIE = "00000000-0000-4000-8000-0000000346ff";
/** El 404 del filtro global para una ruta que el router no tiene (#177). */
const NO_EXISTE = "Esa dirección no existe en el API. Revisa la ruta y vuelve a intentarlo.";
/** Los otorgamientos pendientes de este fichero: se limpian por su sufijo. */
const MARCA = "@plataforma-342.invalid";
const CORREO_VIVO = `vivo${MARCA}`;
const CORREO_CONSUMIDO = `consumido${MARCA}`;
/** La función de la 0087: el único camino por el que el runtime da la capacidad. */
const FUNCION = "vt_conceder_plataforma_pendiente";

interface Capa {
  ruta: string;
  metodo: string;
  politica: string | undefined;
}

/** Los `.ts` de un directorio que corren en producción: ni pruebas ni sus arneses. */
function fuentesDe(directorio: string): string[] {
  const salida: string[] = [];
  // Rutas compuestas desde __dirname y nombres leídos del propio árbol.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  for (const entrada of readdirSync(directorio, { withFileTypes: true })) {
    const ruta = join(directorio, entrada.name);
    if (entrada.isDirectory()) {
      if (entrada.name === "node_modules" || entrada.name === "pruebas") continue;
      salida.push(...fuentesDe(ruta));
    } else if (entrada.name.endsWith(".ts") && !entrada.name.endsWith(".test.ts")) {
      salida.push(ruta);
    }
  }
  return salida;
}

describe("#346: la administración de la plataforma no se reclama (HTTP real, PG real)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let sessionService: SessionService;
  let migrador: Pool;
  let restaurar: (() => Promise<void>) | undefined;
  let capas: Capa[] = [];
  let otorgamientosAntes = 0;

  const pedir = (metodo: string, ruta: string, sid?: string) =>
    fetch(`${baseUrl}${ruta.startsWith("/api/v1") ? ruta : `/api/v1${ruta}`}`, {
      method: metodo,
      redirect: "manual",
      headers: {
        ...(sid ? { cookie: `vt_sid=${sid}` } : {}),
        ...(ESCRIBEN.has(metodo) ? { "content-type": "application/json" } : {}),
      },
      body: ESCRIBEN.has(metodo) ? "{}" : null,
    });

  const administradores = async (): Promise<number> =>
    Number((await migrador.query(`SELECT count(*)::int AS n FROM platform_admin`)).rows[0].n);

  const otorgamientos = async (): Promise<number> =>
    Number(
      (
        await migrador.query(
          `SELECT count(*)::int AS n FROM auth_event
            WHERE event_type = 'PlatformAdminGranted' AND vt_identity_id = ANY($1::uuid[])`,
          [[NUEVA.identidad, RODRIGO_VT_IDENTITY]],
        )
      ).rows[0].n,
    );

  const abrirSesiones = async () => {
    await sessionService.registerFixture(SID_NUEVA, {
      identityId: NUEVA.identidad,
      displayName: "Prueba 346",
    });
    await sessionService.registerFixture(SID_RECORRIDO, {
      identityId: NUEVA.identidad,
      displayName: "Prueba 346",
    });
    await sessionService.registerFixture(SID_CON_CONTEXTO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
  };

  const limpiar = async () => {
    const identidades = PROPIAS.map((p) => p.identidad);
    await migrador.query(`DELETE FROM platform_admin_pendiente WHERE email LIKE $1`, [`%${MARCA}`]);
    await migrador.query(`DELETE FROM platform_admin WHERE vt_identity_id = ANY($1::uuid[])`, [identidades]);
    await migrador.query(`DELETE FROM auth_event WHERE vt_identity_id = ANY($1::uuid[])`, [identidades]);
    await migrador.query(`DELETE FROM vt_session WHERE vt_identity_id = ANY($1::uuid[])`, [identidades]);
    await migrador.query(`DELETE FROM rate_limit_counter WHERE subject = ANY($1::text[])`, [identidades]);
    await migrador.query(`DELETE FROM vt_identity WHERE id = ANY($1::uuid[])`, [identidades]);
    await migrador.query(`DELETE FROM person WHERE id = ANY($1::uuid[])`, [PROPIAS.map((p) => p.persona)]);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    const direccion = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${direccion.port}`;
    sessionService = app.get(SessionService);

    // El router REAL: qué rutas hay y con qué política, no una lista a mano.
    // (`_router` primero: en Express 4 el getter `app.router` lanza.)
    const reflector = app.get(Reflector);
    const servidor = app.getHttpAdapter().getInstance();
    const pila = (servidor._router?.stack ?? servidor.router?.stack ?? []) as Array<{
      route?: { path: string; stack: Array<{ method: string; handle: unknown }> };
    }>;
    capas = pila
      .filter((c) => c.route)
      .flatMap((c) =>
        c.route!.stack.map((s) => {
          const fn = s.handle as { __handler?: unknown };
          return {
            ruta: c.route!.path,
            metodo: (s.method ?? "").toUpperCase(),
            politica: reflector.get<string | undefined>(REQUIRE_POLICY, (fn.__handler ?? fn) as never),
          };
        }),
      );

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    // Tabla VACÍA y candado tomado hasta `afterAll` (#149): nadie administra.
    restaurar = await aislarPlatformAdmin(migrador, []);
    await limpiar();
    for (const p of PROPIAS) {
      await migrador.query(`INSERT INTO person (id, full_name) VALUES ($1, 'Prueba 346')`, [p.persona]);
      await migrador.query(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [p.identidad, p.persona]);
    }
    await abrirSesiones();
    otorgamientosAntes = await otorgamientos();
  });

  afterAll(async () => {
    try {
      // Antes de reponer: si algo se coló en la tabla, que no quede.
      await limpiar();
    } finally {
      try {
        await restaurar?.();
      } finally {
        await migrador?.end();
        await app?.close();
        await closePool();
      }
    }
  });

  /*
   * Cada caso parte de la tabla vacía. Si uno deja a alguien dentro —que es el
   * fallo que este fichero busca— falla él, con su nombre, y los siguientes
   * miden lo suyo en vez de heredar el puesto y fallar todos por la misma
   * causa. La tabla es de este fichero hasta `afterAll`: el candado está tomado
   * y lo que había se repone al terminar. El otorgamiento, en cambio, deja un
   * evento que aquí no se borra: lo cuenta el último caso.
   */
  beforeEach(async () => {
    await migrador.query(`DELETE FROM platform_admin`);
  });

  it("la premisa: la tabla está vacía, las dos sesiones valen y ninguna administra", async () => {
    expect(await administradores()).toBe(0);
    for (const sid of [SID_NUEVA, SID_CON_CONTEXTO]) {
      const sesion = await pedir("GET", "/session", sid);
      // Si la sesión no valiera, los 404 de abajo no dirían nada de la ruta.
      expect(sesion.status).toBe(200);
      expect(((await sesion.json()) as { platformAdmin?: boolean }).platformAdmin).toBe(false);
    }
    expect(capas.length, "no se leyó el router: lo de abajo no mediría nada").toBeGreaterThan(25);
  });

  it("el router no tiene ninguna ruta bajo /admin/platform: no está, no «deshabilitada»", () => {
    const quedan = capas
      .filter((c) => c.ruta === "/api/v1/admin/platform" || c.ruta.startsWith("/api/v1/admin/platform/"))
      .map((c) => `${c.metodo} ${c.ruta}`);
    expect(quedan).toEqual([]);
  });

  describe.each(RETIRADAS)("%s", (ruta) => {
    it.each(VERBOS)("%s → 404 «esa dirección no existe», y nadie se queda el puesto", async (verbo) => {
      for (const [quien, sid] of [
        ["quien acaba de entrar", SID_NUEVA],
        ["quien tiene contexto", SID_CON_CONTEXTO],
      ] as const) {
        const res = await pedir(verbo, ruta, sid);
        expect(res.status, `${verbo} ${ruta} · ${quien}`).toBe(404);
        const cuerpo = (await res.json()) as { error: { code: string; message: string } };
        expect(cuerpo.error.code).toBe("VT_NOT_FOUND");
        // El 404 de una ruta que no existe, no el de un handler que dice que no.
        expect(cuerpo.error.message).toBe(NO_EXISTE);
        expect(JSON.stringify(cuerpo)).not.toMatch(/platformAdmin|claimed|youAreAdmin/);
      }
      // Sin sesión tampoco hay nada que servir.
      const anonimo = await pedir(verbo, ruta);
      expect(anonimo.status, `${verbo} ${ruta} · sin sesión`).toBe(404);

      expect(await administradores(), `${verbo} ${ruta} dejó a alguien en platform_admin`).toBe(0);
    });
  });

  it("con la tabla vacía nadie administra: toda ruta platform.admin del router niega", async () => {
    const dePlataforma = capas.filter((c) => c.politica === "platform.admin");
    // Si el metadato dejara de leerse, la lista saldría vacía y esto pasaría sin pedir nada.
    expect(dePlataforma.length, "no se encontraron rutas platform.admin en el router").toBeGreaterThan(10);

    const abiertas: string[] = [];
    for (const c of dePlataforma) {
      for (const sid of [SID_NUEVA, SID_CON_CONTEXTO]) {
        const res = await pedir(c.metodo, c.ruta.replace(/:[A-Za-z_]+/g, DE_NADIE), sid);
        const codigo = ((await res.json().catch(() => null)) as { error?: { code?: string } } | null)?.error?.code;
        if (res.status !== 403 || codigo !== "VT_AUTH_FORBIDDEN") {
          abiertas.push(`${c.metodo} ${c.ruta} → ${res.status} ${codigo ?? ""}`.trim());
        }
      }
    }
    expect(abiertas, "rutas de plataforma que no negaron con la tabla vacía").toEqual([]);
    expect(await administradores()).toBe(0);
  });

  /*
   * Hasta #342 este recorrido miraba sólo las rutas sin política QUE ESCRIBEN,
   * porque ahí vivía el reclamo. La revisión de QA de #346 escondió el INSERT
   * en una que LEE —`GET /contexts`— y el recorrido no lo vio. Ahora se
   * recorren todas las rutas sin política, con el verbo que tengan. Con la 0087
   * ese INSERT ya no entra, esté donde esté; el recorrido queda para que, si un
   * día la base vuelve a dejarlo, se vea aquí con el nombre de la ruta.
   */
  it("ninguna ruta sin política, lea o escriba, deja a nadie en platform_admin", async () => {
    const sinPolitica = capas.filter((c) => !c.politica);
    const nombres = sinPolitica.map((c) => `${c.metodo} ${c.ruta}`);
    // El recorrido tiene algo que recorrer, y es lo que se espera que sea: la
    // que escribía el reclamo y la que QA usó para esconderlo.
    expect(nombres).toContain("POST /api/v1/contexts/actions/activate");
    expect(nombres).toContain("GET /api/v1/contexts");

    const culpables: string[] = [];
    for (const c of sinPolitica) {
      // Se reabre antes de cada una: entre estas rutas está la de salir.
      await abrirSesiones();
      const res = await pedir(c.metodo, c.ruta.replace(/:[A-Za-z_]+/g, DE_NADIE), SID_RECORRIDO);
      if ((await administradores()) !== 0) {
        culpables.push(`${c.metodo} ${c.ruta} → ${res.status}`);
        await migrador.query(`DELETE FROM platform_admin`);
      }
    }
    await abrirSesiones();
    expect(culpables, "rutas que dieron la administración de la plataforma con la tabla vacía").toEqual([]);
  });

  // ───────────────────── 5. El runtime no escribe la tabla (0087, #342 paso C)

  it("el código que corre en producción ya no inserta en platform_admin: llama a la función, en un solo sitio", () => {
    const raiz = resolve(__dirname, "../../..");
    // Con o sin esquema y con o sin comillas: `public.platform_admin` y `"platform_admin"` son la misma
    // tabla. La forma escrita a secas dejaba pasar las otras dos (revisión de QA del 08-10).
    // Se busca sobre el texto con los blancos reducidos a un espacio, y el esquema va como
    // alternativa y no como grupo opcional: una repetición dentro de otra es lo que el lint marca
    // como insegura (`security/detect-unsafe-regex`; la forma anterior, de #346, no pasaba el lint).
    const inserta = /insert into (?:public ?\. ?"?|"?)platform_admin"?(?![a-z0-9_])/gi;
    const llama = /\bvt_conceder_plataforma_pendiente ?\( ?\$1/g;
    const dondeSeInserta: Record<string, number> = {};
    const dondeSeLlama: Record<string, number> = {};
    const fuentes = [
      ...fuentesDe(__dirname),
      ...fuentesDe(resolve(raiz, "packages/auth/src")),
      ...fuentesDe(resolve(raiz, "packages/contracts/src")),
    ];
    expect(fuentes.length, "no se leyó el código").toBeGreaterThan(100);
    for (const fichero of fuentes) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      const texto = readFileSync(fichero, "utf8").replace(/\s+/g, " ");
      const donde = relative(raiz, fichero).replace(/\\/g, "/");
      const inserciones = texto.match(inserta)?.length ?? 0;
      if (inserciones > 0) dondeSeInserta[donde] = inserciones;
      const llamadas = texto.match(llama)?.length ?? 0;
      if (llamadas > 0) dondeSeLlama[donde] = llamadas;
    }
    // Ya no es lo que lo impide —lo impide el permiso, abajo—: dice dónde mirar.
    expect(dondeSeInserta).toEqual({});
    expect(dondeSeLlama).toEqual({ "apps/api/src/db/platform-admin.repository.ts": 1 });
  });

  it("el rol de la aplicación no tiene permiso para escribir platform_admin ni para tocar un otorgamiento pendiente", async () => {
    const permisos = (
      await migrador.query(
        `SELECT has_table_privilege('vt_app_runtime', 'platform_admin', 'INSERT')   AS inserta,
                has_table_privilege('vt_app_runtime', 'platform_admin', 'DELETE')   AS borra,
                has_table_privilege('vt_app_runtime', 'platform_admin', 'UPDATE')   AS reescribe,
                has_table_privilege('vt_app_runtime', 'platform_admin', 'TRUNCATE') AS vacia,
                has_table_privilege('vt_app_runtime', 'platform_admin', 'SELECT')   AS lee,
                has_table_privilege('vt_app_runtime', 'platform_admin_pendiente', 'INSERT') AS crea_pendientes,
                has_table_privilege('vt_app_runtime', 'platform_admin_pendiente', 'DELETE') AS borra_pendientes,
                has_column_privilege('vt_app_runtime', 'platform_admin_pendiente', 'concedida_a', 'UPDATE')  AS reabre_a_quien,
                has_column_privilege('vt_app_runtime', 'platform_admin_pendiente', 'concedida_en', 'UPDATE') AS reabre_cuando,
                has_table_privilege('vt_app_runtime', 'platform_admin_pendiente', 'SELECT') AS lee_pendientes`,
      )
    ).rows[0];
    expect(permisos).toEqual({
      inserta: false,
      borra: false,
      reescribe: false,
      vacia: false,
      // Leer sí: lo necesita `isPlatformAdmin` en cada petición.
      lee: true,
      crea_pendientes: false,
      borra_pendientes: false,
      reabre_a_quien: false,
      reabre_cuando: false,
      lee_pendientes: true,
    });
  });

  /*
   * El permiso de arriba, ejercido. Es el INSERT que la revisión de QA de #346
   * escondió en `GET /contexts`: con la MISMA conexión que usa el API —el pool
   * del runtime, con su `SET ROLE vt_app_runtime`—. Da igual desde qué ruta
   * salga o cómo esté escrito: no entra.
   */
  it("el INSERT directo del runtime recibe «permission denied», y el DELETE también: nadie se queda el puesto ni se lo quita a otro", async () => {
    const rolDelPool = (await getPool().query(`SELECT current_user AS rol`)).rows[0].rol;
    // Si el pool no fuera el del runtime, los rechazos de abajo no medirían al API.
    expect(rolDelPool).toBe("vt_app_runtime");

    for (const sentencia of [
      `INSERT INTO platform_admin (vt_identity_id) VALUES ($1)`,
      `INSERT INTO platform_admin (vt_identity_id, granted_by, origen) VALUES ($1, NULL, 'pendiente')`,
      `INSERT INTO public."platform_admin" (vt_identity_id) VALUES ($1) ON CONFLICT DO NOTHING`,
    ]) {
      await expect(getPool().query(sentencia, [NUEVA.identidad]), sentencia).rejects.toMatchObject({
        code: "42501",
        message: expect.stringMatching(/permission denied for table platform_admin/),
      });
    }
    expect(await administradores()).toBe(0);
    expect(await isPlatformAdmin(NUEVA.identidad)).toBe(false);

    // Y quitarle la plataforma a quien la tiene tampoco es del runtime.
    await migrador.query(`INSERT INTO platform_admin (vt_identity_id) VALUES ($1)`, [CON_PENDIENTE.identidad]);
    await expect(
      getPool().query(`DELETE FROM platform_admin WHERE vt_identity_id = $1`, [CON_PENDIENTE.identidad]),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(getPool().query(`DELETE FROM platform_admin`)).rejects.toMatchObject({ code: "42501" });
    expect(await administradores()).toBe(1);
  });

  it("la base tiene UNA función que inserta en platform_admin: del migrador, SECURITY DEFINER, y sólo la ejecuta el runtime", async () => {
    const funciones = await migrador.query<{
      proname: string;
      dueno: string;
      secdef: boolean;
      config: string[] | null;
      dueno_super: boolean;
      dueno_salta_rls: boolean;
      runtime_ejecuta: boolean;
      publico_ejecuta: boolean;
    }>(
      `SELECT p.proname,
              pg_get_userbyid(p.proowner) AS dueno,
              p.prosecdef AS secdef,
              p.proconfig AS config,
              r.rolsuper AS dueno_super,
              r.rolbypassrls AS dueno_salta_rls,
              has_function_privilege('vt_app_runtime', p.oid, 'EXECUTE') AS runtime_ejecuta,
              EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0) AS publico_ejecuta
         FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
         JOIN pg_roles r ON r.oid = p.proowner
        WHERE n.nspname = 'public' AND p.prosrc ~* 'insert\\s+into\\s+(public\\s*\\.\\s*)?"?platform_admin"?[^a-z0-9_]'`,
    );
    expect(funciones.rows).toEqual([
      {
        proname: FUNCION,
        dueno: "vt_migrator",
        secdef: true,
        config: ["search_path=pg_catalog, public, pg_temp"],
        // LEARN-040: el dueño no es superusuario ni salta la RLS…
        dueno_super: false,
        dueno_salta_rls: false,
        runtime_ejecuta: true,
        publico_ejecuta: false,
      },
    ]);
    // …así que la función sólo funciona mientras las tablas que toca NO lleven RLS.
    const conRls = await migrador.query(
      `SELECT relname FROM pg_class
        WHERE relname IN ('platform_admin', 'platform_admin_pendiente', 'auth_event', 'vt_identity', 'person')
          AND relnamespace = 'public'::regnamespace AND relrowsecurity`,
    );
    expect(conRls.rows, "con RLS, la función dejaría de ver el pendiente o de insertar").toEqual([]);
  });

  it("la función no da nada sin un otorgamiento VIVO que registró operación; con él, da la capacidad una vez y lo deja escrito", async () => {
    // Sin pendiente: llamarla, con el argumento que sea, no da nada. Es lo único
    // que un código de la aplicación puede intentar ahora.
    for (const correo of [`nadie${MARCA}`, CORREO_VIVO, "", null]) {
      const r = await getPool().query(`SELECT ${FUNCION}($1::uuid, $2::text, true) AS concedida`, [
        NUEVA.identidad,
        correo,
      ]);
      expect(r.rows[0].concedida, `sin pendiente, con «${correo}»`).toBe(false);
    }
    expect(await administradores()).toBe(0);

    // El runtime no puede fabricarse el pendiente…
    await expect(
      getPool().query(`INSERT INTO platform_admin_pendiente (email) VALUES ($1)`, [CORREO_VIVO]),
    ).rejects.toMatchObject({ code: "42501" });

    // …lo registra operación, con el rol migrador.
    await migrador.query(`INSERT INTO platform_admin_pendiente (email) VALUES ($1)`, [CORREO_VIVO]);

    // Sin correo verificado sigue sin dar nada, y NO consume el pendiente.
    expect(await concederPlataformaPendiente(CON_PENDIENTE.identidad, CORREO_VIVO, false)).toBe(false);
    for (const verificado of [false, null]) {
      const r = await getPool().query(`SELECT ${FUNCION}($1::uuid, $2::text, $3::boolean) AS concedida`, [
        CON_PENDIENTE.identidad,
        CORREO_VIVO,
        verificado,
      ]);
      expect(r.rows[0].concedida, `verificado = ${verificado}`).toBe(false);
    }
    expect(await administradores()).toBe(0);

    // EL LADO QUE DEBE PASAR, por la función del repositorio que llama el ingreso.
    expect(await concederPlataformaPendiente(CON_PENDIENTE.identidad, CORREO_VIVO, true)).toBe(true);
    expect(await isPlatformAdmin(CON_PENDIENTE.identidad)).toBe(true);
    const fila = await migrador.query(
      `SELECT pa.origen, pa.granted_by, pp.concedida_a, pp.concedida_en IS NOT NULL AS consumido,
              (SELECT count(*)::int FROM auth_event e
                WHERE e.event_type = 'PlatformAdminGranted' AND e.vt_identity_id = pa.vt_identity_id
                  AND e.outcome_code = 'VT_PLATFORM_GRANT_PENDIENTE') AS eventos
         FROM platform_admin pa, platform_admin_pendiente pp
        WHERE pa.vt_identity_id = $1 AND pp.email = $2`,
      [CON_PENDIENTE.identidad, CORREO_VIVO],
    );
    expect(fila.rows).toEqual([
      { origen: "pendiente", granted_by: null, concedida_a: CON_PENDIENTE.identidad, consumido: true, eventos: 1 },
    ]);

    // Una vez: el mismo pendiente no sirve para otra identidad.
    expect(await concederPlataformaPendiente(NUEVA.identidad, CORREO_VIVO, true)).toBe(false);
    expect(await isPlatformAdmin(NUEVA.identidad)).toBe(false);
    expect(await administradores()).toBe(1);
  });

  it("un otorgamiento ya consumido no se reabre desde el runtime para dárselo a otra identidad", async () => {
    await migrador.query(
      `INSERT INTO platform_admin_pendiente (email, concedida_a, concedida_en) VALUES ($1, $2, now())`,
      [CORREO_CONSUMIDO, CON_PENDIENTE.identidad],
    );
    // Sin la 0087 esto pasaba: el runtime tenía UPDATE sobre estas dos columnas
    // (0052), y con el pendiente otra vez vivo la función se lo daría a quien fuera.
    await expect(
      getPool().query(
        `UPDATE platform_admin_pendiente SET concedida_a = NULL, concedida_en = NULL WHERE email = $1`,
        [CORREO_CONSUMIDO],
      ),
    ).rejects.toMatchObject({ code: "42501" });
    expect(await concederPlataformaPendiente(NUEVA.identidad, CORREO_CONSUMIDO, true)).toBe(false);
    expect(await administradores()).toBe(0);
  });

  // ─────────────────── 6. La base no admite un reclamo NUEVO (criterio de #346)

  it("un otorgamiento NUEVO con origen reclamo no entra: ni como runtime (sin permiso) ni como dueño de la tabla (el disparador)", async () => {
    // Como runtime ni llega al disparador: no tiene INSERT.
    await expect(
      getPool().query(`INSERT INTO platform_admin (vt_identity_id, granted_by, origen) VALUES ($1, $1, 'reclamo')`, [
        NUEVA.identidad,
      ]),
    ).rejects.toMatchObject({ code: "42501" });

    // Como migrador —el dueño, que sí puede insertar— lo rechaza el disparador,
    // con su nombre. A nombre propio, que es como lo escribía el reclamo de antes.
    await expect(
      migrador.query(`INSERT INTO platform_admin (vt_identity_id, granted_by, origen) VALUES ($1, $1, 'reclamo')`, [
        NUEVA.identidad,
      ]),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "platform_admin_sin_reclamo_nuevo",
      message: expect.stringMatching(/no se reclama/),
    });

    // Tampoco pasa a serlo una fila que ya existe.
    await migrador.query(`INSERT INTO platform_admin (vt_identity_id) VALUES ($1)`, [NUEVA.identidad]);
    await expect(
      migrador.query(`UPDATE platform_admin SET origen = 'reclamo', granted_by = vt_identity_id WHERE vt_identity_id = $1`, [
        NUEVA.identidad,
      ]),
    ).rejects.toMatchObject({ code: "23514", constraint: "platform_admin_sin_reclamo_nuevo" });

    // Control: el mismo dueño SÍ inserta y actualiza cuando no es un reclamo.
    // Sin esto, un rechazo por cualquier otra causa pasaría por la regla.
    const pasa = await migrador.query(
      `UPDATE platform_admin SET origen = 'pendiente' WHERE vt_identity_id = $1 RETURNING origen`,
      [NUEVA.identidad],
    );
    expect(pasa.rows).toEqual([{ origen: "pendiente" }]);
    const reclamadas = await migrador.query(`SELECT count(*)::int AS n FROM platform_admin WHERE origen = 'reclamo'`);
    expect(reclamadas.rows[0].n).toBe(0);
  });

  it("una fila reclamada ANTES de #346 sigue ahí: administra, se lee, y se puede retirar", async () => {
    await plantarReclamoAnterior(migrador, RECLAMO_ANTERIOR.identidad, new Date("2026-09-01T12:00:00.000Z"));
    // Plantarla apaga el disparador dentro de su propia sentencia: aquí ya está encendido.
    expect(await disparadorSinReclamoEncendido(migrador)).toBe(true);

    // La lee el runtime por el camino de cada petición, y por HTTP administra.
    expect(await isPlatformAdmin(RECLAMO_ANTERIOR.identidad)).toBe(true);
    const leida = await getPool().query(
      `SELECT origen, granted_by FROM platform_admin WHERE vt_identity_id = $1`,
      [RECLAMO_ANTERIOR.identidad],
    );
    expect(leida.rows).toEqual([{ origen: "reclamo", granted_by: RECLAMO_ANTERIOR.identidad }]);
    const SID_RECLAMO = "34600000-0000-4000-8000-000000000004";
    await sessionService.registerFixture(SID_RECLAMO, {
      identityId: RECLAMO_ANTERIOR.identidad,
      displayName: "Prueba 346",
    });
    const organizaciones = await pedir("GET", "/admin/organizations", SID_RECLAMO);
    expect(organizaciones.status).toBe(200);

    // Se puede corregir en lo demás sin tocar el origen…
    const corregida = await migrador.query(
      `UPDATE platform_admin SET granted_at = now() WHERE vt_identity_id = $1 RETURNING origen`,
      [RECLAMO_ANTERIOR.identidad],
    );
    expect(corregida.rows).toEqual([{ origen: "reclamo" }]);

    // …y se retira, con el rol migrador: deja de administrar en la petición siguiente.
    const retirada = await migrador.query(`DELETE FROM platform_admin WHERE vt_identity_id = $1`, [
      RECLAMO_ANTERIOR.identidad,
    ]);
    expect(retirada.rowCount).toBe(1);
    expect(await isPlatformAdmin(RECLAMO_ANTERIOR.identidad)).toBe(false);
    expect((await pedir("GET", "/admin/organizations", SID_RECLAMO)).status).toBe(403);
  });

  it("al terminar: en todo el fichero no hubo ni un otorgamiento, y las sesiones siguen sin administrar", async () => {
    // El evento es lo que no se borra entre casos: si algún camino otorgó, está aquí.
    expect(await otorgamientos(), "algún caso dejó un PlatformAdminGranted").toBe(otorgamientosAntes);
    for (const sid of [SID_NUEVA, SID_CON_CONTEXTO]) {
      const sesion = await pedir("GET", "/session", sid);
      expect(sesion.status).toBe(200);
      expect(((await sesion.json()) as { platformAdmin?: boolean }).platformAdmin).toBe(false);
    }
  });
});
