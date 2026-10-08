/**
 * #267 — un otorgamiento de plataforma que NO se aplica al entrar ya no queda
 * en silencio.
 *
 * ───────────────────────────────────────────────────────────── QUÉ SE PROBABA
 *
 * En el ingreso, `concederPlataformaPendiente` (0052) iba dentro de un `catch`
 * que sólo escribía el código del error por consola. La persona entraba SIN su
 * capacidad de plataforma, no se le decía nada y operación —que registró el
 * correo— no lo veía en ninguna parte. El mismo defecto que #253.
 *
 * Se fuerza el fallo por el camino REAL —callback HTTP del API contra
 * PostgreSQL, con el mock OIDC y el `sub` de María del corpus— con un trigger
 * de prueba que rechaza el INSERT en `platform_admin` SÓLO para la identidad de
 * María. El mensaje del trigger lleva el correo a propósito (QA de #253, H3):
 * así, si alguien vuelve a volcar `err.message` al log, la aserción de «sin
 * correo» cae; con un mensaje sin correo no podría caer nunca.
 *
 * Cuatro casos, y hacen falta los cuatro:
 *  1. falla la concesión con otorgamiento vivo → entra igual, con `aviso=`,
 *     fila en `auth_event` y log sin correo; el otorgamiento sigue vivo;
 *  2. arreglado el fallo → el siguiente ingreso lo concede y NO avisa (sin esta
 *     mitad, un aviso puesto siempre pasaría la prueba 1);
 *  3. falla la concesión SIN otorgamiento vivo (sin EXECUTE sobre la función de
 *     la 0087, la llamada cae) → no se avisa ni se escribe nada:
 *     a quien no tenía permiso de plataforma no se le habla de él;
 *  4. no se puede ni leer si había otorgamiento → aviso DISTINTO, que no afirma
 *     que lo hubiera (QA de #253, H1).
 *
 * Desde la 0087 (#342) la concesión es UNA llamada a una función de la base,
 * `vt_conceder_plataforma_pendiente()`: el trigger del caso 1 la sigue
 * rompiendo —la función inserta en `platform_admin` y el trigger se dispara
 * igual—, y los casos 3 y 4 la rompen retirándole al runtime el EXECUTE.
 */
import "reflect-metadata";
import { escucharEnLoopback, HOST_DE_PRUEBA } from "../../pruebas/escuchar";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import type { AddressInfo } from "node:net";
import { Pool } from "pg";
import { closePool } from "@vt/auth";
import { AppModule } from "../../app.module";
import { startOIDCMockServer } from "./oidc-mock.server";
import { MARIA_SUB } from "../../mocks/mock-corpus";
import { disparadorSinReclamoEncendido, plantarReclamoAnterior } from "../../pruebas/reclamo-anterior";

const CORREO_MARIA = "maria.fuentes@localhost"; // el que afirma el mock OIDC
// El mismo cerrojo que platform-admin-pendiente.test.ts: las dos tocan
// `platform_admin` y `platform_admin_pendiente`.
const CERROJO = 909001;

describe("#267: el otorgamiento de plataforma que no se aplica al entrar no queda en silencio", () => {
  let app: INestApplication;
  let baseUrl: string;
  let oidc: ReturnType<typeof startOIDCMockServer>;
  let migrador: Pool;
  let identidadMaria: string;
  let previas: { vt_identity_id: string; granted_at: Date; granted_by: string | null; origen: string | null }[] = [];
  const envBackup: Record<string, string | undefined> = {};

  const quitarTrigger = async () => {
    await migrador.query(`DROP TRIGGER IF EXISTS vt_prueba_267_rompe ON platform_admin`);
    await migrador.query(`DROP FUNCTION IF EXISTS vt_prueba_267_rompe()`);
  };

  /** Rechaza con SQLSTATE 23514, sólo para María, y con el correo en el mensaje. */
  const romper = async () => {
    await migrador.query(`
      CREATE OR REPLACE FUNCTION vt_prueba_267_rompe() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'prueba 267: rechazo para ${CORREO_MARIA}' USING ERRCODE = '23514';
      END $$`);
    await migrador.query(`
      CREATE TRIGGER vt_prueba_267_rompe BEFORE INSERT ON platform_admin
      FOR EACH ROW WHEN (NEW.vt_identity_id = '${identidadMaria}'::uuid)
      EXECUTE FUNCTION vt_prueba_267_rompe()`);
  };

  /** La función de la 0087 que hace la concesión; el runtime sólo puede EJECUTARLA. */
  const FUNCION = "vt_conceder_plataforma_pendiente(uuid, text, boolean)";

  /**
   * Los permisos de la 0087, tal cual: el runtime LEE el pendiente y EJECUTA la
   * función. Hasta #342 aquí se devolvía además el UPDATE de las dos columnas de
   * consumo (0052); la 0087 se lo retiró —lo consume la función— y devolvérselo
   * desde una prueba dejaría la base con la barrera abierta para las siguientes.
   */
  const restaurarPermisos = async () => {
    await migrador.query(`GRANT SELECT ON platform_admin_pendiente TO vt_app_runtime`);
    await migrador.query(`GRANT EXECUTE ON FUNCTION ${FUNCION} TO vt_app_runtime`);
  };

  const limpiar = async () => {
    await quitarTrigger();
    await restaurarPermisos();
    await migrador.query(`DELETE FROM platform_admin_pendiente WHERE email = $1`, [CORREO_MARIA]);
    if (identidadMaria) {
      await migrador.query(
        `DELETE FROM auth_event WHERE vt_identity_id = $1
            AND event_type IN ('PlatformGrantNotApplied', 'PlatformAdminGranted')`,
        [identidadMaria],
      );
      await migrador.query(`DELETE FROM platform_admin WHERE vt_identity_id = $1`, [identidadMaria]);
    }
  };

  const otorgar = () =>
    migrador.query(`INSERT INTO platform_admin_pendiente (email) VALUES ($1)`, [CORREO_MARIA]);

  const otorgamiento = async () =>
    (
      await migrador.query<{ concedida_a: string | null }>(
        `SELECT concedida_a FROM platform_admin_pendiente WHERE email = $1`,
        [CORREO_MARIA],
      )
    ).rows[0];

  const esDePlataforma = async () =>
    ((await migrador.query(`SELECT 1 FROM platform_admin WHERE vt_identity_id = $1`, [identidadMaria]))
      .rowCount ?? 0) > 0;

  const eventos = async () =>
    (
      await migrador.query<{ outcome_code: string | null; connection: string | null }>(
        `SELECT outcome_code, connection FROM auth_event
          WHERE vt_identity_id = $1 AND event_type = 'PlatformGrantNotApplied'
          ORDER BY id`,
        [identidadMaria],
      )
    ).rows;

  /** Los otorgamientos SÍ concedidos a María (0076): quién y por qué vía. */
  const otorgados = async () =>
    (
      await migrador.query<{ actor_identity: string | null; outcome_code: string | null }>(
        `SELECT actor_identity, outcome_code FROM auth_event
          WHERE vt_identity_id = $1 AND event_type = 'PlatformAdminGranted'
          ORDER BY id`,
        [identidadMaria],
      )
    ).rows;

  /** Un ingreso entero de María por el mock OIDC; devuelve la respuesta del callback. */
  async function ingresar(): Promise<Response> {
    const login = await fetch(
      `${baseUrl}/api/v1/auth/login?login_hint=${encodeURIComponent(MARIA_SUB)}`,
      { redirect: "manual" },
    );
    const autorizar = login.headers.get("location")!;
    const respuesta = await fetch(autorizar, { redirect: "manual" });
    return fetch(respuesta.headers.get("location")!, { redirect: "manual" });
  }

  /** Ingresa con la consola de errores interceptada; devuelve respuesta y log. */
  async function ingresarEscuchando(): Promise<{ respuesta: Response; log: string }> {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const respuesta = await ingresar();
      const log = consola.mock.calls.map((c) => c.map(String).join(" ")).join("\n");
      return { respuesta, log };
    } finally {
      consola.mockRestore();
    }
  }

  const avisosDe = (r: Response) =>
    new URL(r.headers.get("location")!).searchParams.getAll("aviso");

  beforeAll(async () => {
    for (const k of ["AUTH0_DOMAIN", "OIDC_REDIRECT_URI", "AUTH0_CLIENT_ID", "AUTH0_CLIENT_SECRET"]) {
      envBackup[k] = process.env[k];
    }
    migrador = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL!, max: 1 });
    await migrador.query("SELECT pg_advisory_lock($1)", [CERROJO]);

    const r = await migrador.query<{ vt_identity_id: string }>(
      `SELECT vt_identity_id FROM authentication_identity WHERE subject = $1 OR provider || '|' || subject = $1`,
      [MARIA_SUB],
    );
    expect(r.rowCount, "María no está en el corpus sembrado").toBe(1);
    identidadMaria = r.rows[0]!.vt_identity_id;
    previas = (await migrador.query("SELECT vt_identity_id, granted_at, granted_by, origen FROM platform_admin")).rows;
    await limpiar();

    oidc = startOIDCMockServer(0, HOST_DE_PRUEBA);
    if (!oidc.listening) {
      await new Promise<void>((resolve, reject) => {
        oidc.once("listening", () => resolve());
        oidc.once("error", reject);
      });
    }
    process.env.AUTH0_DOMAIN = `http://127.0.0.1:${(oidc.address() as AddressInfo).port}`;
    process.env.AUTH0_CLIENT_ID = "vt-local-dev";
    process.env.AUTH0_CLIENT_SECRET = "vt-local-dev-secret";

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);
    process.env.OIDC_REDIRECT_URI = `${baseUrl}/api/v1/auth/callback`;
  });

  afterAll(async () => {
    try {
      await limpiar();
      // platform_admin como estaba: la prueba 2 hace a María de plataforma.
      // 0087: una fila reclamada antes de #346 no se repone con un INSERT —la
      // base ya no deja nacer un reclamo—, sino con `plantarReclamoAnterior`.
      const conLaBarrera = await disparadorSinReclamoEncendido(migrador);
      for (const fila of previas) {
        if (conLaBarrera && fila.origen === "reclamo") {
          await plantarReclamoAnterior(migrador, fila.vt_identity_id, new Date(fila.granted_at));
          continue;
        }
        await migrador.query(
          `INSERT INTO platform_admin (vt_identity_id, granted_at, granted_by, origen) VALUES ($1, $2, $3, $4)
           ON CONFLICT (vt_identity_id) DO NOTHING`,
          [fila.vt_identity_id, fila.granted_at, fila.granted_by, fila.origen],
        );
      }
    } finally {
      await app?.close();
      if (oidc) await new Promise<void>((resolve) => oidc.close(() => resolve()));
      await migrador.query("SELECT pg_advisory_unlock($1)", [CERROJO]);
      await migrador.end();
      await closePool();
      for (const [k, v] of Object.entries(envBackup)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it("si la concesión falla, entra igual, pero con aviso, bitácora y log sin el correo", async () => {
    await otorgar();
    await romper();
    let r: Awaited<ReturnType<typeof ingresarEscuchando>>;
    try {
      r = await ingresarEscuchando();
    } finally {
      await quitarTrigger();
    }

    // Entra: no se bloquea a nadie por un paso secundario.
    expect(r.respuesta.status).toBe(302);
    expect(r.respuesta.headers.get("set-cookie") ?? "").toMatch(/vt_sid=[^;]/);
    expect(new URL(r.respuesta.headers.get("location")!).searchParams.get("reason")).toBeNull();
    // Pero la pantalla sabe qué pasó.
    expect(avisosDe(r.respuesta)).toEqual(["VT_PLATFORM_GRANT_NOT_APPLIED"]);

    // El otorgamiento sigue vivo (se reintenta) y no hay capacidad a medias.
    expect((await otorgamiento())?.concedida_a).toBeNull();
    expect(await esDePlataforma()).toBe(false);
    // Ni evento de un otorgamiento que no ocurrió (0076: misma transacción).
    expect(await otorgados()).toEqual([]);

    // Constancia en auth_event: identidad y código, nada más.
    expect(await eventos()).toEqual([
      { outcome_code: "VT_PLATFORM_GRANT_NOT_APPLIED", connection: null },
    ]);

    // Y el log dice el código, nunca el correo (que SÍ va en el mensaje del error).
    expect(r.log).toContain("23514");
    expect(r.log).not.toContain(CORREO_MARIA);
  });

  it("arreglado el fallo, el siguiente ingreso lo concede y no avisa", async () => {
    // Sigue vivo desde la prueba anterior; si no, la de arriba no probó nada.
    expect((await otorgamiento())?.concedida_a).toBeNull();

    const respuesta = await ingresar();
    expect(respuesta.status).toBe(302);
    expect(avisosDe(respuesta)).toEqual([]);
    expect(await esDePlataforma()).toBe(true);
    expect((await otorgamiento())?.concedida_a).toBe(identidadMaria);
    // El intento fallido de antes sigue ahí; éste no añade otro.
    expect(await eventos()).toHaveLength(1);
    // 0076 (#295): el ingreso real deja el evento del otorgamiento. Este
    // pendiente se registró sin actor, como los anteriores a la 0076: el evento
    // está igual, con el actor en NULL.
    expect(await otorgados()).toEqual([
      { actor_identity: null, outcome_code: "VT_PLATFORM_GRANT_PENDIENTE" },
    ]);
    const capacidad = await migrador.query(
      `SELECT granted_by, origen FROM platform_admin WHERE vt_identity_id = $1`,
      [identidadMaria],
    );
    expect(capacidad.rows).toEqual([{ granted_by: null, origen: "pendiente" }]);
  });

  it("si falla sin otorgamiento vivo, no avisa ni escribe: no había nada que conceder", async () => {
    await limpiar();
    // Sin otorgamiento la concesión no llega al INSERT, así que el trigger no
    // bastaría para hacerla fallar. Sin EXECUTE sobre la función de la 0087, la
    // llamada cae (42501) aunque no haya filas, y la lectura del aviso —un
    // SELECT llano— sigue funcionando y dice «no había ninguno».
    //
    // Hasta #342 esto se forzaba retirando el UPDATE del pendiente: el SELECT
    // ... FOR UPDATE del runtime caía. Ahora ese bloqueo lo toma la función con
    // los privilegios de su dueño, y los del runtime sobre la tabla no la tocan.
    await migrador.query(`REVOKE EXECUTE ON FUNCTION ${FUNCION} FROM vt_app_runtime`);
    let r: Awaited<ReturnType<typeof ingresarEscuchando>>;
    try {
      r = await ingresarEscuchando();
    } finally {
      await restaurarPermisos();
    }
    expect(r.respuesta.status).toBe(302);
    // Falló de verdad (si no, este caso no mediría nada)...
    expect(r.log).toContain("42501");
    // ...pero a quien no tenía otorgamiento no se le habla de él.
    expect(avisosDe(r.respuesta)).toEqual([]);
    expect(await eventos()).toHaveLength(0);
    expect(await esDePlataforma()).toBe(false);
  });

  it("si ni siquiera se puede leer el otorgamiento, avisa que no se pudo comprobar", async () => {
    await limpiar();
    await otorgar();
    // Falla la concesión (sin EXECUTE sobre la función) y falla también la
    // lectura que decide el aviso (sin SELECT): el caso «no se pudo saber».
    // Hasta #342 bastaba con retirar el SELECT, porque la concesión leía el
    // pendiente con el rol del runtime; ahora lo lee la función, con el de su
    // dueño, y hay que cortarle el paso a ella aparte.
    await migrador.query(`REVOKE EXECUTE ON FUNCTION ${FUNCION} FROM vt_app_runtime`);
    await migrador.query(`REVOKE SELECT ON platform_admin_pendiente FROM vt_app_runtime`);
    let r: Awaited<ReturnType<typeof ingresarEscuchando>>;
    try {
      r = await ingresarEscuchando();
    } finally {
      await restaurarPermisos();
    }
    expect(r.respuesta.status).toBe(302);
    expect(r.respuesta.headers.get("set-cookie") ?? "").toMatch(/vt_sid=[^;]/);
    // No afirma que hubiera otorgamiento: dice que no se pudo comprobar.
    expect(avisosDe(r.respuesta)).toEqual(["VT_PLATFORM_GRANT_UNCHECKED"]);
    expect(await eventos()).toEqual([
      { outcome_code: "VT_PLATFORM_GRANT_UNCHECKED", connection: null },
    ]);
    expect(r.log).toContain("42501");
    expect(r.log).not.toContain(CORREO_MARIA);
    expect((await otorgamiento())?.concedida_a).toBeNull();
  });
});
