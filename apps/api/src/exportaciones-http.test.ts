/**
 * La exportación masiva, por HTTP y contra PostgreSQL real.
 *
 *   VT-SEC-EXP-001 (P0)     controlar y auditar exportaciones masivas
 *   VT-INT-EXP-001 (P0)     distinguir permiso de ver de permiso de exportar
 *   VT-TST-SEC-TEN-003 (P0) probar aislamiento cross-tenant en exportaciones
 *
 * El aislamiento se prueba con LA MISMA IDENTIDAD en dos organizaciones, y no
 * con dos personas distintas. Con dos personas, un fallo de aislamiento se
 * confunde con un fallo de permisos; con la misma persona cambiando de contexto
 * sólo queda una explicación posible para que el contenido cambie, que es el
 * tenant. María tiene membresía activa en UnACh y en la Secretaría Técnica
 * Ñuble, así que sirve exactamente para esto.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_UNACH_REPRESENTANTE,
  MEMBERSHIP_MARIA_ST_NUBLE,
  ORG_UNACH,
  ORG_ST_NUBLE,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { plantarAnteriorALaRegla } from "./pruebas/anterior-a-la-regla";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const SID_GESTORA = "5e000000-0000-4000-8000-00000000e101"; // UnACh, gestor_institucional
const SID_REPRESENTANTE = "5e000000-0000-4000-8000-00000000e102"; // UnACh, representante
const SID_REGIONAL = "5e000000-0000-4000-8000-00000000e103"; // ST Ñuble, gestor_regional

const NECESIDAD_UNACH = "5e000000-0000-4000-8000-00000000e201";
const NECESIDAD_NUBLE = "5e000000-0000-4000-8000-00000000e202";
const TITULO_CON_FORMULA = "=1+1";

describe("Exportación masiva por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;

  const pedir = (ruta: string, sid: string) =>
    fetch(`${baseUrl}/api/v1${ruta}`, { headers: { cookie: `vt_sid=${sid}` } });

  const eventosDeExportacion = async (organizacion: string) => {
    // Con el tenant puesto: `audit_event` lleva FORCE ROW LEVEL SECURITY y a
    // vt_migrator le aplica igual (ADR-043). Sin esto la consulta devuelve cero
    // filas y la comprobación de la bitácora pasaría sin medir nada — que es
    // exactamente el fallo que se cometió el 06-09 en la suite de la 0040.
    const c = await migrador.connect();
    try {
      await c.query(`SELECT set_config('vt.organization_id', $1, false)`, [organizacion]);
      const r = await c.query(
        `SELECT event_type, detail FROM audit_event
          WHERE subject_type = 'export' ORDER BY id ASC`,
      );
      return r.rows as { event_type: string; detail: Record<string, unknown> }[];
    } finally {
      c.release();
    }
  };

  const limpiar = async () => {
    const c = await migrador.connect();
    try {
      for (const org of [ORG_UNACH, ORG_ST_NUBLE]) {
        await c.query(`SELECT set_config('vt.organization_id', $1, false)`, [org]);
        await c.query(`DELETE FROM audit_event WHERE subject_type = 'export'`);
        await c.query(`DELETE FROM need WHERE id = ANY($1::uuid[])`, [
          [NECESIDAD_UNACH, NECESIDAD_NUBLE],
        ]);
      }
    } finally {
      c.release();
    }
  };

  // #333 (0085): las dos necesidades de esta prueba son de una universidad y de
  // la Secretaría Técnica, así que se plantan como ANTERIORES a la regla (una
  // necesidad nueva sólo la registra una empresa). Es el caso real de quien hoy
  // exporta: en una empresa nadie tiene `need.export`, y lo que un gestor se
  // lleva de su universidad son las necesidades que ya tenía. Ver
  // pruebas/anterior-a-la-regla.ts.
  const sembrar = (org: string, id: string, titulo: string) =>
    plantarAnteriorALaRegla(migrador, async (f) => {
      await f.enOrganizacion(org);
      await f.query(
        `INSERT INTO need (id, organization_id, created_by, title, description)
         VALUES ($1, $2, $3, $4, 'sembrada por exportaciones-http.test.ts')`,
        [id, org, MARIA_VT_IDENTITY, titulo],
      );
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    await limpiar();
    await sembrar(ORG_UNACH, NECESIDAD_UNACH, TITULO_CON_FORMULA);
    await sembrar(ORG_ST_NUBLE, NECESIDAD_NUBLE, "Solo de la Secretaria Tecnica");

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_GESTORA, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_REPRESENTANTE, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH_REPRESENTANTE,
    });
    await svc.registerFixture(SID_REGIONAL, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
    });
  });

  afterAll(async () => {
    await limpiar();
    await migrador.end();
    await app.close();
    await closePool();
  });

  // ─────────────────────────────── VT-TST-SEC-TEN-003 (P0), los dos lados

  it("la exportación de un tenant NO trae ni una fila del otro", async () => {
    const res = await pedir("/exports/needs.csv", SID_GESTORA);
    expect(res.status).toBe(200);
    const csv = await res.text();

    expect(csv).toContain(NECESIDAD_UNACH);
    expect(csv).not.toContain(NECESIDAD_NUBLE);
    expect(csv).not.toContain("Solo de la Secretaria Tecnica");
  });

  it("y la misma persona, en el otro contexto, exporta lo del otro y sólo eso", async () => {
    const csv = await (await pedir("/exports/needs.csv", SID_REGIONAL)).text();

    expect(csv).toContain(NECESIDAD_NUBLE);
    expect(csv).not.toContain(NECESIDAD_UNACH);
  });

  // ─────────────────────────────── VT-INT-EXP-001 (P0), los dos lados

  it("quien puede VER pero no exportar recibe 403, no un archivo", async () => {
    // Misma identidad, misma organización, mismos datos a la vista: lo único
    // que cambia es el rol de la membresía activa.
    const puedeVer = await pedir("/needs", SID_REPRESENTANTE);
    expect(puedeVer.status).toBe(200);

    const res = await pedir("/exports/needs.csv", SID_REPRESENTANTE);
    expect(res.status).toBe(403);
    const cuerpo = (await res.json()) as { error: { code: string } };
    expect(cuerpo.error.code).toBe("VT_AUTH_FORBIDDEN");
  });

  /*
   * Y una que NO está aquí, dicho a propósito.
   *
   * El guard deja need.export y challenge.export FUERA de lo que puede hacer
   * quien actúa como una organización, y eso no se prueba en esta suite porque
   * HOY NO SE PUEDE: el act-as está cerrado desde el 05-09-2026 —VT-US-0017 pide
   * cinco condiciones para el acceso de soporte y dos no se pueden entregar—, y
   * la sesión que haría falta ni siquiera cabe en la tabla: el CHECK
   * vt_session_contexto_coherente prohíbe organización sin membresía. Medido al
   * escribir esta suite: el fixture falla al insertarse.
   *
   * Así que la exclusión está escrita y no está ejercida. Se deja dicho en vez
   * de fingir que se probó, que es el error que ya se cometió una vez en este
   * repositorio: sobre el act-as anterior se firmó «verificado» cuando la rama
   * del guard no se había ejecutado nunca.
   */

  // ─────────────────────────────── VT-SEC-EXP-001 (P0)

  it("cada descarga deja su fila en la bitácora, con el contador y sin texto", async () => {
    await limpiar();
    // La necesidad se borró con la limpieza: se vuelve a sembrar para que el
    // contador tenga algo que contar.
    await sembrar(ORG_UNACH, NECESIDAD_UNACH, TITULO_CON_FORMULA);

    expect(await eventosDeExportacion(ORG_UNACH)).toHaveLength(0);

    const res = await pedir("/exports/needs.csv", SID_GESTORA);
    expect(res.status).toBe(200);

    const eventos = await eventosDeExportacion(ORG_UNACH);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]!.event_type).toBe("NeedsExported");
    expect(eventos[0]!.detail.format).toBe("csv");
    expect(eventos[0]!.detail.rowCount as number).toBeGreaterThan(0);
    // El contrato de privacidad: ni el filtro ni el título llegan al detalle.
    expect(JSON.stringify(eventos[0]!.detail)).not.toContain(TITULO_CON_FORMULA);

    // Y una segunda descarga deja una segunda fila: el registro cuenta actos,
    // no personas. Es lo que permite ver «esta cuenta descargó el catálogo
    // catorce veces esta semana», que es para lo que sirve auditar exportaciones.
    await pedir("/exports/needs.csv", SID_GESTORA);
    expect(await eventosDeExportacion(ORG_UNACH)).toHaveLength(2);
  });

  it("y la bitácora de exportaciones SE PUEDE LEER por el producto", async () => {
    /*
     * Añadido el 07-09-2026. La bitácora se escribía desde el 06-09 y no la podía
     * leer nadie: `subject_type = 'export'` no estaba entre los tipos del lector
     * por sujeto, y el sujeto de una exportación es la organización entera, no
     * una fila. Un registro que no se puede consultar no cumple «auditar
     * exportaciones masivas»: cumple escribirlas.
     *
     * La única forma de leerlo era abrir un Pool contra PostgreSQL, que es lo que
     * hace esta misma suite unas líneas más arriba. Eso prueba que la fila está;
     * no prueba que el producto pueda verla.
     */
    await limpiar();
    await sembrar(ORG_UNACH, NECESIDAD_UNACH, TITULO_CON_FORMULA);
    expect((await pedir("/exports/needs.csv", SID_GESTORA)).status).toBe(200);

    const res = await pedir("/audit/exports", SID_GESTORA);
    expect(res.status, await res.clone().text()).toBe(200);

    const eventos = (await res.json()) as { eventType: string; detail: Record<string, unknown> }[];
    const mia = eventos.find((e) => e.eventType === "NeedsExported");
    expect(mia, "la descarga que acaba de ocurrir tiene que verse").toBeTruthy();
    expect(mia!.detail.format).toBe("csv");
  });

  it("un 403 no deja rastro de exportación, porque no hubo exportación", async () => {
    await limpiar();
    const res = await pedir("/exports/needs.csv", SID_REPRESENTANTE);
    expect(res.status).toBe(403);
    expect(await eventosDeExportacion(ORG_UNACH)).toHaveLength(0);
  });

  // ─────────────────────────────── el archivo servido

  it("el archivo va con cabeceras de descarga y neutraliza la fórmula", async () => {
    await limpiar();
    await sembrar(ORG_UNACH, NECESIDAD_UNACH, TITULO_CON_FORMULA);

    const res = await pedir("/exports/needs.csv", SID_GESTORA);
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(res.headers.get("content-disposition")).toContain("attachment");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");

    // Los BYTES, no el texto: res.text() decodifica UTF-8 y se COME el BOM, así
    // que comprobarlo sobre la cadena da falso con el BOM puesto. Medido al
    // escribir esta suite. Excel en Windows sí lo lee, y sin él «Ñuble» sale
    // «Ã‘uble» en el corpus territorial de este producto.
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toContain("'" + TITULO_CON_FORMULA);
  });

  it("los desafíos se exportan por su propia ruta y su propio permiso", async () => {
    expect((await pedir("/exports/challenges.csv", SID_GESTORA)).status).toBe(200);
    expect((await pedir("/exports/challenges.csv", SID_REPRESENTANTE)).status).toBe(403);
  });
});
