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
 *   4. Ninguna ruta SIN política que escriba deja a nadie en la tabla. Ahí es
 *      donde vivía el reclamo («exigir platform.admin para reclamar
 *      platform.admin es circular»), así que se recorren todas las que haya,
 *      leídas del router y no de una lista: reponerlo con otro nombre también
 *      lo pone en rojo.
 *   5. En el código que corre en producción hay UN solo `INSERT INTO
 *      platform_admin`, el del otorgamiento pendiente, y la base no tiene
 *      función que inserte. El runtime no puede crear pendientes.
 *
 * Cómo nace entonces el primer administrador: operación registra el correo con
 * `tools/aprovisionar-cuenta` (fila en `platform_admin_pendiente`, rol
 * migrador) y la persona entra con ese correo verificado. Eso lo miden
 * `platform-admin-quien-otorgo.test.ts`, `tools/aprovisionar-cuenta.test.ts` e
 * `modules/auth/ingreso-plataforma-no-aplicada.test.ts`.
 *
 * LO QUE NO MIDE: el punto 4 recorre las rutas sin política con una identidad
 * SIN contexto y cuerpo vacío. Una ruta con política de dominio que insertara
 * en la tabla no la vería el recorrido; la ve el punto 5, que es una lectura
 * del código y se esquiva componiendo el SQL a trozos. Es un cable trampa, no
 * una demostración: la base deja al runtime insertar en `platform_admin`
 * (lo necesita el otorgamiento pendiente), así que la garantía es que ningún
 * código lo haga.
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
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { REQUIRE_POLICY } from "./guards/policy.guard";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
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
    await migrador.query(`DELETE FROM platform_admin WHERE vt_identity_id = $1`, [NUEVA.identidad]);
    await migrador.query(`DELETE FROM auth_event WHERE vt_identity_id = $1`, [NUEVA.identidad]);
    await migrador.query(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [NUEVA.identidad]);
    await migrador.query(`DELETE FROM rate_limit_counter WHERE subject = $1`, [NUEVA.identidad]);
    await migrador.query(`DELETE FROM vt_identity WHERE id = $1`, [NUEVA.identidad]);
    await migrador.query(`DELETE FROM person WHERE id = $1`, [NUEVA.persona]);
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
    await migrador.query(`INSERT INTO person (id, full_name) VALUES ($1, 'Prueba 346')`, [NUEVA.persona]);
    await migrador.query(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [
      NUEVA.identidad,
      NUEVA.persona,
    ]);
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

  it("ninguna ruta sin política que escriba deja a nadie en platform_admin", async () => {
    const escritoras = capas.filter((c) => !c.politica && ESCRIBEN.has(c.metodo));
    const nombres = escritoras.map((c) => `${c.metodo} ${c.ruta}`);
    // El recorrido tiene algo que recorrer, y es lo que se espera que sea.
    expect(nombres).toContain("POST /api/v1/contexts/actions/activate");

    const culpables: string[] = [];
    for (const c of escritoras) {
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

  it("un solo INSERT INTO platform_admin en el código que corre en producción: el del otorgamiento pendiente", () => {
    const raiz = resolve(__dirname, "../../..");
    // Con o sin esquema y con o sin comillas: `public.platform_admin` y `"platform_admin"` son la misma
    // tabla. La forma escrita a secas dejaba pasar las otras dos (revisión de QA del 08-10).
    const inserta = /insert\s+into\s+(?:public\s*\.\s*)?"?platform_admin"?(?![a-z0-9_])/gi;
    const dondeSeInserta: Record<string, number> = {};
    const fuentes = [
      ...fuentesDe(__dirname),
      ...fuentesDe(resolve(raiz, "packages/auth/src")),
      ...fuentesDe(resolve(raiz, "packages/contracts/src")),
    ];
    expect(fuentes.length, "no se leyó el código").toBeGreaterThan(100);
    for (const fichero of fuentes) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      const veces = readFileSync(fichero, "utf8").match(inserta)?.length ?? 0;
      if (veces > 0) dondeSeInserta[relative(raiz, fichero).replace(/\\/g, "/")] = veces;
    }
    expect(dondeSeInserta).toEqual({ "apps/api/src/db/platform-admin.repository.ts": 1 });
  });

  it("la base no inserta por su cuenta, y el runtime no puede fabricarse un otorgamiento", async () => {
    const funciones = await migrador.query(
      `SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.prosrc ~* 'insert\\s+into\\s+(public\\s*\\.\\s*)?"?platform_admin'`,
    );
    expect(funciones.rows).toEqual([]);
    const permisos = (
      await migrador.query(
        `SELECT has_table_privilege('vt_app_runtime', 'platform_admin_pendiente', 'INSERT') AS crea_pendientes,
                has_table_privilege('vt_app_runtime', 'platform_admin', 'UPDATE')           AS reescribe_la_tabla`,
      )
    ).rows[0];
    expect(permisos).toEqual({ crea_pendientes: false, reescribe_la_tabla: false });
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
