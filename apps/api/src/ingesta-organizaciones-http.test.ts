/**
 * La ingesta masiva de organizaciones, por HTTP y contra PostgreSQL real.
 *
 * Es el último hueco estructural para usar esto a nivel nacional, y lo que se mide
 * aquí no es que «funcione»: es que las tres cosas que arruinan una carga masiva no
 * puedan pasar.
 *
 *  1. **Que escriba sin que nadie lo pida.** El ensayo es el modo por defecto, así
 *     que se comprueba contra la base que una llamada sin `aplicar` deja el conteo
 *     EXACTAMENTE igual. Sin esa comprobación, «no escribió» es una afirmación del
 *     informe sobre sí mismo.
 *
 *  2. **Que duplique al reintentar.** Subir dos veces el mismo archivo es lo que
 *     hace cualquiera que corrija tres filas de mil, y el esquema NO lo impide:
 *     `legal_name` no tiene restricción de unicidad. Si la ingesta no dedupe, la
 *     segunda carga crea todo otra vez y nadie lo ve hasta que los convenios están
 *     repartidos entre dos fichas.
 *
 *  3. **Que aplique a medias.** Una fila mala no puede dejar 988 organizaciones
 *     creadas y un archivo que ya no se puede volver a subir.
 *
 * Y una cuarta que no es de la ingesta sino del producto: que la organización
 * cargada APAREZCA EN EL MAPA. El modelo territorial está cableado desde la
 * migración 0057 y hasta hoy no tenía un solo dato.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool, type PoolClient } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_RODRIGO_AGRICOLA,
} from "./mocks/mock-corpus";
import { FILAS_MAXIMAS } from "./modules/organizaciones/ingesta";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const SID_ADMIN = "cccc1111-2222-4333-8444-5555555500a1";
const SID_NO_ADMIN = "cccc1111-2222-4333-8444-5555555500a2";

/** Un prefijo propio para poder limpiar sin tocar nada del corpus. */
const MARCA = "ZZ Ingesta Prueba";

describe("POST /admin/organizations/import", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  let restaurarAdmins: () => Promise<void>;

  const importar = (csv: string, sid: string, aplicar = false) =>
    fetch(`${baseUrl}/api/v1/admin/organizations/import${aplicar ? "?aplicar=1" : ""}`, {
      method: "POST",
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json" },
      body: JSON.stringify({ csv }),
    });

  /** El oráculo: cuántas de las nuestras hay de verdad en la base. */
  const cuantas = async () => {
    const r = await migrador.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM organization WHERE legal_name LIKE $1`,
      [`${MARCA}%`],
    );
    return Number(r.rows[0]!.n);
  };

  /*
   * `audit_event` lleva FORCE ROW LEVEL SECURITY, y eso le aplica TAMBIÉN a
   * `vt_migrator` (ADR-043). Sin fijar el tenant, el DELETE no falla: borra CERO
   * filas en silencio, y luego el DELETE de la organización choca contra la clave
   * foránea con un error que parece de otra cosa. Es la firma de RLS —varias tablas
   * en cero a la vez— y por eso el contexto se pone por cada organización.
   */
  const conContextoDeCadaUna = async (fn: (c: PoolClient, orgId: string) => Promise<void>) => {
    const c = await migrador.connect();
    try {
      const orgs = await c.query<{ id: string }>(
        `SELECT id FROM organization WHERE legal_name LIKE $1`,
        [`${MARCA}%`],
      );
      for (const o of orgs.rows) {
        await c.query(`SELECT set_config('vt.organization_id', $1, false)`, [o.id]);
        await fn(c, o.id);
      }
    } finally {
      c.release();
    }
  };

  const limpiar = async () => {
    await conContextoDeCadaUna(async (c, orgId) => {
      await c.query(`DELETE FROM audit_event WHERE organization_id = $1`, [orgId]);
    });
    await migrador.query(`DELETE FROM organization WHERE legal_name LIKE $1`, [`${MARCA}%`]);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    restaurarAdmins = await aislarPlatformAdmin(migrador, [MARIA_VT_IDENTITY]);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_ADMIN, { identityId: MARIA_VT_IDENTITY });
    /*
     * Con contexto COMPLETO, no a medias: `vt_session_contexto_coherente` exige
     * organización y membresía juntas, y una sesión con sólo la primera ni siquiera
     * se puede sembrar. Rodrigo entra como representante empresarial, que es lo más
     * parecido a «alguien dentro del producto que no administra la plataforma».
     */
    await svc.registerFixture(SID_NO_ADMIN, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await limpiar();
  });

  afterAll(async () => {
    await limpiar();
    await restaurarAdmins();
    await migrador.end();
    await app.close();
    await closePool();
  });

  beforeEach(limpiar);

  // ───────────────────────────────────────────────────────── Quién puede

  it("sin sesión no se puede cargar el país", async () => {
    const res = await fetch(`${baseUrl}/api/v1/admin/organizations/import`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ csv: "nombre_legal,tipo\nX,empresa\n" }),
    });
    expect(res.status).toBe(401);
  });

  it("y con sesión pero sin ser de plataforma, tampoco", async () => {
    const res = await importar("nombre_legal,tipo\nX,empresa\n", SID_NO_ADMIN, true);
    expect(res.status).toBe(403);
    expect(await cuantas()).toBe(0);
  });

  // ─────────────────────────────────────────── El ensayo NO escribe

  it("sin `aplicar`, informa y la base NO cambia", async () => {
    const csv = `nombre_legal,tipo,cut\n${MARCA} Uno,universidad,16101\n${MARCA} Dos,empresa,13101\n`;
    const res = await importar(csv, SID_ADMIN);
    expect(res.status).toBe(200);
    const informe = await res.json();
    expect(informe).toMatchObject({ leidas: 2, nuevas: 2, rechazadas: 0, aplicado: false });
    // El oráculo, no el informe: «no escribí» no puede probarse con quien escribe.
    expect(await cuantas()).toBe(0);
  });

  it("`?aplicar=0` y `?aplicar=false` siguen siendo ensayo: ante la duda, no se escribe", async () => {
    const csv = `nombre_legal,tipo\n${MARCA} Uno,universidad\n`;
    for (const q of ["0", "false", "si", ""]) {
      const res = await fetch(`${baseUrl}/api/v1/admin/organizations/import?aplicar=${q}`, {
        method: "POST",
        headers: { cookie: `vt_sid=${SID_ADMIN}`, "content-type": "application/json" },
        body: JSON.stringify({ csv }),
      });
      expect((await res.json()).aplicado, `con aplicar=${q}`).toBe(false);
    }
    expect(await cuantas()).toBe(0);
  });

  // ─────────────────────────────────────────── Aplicar, y volver a aplicar

  it("con `aplicar=1` crea, y el informe cuadra con la base", async () => {
    const csv = `nombre_legal,tipo,cut\n${MARCA} Uno,universidad,16101\n${MARCA} Dos,empresa,13101\n`;
    const informe = await (await importar(csv, SID_ADMIN, true)).json();
    expect(informe).toMatchObject({ nuevas: 2, yaExistian: 0, rechazadas: 0, aplicado: true });
    expect(await cuantas()).toBe(2);
  });

  it("subir el MISMO archivo otra vez no duplica nada", async () => {
    const csv = `nombre_legal,tipo,cut\n${MARCA} Uno,universidad,16101\n`;
    await importar(csv, SID_ADMIN, true);
    const segunda = await (await importar(csv, SID_ADMIN, true)).json();
    expect(segunda).toMatchObject({ nuevas: 0, yaExistian: 1, rechazadas: 0 });
    expect(await cuantas()).toBe(1);
  });

  it("y tampoco si viene escrito con otros acentos o mayúsculas", async () => {
    // Es el caso real: la misma institución tecleada por dos personas distintas.
    await importar(`nombre_legal,tipo\n${MARCA} Concepción,universidad\n`, SID_ADMIN, true);
    const otra = await (
      await importar(`nombre_legal,tipo\n${MARCA} CONCEPCION,universidad\n`, SID_ADMIN, true)
    ).json();
    expect(otra).toMatchObject({ nuevas: 0, yaExistian: 1 });
    expect(await cuantas()).toBe(1);
  });

  // ─────────────────────────────────────────── O entra todo, o no entra nada

  it("una sola fila mala impide escribir TODAS las demás, y dice cuál", async () => {
    const csv =
      `nombre_legal,tipo,cut\n` +
      `${MARCA} Buena A,universidad,16101\n` +
      `${MARCA} Mala,fundacion,16101\n` +
      `${MARCA} Buena B,empresa,13101\n`;
    const informe = await (await importar(csv, SID_ADMIN, true)).json();
    expect(informe.aplicado).toBe(false);
    expect(informe.rechazadas).toBe(1);
    expect(informe.nuevas).toBe(2);
    const mala = informe.veredictos.find((v: { estado: string }) => v.estado === "rechazada");
    expect(mala.fila.numero).toBe(2);
    expect(mala.motivo).toMatch(/fundacion/);
    // Nada escrito: ni siquiera las dos buenas.
    expect(await cuantas()).toBe(0);
  });

  it("un código de comuna inexistente se rechaza con su motivo, no con un 500", async () => {
    const csv = `nombre_legal,tipo,cut\n${MARCA} Uno,universidad,99999\n`;
    const res = await importar(csv, SID_ADMIN, true);
    expect(res.status).toBe(200);
    const informe = await res.json();
    expect(informe.rechazadas).toBe(1);
    expect(informe.veredictos[0].motivo).toMatch(/99999/);
    expect(informe.veredictos[0].motivo).toMatch(/territorio\/comunas/);
  });

  it("la misma institución dos veces DENTRO del archivo se rechaza nombrando la fila", async () => {
    const csv =
      `nombre_legal,tipo\n${MARCA} Repe,universidad\n${MARCA} Otra,empresa\n${MARCA} REPE,universidad\n`;
    const informe = await (await importar(csv, SID_ADMIN, true)).json();
    expect(informe.rechazadas).toBe(1);
    const mala = informe.veredictos.find((v: { estado: string }) => v.estado === "rechazada");
    expect(mala.fila.numero).toBe(3);
    expect(mala.motivo).toMatch(/fila 1 de este mismo archivo/);
    expect(await cuantas()).toBe(0);
  });

  // ─────────────────────────────── Lo que esto desbloquea: el mapa con datos

  it("la organización cargada con su CUT queda ubicada, y el catálogo le da su región", async () => {
    /*
     * ESTA es la prueba que dice por qué la ingesta importa más de lo que parece.
     * El modelo territorial existe desde la migración 0057 y `network.service.ts`
     * resuelve la región con `COALESCE(r.nombre_corto, o.region)` sobre los JOIN al
     * catálogo… y hasta hoy no había NI UNA organización con comuna. Todo caía en
     * «sin ubicar» y el mapa nunca se vio funcionando con territorio real.
     */
    const csv = `nombre_legal,tipo,cut\n${MARCA} Chillan,universidad,16101\n`;
    await importar(csv, SID_ADMIN, true);
    const r = await migrador.query<{ comuna: string; region: string }>(
      `SELECT c.nombre AS comuna, reg.nombre_corto AS region
         FROM organization o
         JOIN comuna c ON c.cut = o.comuna_cut
         JOIN region reg ON reg.codigo = c.region_codigo
        WHERE o.legal_name = $1`,
      [`${MARCA} Chillan`],
    );
    expect(r.rowCount).toBe(1);
    expect(r.rows[0]!.comuna).toBe("Chillán");
    expect(r.rows[0]!.region).toBe("Ñuble");
  });

  it("deja un apunte POR organización, no uno que diga «se importaron N»", async () => {
    const csv = `nombre_legal,tipo\n${MARCA} Uno,universidad\n${MARCA} Dos,empresa\n`;
    await importar(csv, SID_ADMIN, true);
    /*
     * Con el tenant puesto por cada una. Contar sin él daría CERO y la prueba
     * pasaría a medir la RLS en vez de la bitácora —un verde que no mide nada—.
     */
    let apuntes = 0;
    await conContextoDeCadaUna(async (c, orgId) => {
      const r = await c.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM audit_event
          WHERE event_type = 'OrganizationCreated' AND organization_id = $1`,
        [orgId],
      );
      apuntes += Number(r.rows[0]!.n);
    });
    // Uno por cada una: «¿quién creó ésta y cuándo?» tiene que poder responderse.
    expect(apuntes).toBe(2);
  });

  // ─────────────────────────────────────────── El archivo, tal como llega

  it("acepta el punto y coma de Excel y lo dice en el informe", async () => {
    const csv = `nombre_legal;tipo;cut\n${MARCA} Uno;universidad;16101\n`;
    const informe = await (await importar(csv, SID_ADMIN)).json();
    expect(informe.separador).toBe(";");
    expect(informe.nuevas).toBe(1);
  });

  it("sin la columna del nombre no lee ni una fila, y explica qué leyó", async () => {
    const informe = await (await importar("razon_social,tipo\nX,empresa\n", SID_ADMIN, true)).json();
    expect(informe.leidas).toBe(0);
    expect(informe.problemas[0]).toMatch(/Falta la columna del nombre legal/);
    expect(await cuantas()).toBe(0);
  });

  it("sin el campo `csv` responde 400 diciendo qué mandar", async () => {
    const res = await fetch(`${baseUrl}/api/v1/admin/organizations/import`, {
      method: "POST",
      headers: { cookie: `vt_sid=${SID_ADMIN}`, "content-type": "application/json" },
      body: JSON.stringify({ archivo: "nombre_legal,tipo\nX,empresa\n" }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toMatch(/nombre_legal/);
  });

  it("cuenta las que se quedarían sin territorio: sin comuna no hay mapa", async () => {
    const csv = `nombre_legal,tipo,cut\n${MARCA} Con,universidad,16101\n${MARCA} Sin,empresa,\n`;
    const informe = await (await importar(csv, SID_ADMIN)).json();
    expect(informe.nuevas).toBe(2);
    expect(informe.sinTerritorio).toBe(1);
  });

  // ─────────────────────────────── El tope, medido de verdad y no supuesto

  it("una carga del tamaño del tope LLEGA: el límite del cuerpo no lo corta antes", async () => {
    /*
     * MEDIDO Y NO SUPUESTO. El tope de filas y el límite de tamaño del cuerpo HTTP
     * son dos cosas distintas, y si la segunda es menor, el tope declarado es
     * mentira: quien suba un archivo del tamaño permitido recibiría un 413 que no
     * habla de filas y parecería que el producto está roto.
     *
     * Esta prueba manda exactamente el tope. Si algún día alguien lo sube sin subir
     * también el límite del cuerpo, se pondrá roja aquí y no en producción.
     */
    const filas = Array.from(
      { length: FILAS_MAXIMAS },
      // El PEOR caso: el nombre legal más largo que admite el esquema (200).
      // Con nombres cómodos esto pasaría siempre y no mediría el tope de verdad.
      (_, i) => `${`${MARCA} ${i} `.padEnd(200, "x").slice(0, 200)},universidad,16101`,
    ).join("\n");
    const res = await importar(`nombre_legal,tipo,cut\n${filas}\n`, SID_ADMIN);
    expect(res.status, `el cuerpo de ${FILAS_MAXIMAS} filas no llegó entero`).toBe(200);
    const informe = await res.json();
    expect(informe.leidas).toBe(FILAS_MAXIMAS);
    expect(informe.nuevas).toBe(FILAS_MAXIMAS);
    expect(informe.aplicado).toBe(false);
  });

  /*
   * ─────────────────── LA COLUMNA QUE DECIDE SI ESTO SE PUEDE USAR DE VERDAD
   *
   * Ninguna institución de Chile tiene los 346 códigos territoriales a mano. Sus
   * planillas dicen «Chillán», y hasta hoy eso se rechazaba entero con «no tiene
   * forma de código territorial»: una carga masiva se convertía en buscar 346
   * códigos a mano, que es justo lo que la carga masiva venía a evitar.
   */
  it("una planilla con NOMBRES de comuna entra, y cada una en su código", async () => {
    const csv =
      `nombre_legal,tipo,comuna\n` +
      `${MARCA} Por Nombre,universidad,Chillán\n` +
      // Sin tilde y en minúsculas: quien rellena una planilla no cuida eso.
      `${MARCA} Sin Tilde,empresa,los angeles\n` +
      // La grafía de la calle, que el decreto NO usa.
      `${MARCA} Grafia Comun,estado,Marchigüe\n`;

    const res = await importar(csv, SID_ADMIN, true);
    expect(res.status).toBe(200);
    const informe = await res.json();
    expect(informe.rechazadas, JSON.stringify(informe.detalle ?? informe)).toBe(0);
    expect(informe.aplicado).toBe(true);

    const r = await migrador.query<{ legal_name: string; comuna_cut: string }>(
      `SELECT legal_name, comuna_cut FROM organization WHERE legal_name LIKE $1 ORDER BY legal_name`,
      [`${MARCA} %`],
    );
    const porNombre = new Map(r.rows.map((f) => [f.legal_name, f.comuna_cut]));
    expect(porNombre.get(`${MARCA} Por Nombre`)).toBe("16101");
    expect(porNombre.get(`${MARCA} Sin Tilde`)).toBe("08301");
    expect(porNombre.get(`${MARCA} Grafia Comun`)).toBe("06204");
  });

  it("un nombre de comuna que no existe se rechaza, y NO se parece a nada", async () => {
    const csv = `nombre_legal,tipo,comuna\n${MARCA} Inventada,universidad,Chillan Nuevo\n`;
    const res = await importar(csv, SID_ADMIN, true);
    const informe = await res.json();
    expect(informe.rechazadas).toBe(1);
    expect(informe.aplicado).toBe(false);
    expect(JSON.stringify(informe)).toMatch(/No reconozco la comuna/);
  });
});
