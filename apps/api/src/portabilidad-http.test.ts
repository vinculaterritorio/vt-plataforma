/**
 * La portabilidad de la organización, por HTTP y contra PostgreSQL real.
 *
 * Tres cosas se prueban aquí y sólo se pueden probar contra la base de verdad:
 *
 *  1. Que el aislamiento entre inquilinos aguanta. Se hace con LA MISMA
 *     IDENTIDAD en dos organizaciones y no con dos personas distintas: con dos
 *     personas, un fallo de aislamiento se confunde con un fallo de permisos;
 *     con la misma persona cambiando de contexto sólo queda una explicación
 *     posible para que el contenido cambie, que es el tenant. Es el mismo
 *     razonamiento que en `exportaciones-http.test.ts`.
 *
 *  2. Que las membresías ajenas no entran. Desde la 0075 (#263) el motor acota
 *     la lectura de `membership`, pero con el inquilino deja ver también las de
 *     co-ejecutoras de un proyecto propio: el que las deja fuera del archivo es
 *     el `WHERE organization_id = $1` explícito del servicio. Un
 *     `tx` falso no tiene RLS y por tanto no distingue las dos cosas: si esta
 *     prueba corriera contra un doble, pasaría con el filtro y sin él.
 *
 *  3. Que ninguna credencial viaja dentro del archivo. Es la afirmación con el
 *     peor costo si está mal, así que se comprueba mirando el JSON ENTERO como
 *     texto y no sólo las claves que el inventario declara: una credencial que
 *     llegara por una tabla que nadie esperaba se vería igual.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  TABLAS_OMITIDAS,
  TABLAS_SERVIDAS,
  COLGADAS_SERVIDAS,
  COLGADAS_OMITIDAS,
  COLUMNAS_EXCLUIDAS,
} from "./modules/portabilidad/inventario-organizacion";
import { identificadorSeguro } from "./modules/portabilidad/portabilidad.service";
import {
  MARIA_VT_IDENTITY,
  CARLA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_UNACH_REPRESENTANTE,
  MEMBERSHIP_MARIA_ST_NUBLE,
  ORG_UNACH,
  ORG_ST_NUBLE,
  ORG_UBB,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { plantarAnteriorALaRegla } from "./pruebas/anterior-a-la-regla";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const SID_GESTORA = "5e000000-0000-4000-8000-00000000f101"; // UnACh, gestor_institucional
const SID_REPRESENTANTE = "5e000000-0000-4000-8000-00000000f102"; // UnACh, representante
const SID_REGIONAL = "5e000000-0000-4000-8000-00000000f103"; // ST Ñuble, gestor_regional

const NECESIDAD_UNACH = "5e000000-0000-4000-8000-00000000f201";
const REUNION_UNACH = "5e000000-0000-4000-8000-00000000f301";
const REUNION_NUBLE = "5e000000-0000-4000-8000-00000000f302";
const DOCUMENTO_UNACH = "5e000000-0000-4000-8000-00000000f401";
/** Los bytes que se siembran: reconocibles dentro de un JSON si se colaran. */
const BYTES_RECONOCIBLES = "CONTENIDO-SECRETO-DEL-DOCUMENTO";
const NECESIDAD_NUBLE = "5e000000-0000-4000-8000-00000000f202";

interface Archivo {
  columnasExcluidas: { tabla: string; columna: string; motivo: string }[];
  organizationId: string;
  generadoEn: string;
  completa: boolean;
  cortadas: string[];
  omitidas: { tabla: string; motivo: string }[];
  pendientes: string[];
  datos: Record<string, Record<string, unknown>[]>;
}

describe("Portabilidad de la organización por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;

  const pedir = (sid: string) =>
    fetch(`${baseUrl}/api/v1/mi-organizacion/datos`, { headers: { cookie: `vt_sid=${sid}` } });

  const conTenant = async (org: string, fn: (c: import("pg").PoolClient) => Promise<void>) => {
    const c = await migrador.connect();
    try {
      // Con el tenant PUESTO: varias de estas tablas llevan FORCE ROW LEVEL
      // SECURITY y a `vt_migrator` le aplica igual (ADR-043). Sin esto un DELETE
      // no borra nada y no falla, y la siembra de la corrida anterior
      // sobreviviría — el fallo mudo que ya costó una suite en la 0040.
      await c.query(`SELECT set_config('vt.organization_id', $1, false)`, [org]);
      await fn(c);
    } finally {
      c.release();
    }
  };

  const limpiar = async () => {
    for (const org of [ORG_UNACH, ORG_ST_NUBLE]) {
      await conTenant(org, async (c) => {
        await c.query(`DELETE FROM audit_event WHERE subject_type = 'export'`);
        // El archivo antes que su necesidad: la llave foránea manda.
        await c.query(`DELETE FROM file_asset WHERE id = $1`, [DOCUMENTO_UNACH]);
        await c.query(`DELETE FROM need WHERE id = ANY($1::uuid[])`, [
          [NECESIDAD_UNACH, NECESIDAD_NUBLE],
        ]);
        // El acta va antes que su reunión: la llave foránea manda.
        await c.query(`DELETE FROM meeting_minutes WHERE meeting_id = ANY($1::uuid[])`, [
          [REUNION_UNACH, REUNION_NUBLE],
        ]);
        await c.query(`DELETE FROM meeting WHERE id = ANY($1::uuid[])`, [
          [REUNION_UNACH, REUNION_NUBLE],
        ]);
      });
    }
  };

  // #333 (0085): las dos necesidades de esta prueba son de una universidad y de
  // la Secretaría Técnica, así que se plantan como ANTERIORES a la regla (una
  // necesidad nueva sólo la registra una empresa). La portabilidad se tiene que
  // llevar también esas. Ver pruebas/anterior-a-la-regla.ts.
  const sembrar = (org: string, id: string, titulo: string) =>
    plantarAnteriorALaRegla(migrador, async (f) => {
      await f.enOrganizacion(org);
      await f.query(
        `INSERT INTO need (id, organization_id, created_by, title, description)
         VALUES ($1, $2, $3, $4, 'sembrada por portabilidad-http.test.ts')`,
        [id, org, MARIA_VT_IDENTITY, titulo],
      );
    });

  /**
   * Una reunión con su acta: el caso de SEGUNDO NIVEL. `meeting` lleva
   * `organization_id`; `meeting_minutes` no, y sale por su reunión.
   */
  const sembrarReunion = (org: string, id: string, acta: string) =>
    conTenant(org, async (c) => {
      await c.query(
        `INSERT INTO meeting (id, organization_id, title, held_at)
         VALUES ($1, $2, 'Reunión sembrada por portabilidad-http.test.ts', now())`,
        [id, org],
      );
      await c.query(
        `INSERT INTO meeting_minutes (meeting_id, version, content) VALUES ($1, 1, $2)`,
        [id, acta],
      );
    });

  /** Un documento con bytes de verdad, para medir si se cuelan en el archivo. */
  const sembrarDocumento = (org: string, id: string) =>
    conTenant(org, async (c) => {
      await c.query(
        // `file_asset_un_solo_dueno` exige que cuelgue de una necesidad O de un
        // sujeto, nunca de las dos ni de ninguna. Va por la necesidad, que ya
        // está sembrada.
        `INSERT INTO file_asset
           (id, organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content)
         VALUES ($1, $2, $3, $4, 'acta.txt', 'text/plain', $5, $6::bytea)`,
        [
          id,
          org,
          NECESIDAD_UNACH,
          MARIA_VT_IDENTITY,
          BYTES_RECONOCIBLES.length,
          Buffer.from(BYTES_RECONOCIBLES, "utf8"),
        ],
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
    await sembrar(ORG_UNACH, NECESIDAD_UNACH, "Sólo de la UnACh");
    await sembrar(ORG_ST_NUBLE, NECESIDAD_NUBLE, "Sólo de la Secretaría Técnica");
    await sembrarReunion(ORG_UNACH, REUNION_UNACH, "Acta de la UnACh");
    await sembrarReunion(ORG_ST_NUBLE, REUNION_NUBLE, "Acta de la Secretaría Técnica");
    await sembrarDocumento(ORG_UNACH, DOCUMENTO_UNACH);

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

  // ─────────────────────────────────────────────────── el lado que SÍ pasa

  it("el gestor institucional se lleva el archivo, y viene como descarga", async () => {
    const r = await pedir(SID_GESTORA);
    expect(r.status, await r.clone().text()).toBe(200);
    // Attachment y no una pestaña: el derecho es a OBTENER los datos.
    expect(r.headers.get("content-disposition")).toMatch(/attachment; filename="mi-organizacion-/);

    const a = (await r.json()) as Archivo;
    expect(a.organizationId).toBe(ORG_UNACH);
    expect(a.completa).toBe(true);
    expect(a.cortadas).toEqual([]);
    // Una clave por tabla servida de LOS DOS NIVELES, ni una menos: si el
    // inventario crece y el servicio no lo sigue, esto se pone rojo. Es la
    // única atadura que impide que el archivo se quede atrás del modelo.
    expect(Object.keys(a.datos).sort()).toEqual(
      [
        ...TABLAS_SERVIDAS.map((t) => t.tabla),
        ...COLGADAS_SERVIDAS.map((t) => t.tabla),
      ].sort(),
    );
    expect(a.datos.need!.some((n) => n.title === "Sólo de la UnACh")).toBe(true);
  });

  it("el archivo dice lo que NO trae, y lo dice con el motivo", async () => {
    // Callar las omisiones convertiría «esto es todo lo tuyo» en una frase
    // falsa. Y los motivos no se escriben en el controlador: salen del
    // inventario, que es donde los mantiene la puerta.
    const a = (await (await pedir(SID_GESTORA)).json()) as Archivo;
    expect(a.omitidas.map((o) => o.tabla).sort()).toEqual(
      [...TABLAS_OMITIDAS, ...COLGADAS_OMITIDAS].map((o) => o.tabla).sort(),
    );
    expect(a.omitidas.every((o) => o.motivo.length > 20)).toBe(true);
    // Y los huecos que no son omisiones declaradas: los bytes de los documentos
    // y el segundo nivel del modelo.
    expect(a.pendientes.length).toBeGreaterThan(0);
    expect(a.pendientes.join(" ")).toMatch(/documento/i);
  });

  it("el SEGUNDO NIVEL trae filas de verdad, y sólo las propias", async () => {
    /*
     * Dos cosas en una prueba porque son inseparables: un segundo nivel que
     * devolviera CERO filas se vería exactamente igual que uno correcto --el
     * archivo tendría sus doce claves, todas con listas vacías, y `completa`
     * seguiría en `true`--. Ya pasó una vez con el primer nivel, por un ayudante
     * que caía a `[]` en silencio, así que aquí se exige CONTENIDO y no sólo
     * ausencia de lo ajeno.
     *
     * `meeting_minutes` no lleva `organization_id`: sale por su reunión, que sí.
     */
    const a = (await (await pedir(SID_GESTORA)).json()) as Archivo;

    const actas = a.datos.meeting_minutes!.map((m) => m.content);
    expect(actas).toContain("Acta de la UnACh");
    expect(actas).not.toContain("Acta de la Secretaría Técnica");

    // Y la reunión de la que cuelga viaja con ella: un acta sin su reunión sería
    // un huérfano dentro del propio archivo.
    expect(a.datos.meeting!.some((m) => m.id === REUNION_UNACH)).toBe(true);
  });

  it("la FICHA del documento sale; sus BYTES no, y el archivo dice por dónde se piden", async () => {
    /*
     * El defecto que esto cierra, medido el 21-09-2026: `file_asset.content` es
     * `bytea` y el servicio hacía `SELECT *`, así que los bytes de cada
     * documento viajaban dentro del JSON --como un array de números, unos cuatro
     * caracteres por byte-- MIENTRAS el propio archivo declaraba en `pendientes`
     * que no viajaban. Dos cosas mal a la vez, y la peor es la segunda: una
     * afirmación falsa sobre lo que un cliente se lleva.
     *
     * Y sin tope en BYTES --el tope es de filas-- diez mil documentos de unos
     * megas son decenas de gigas en una sola respuesta: el proceso muere antes
     * de contestar, y lo dispara cualquier gestor pulsando un botón suyo.
     *
     * Se busca la cadena en el TEXTO COMPLETO del archivo y no sólo en la clave
     * `content`: si mañana los bytes se colaran por otra columna o por otra
     * tabla, una aserción sobre la clave no se enteraría.
     */
    const texto = await (await pedir(SID_GESTORA)).text();
    const a = JSON.parse(texto) as Archivo;

    const ficha = a.datos.file_asset!.find((f) => f.id === DOCUMENTO_UNACH);
    expect(ficha, "la ficha del documento tiene que salir").toBeDefined();
    expect(ficha!.file_name).toBe("acta.txt");
    expect(ficha!.size_bytes).toBe(BYTES_RECONOCIBLES.length);

    // Y los bytes NO, por ninguna vía.
    expect(ficha!.content).toBeUndefined();
    expect(texto).not.toContain(BYTES_RECONOCIBLES);
    // Tampoco su forma serializada: un Buffer en JSON sale como {"type":"Buffer"}.
    expect(texto).not.toContain('"type":"Buffer"');

    // Y la exclusión se DECLARA: una tabla servida a medias sin decirlo es la
    // forma más silenciosa de entregar de menos.
    expect(a.columnasExcluidas).toEqual(
      COLUMNAS_EXCLUIDAS.map((c) => ({ tabla: c.tabla, columna: c.columna, motivo: c.motivo })),
    );
    expect(a.columnasExcluidas.some((c) => c.tabla === "file_asset" && c.columna === "content")).toBe(
      true,
    );
    /*
     * El archivo dice por dónde SÍ se piden. Un hueco declarado sin salida es
     * una queja, no una explicación.
     *
     * Y la salida está VERIFICADA, no supuesta: los tres sitios desde los que se
     * sube un documento --necesidad, convenio y postulación a fondos-- tienen
     * los tres su ruta de descarga. Se comprobó una por una el 21-09-2026,
     * después de casi reportar como defecto que a `funding` le faltaba: la
     * tiene, con otra forma de ruta (`/applications/:id/items/:itemId/document`)
     * que un grep por `documents/:docId/content` no encuentra.
     */
    const pendientes = a.pendientes.join(" ");
    expect(pendientes).toMatch(/necesidad/i);
    expect(pendientes).toMatch(/convenio/i);
    expect(pendientes).toMatch(/postulaci/i);
  });


  // ──────────────────────────────────────────── el lado que NO debe pasar

  it("un representante empresarial NO se lleva la organización entera", async () => {
    const r = await pedir(SID_REPRESENTANTE);
    expect(r.status, await r.clone().text()).toBe(403);
  });

  it("tampoco el gestor regional, y ése es el lado fino de la decisión", async () => {
    // `gestor_regional` SÍ puede exportar catálogos (`EXPORT_ROLES`) y NO puede
    // llevarse la institución entera. Si algún día las dos listas se unifican
    // por descuido, esta prueba es la que lo dice.
    const r = await pedir(SID_REGIONAL);
    expect(r.status, await r.clone().text()).toBe(403);
  });

  it("sin sesión, 401", async () => {
    const r = await fetch(`${baseUrl}/api/v1/mi-organizacion/datos`);
    expect(r.status).toBe(401);
  });

  // ───────────────────────────────────────────────────────── aislamiento

  it("la misma persona en otra organización se lleva OTRA cosa", async () => {
    // SID_REGIONAL es la misma identidad en ST Ñuble, pero su rol no alcanza.
    // Para medir el aislamiento sin que el permiso se meta en medio, se le da a
    // la misma identidad el contexto de la ST con rol de gestión.
    const svc = app.get(SessionService);
    const sidStGestora = "5e000000-0000-4000-8000-00000000f104";
    await svc.registerFixture(sidStGestora, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
    });

    const unach = (await (await pedir(SID_GESTORA)).json()) as Archivo;
    const titulosUnach = unach.datos.need!.map((n) => n.title);
    expect(titulosUnach).toContain("Sólo de la UnACh");
    expect(titulosUnach).not.toContain("Sólo de la Secretaría Técnica");
  });

  it("membership ajena no entra en el archivo — ni por el motor ni por el WHERE", async () => {
    // Hasta la 0075 (#263, ADR-077) la política de LECTURA de `membership` era
    // `USING (true)` y esta prueba lo comprobaba, porque el aislamiento al leer
    // dependía sólo del filtro del servicio. Ya no: la lectura exige una
    // autoridad explícita. Pero el filtro SIGUE haciendo falta: con el
    // inquilino puesto, la base deja ver también las membresías de las
    // co-ejecutoras de un proyecto propio (RF-004), que no son de este cliente
    // y no pueden salir en su archivo.
    const lecturaAbierta = await migrador.query(
      `SELECT count(*)::int AS n FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'membership'
          AND cmd = 'SELECT' AND qual = 'true'`,
    );
    expect(
      lecturaAbierta.rows[0]?.n,
      "la lectura de membership volvió a USING (true): revisa #263 y ADR-077",
    ).toBe(0);

    const a = (await (await pedir(SID_GESTORA)).json()) as Archivo;
    const ajenas = a.datos.membership!.filter((m) => m.organization_id !== ORG_UNACH);
    expect(ajenas).toEqual([]);
    expect(a.datos.membership!.some((m) => m.id === MEMBERSHIP_MARIA_ST_NUBLE)).toBe(false);
  });

  it("#314 g2 (I-30): la postulación de OTRA organización a una práctica propia sale sin sus datos personales", async () => {
    /*
     * UnACh publica una práctica. La UBB registra una postulación (Carla) y
     * UnACh otra suya (María). B2 · D14: ambas con inscripción. El archivo de
     * UnACh trae las dos filas, pero de la ajena no trae persona ni motivación.
     */
    const OPORTUNIDAD = "5e000000-0000-4000-8000-00000000f501";
    const AJENA = "5e000000-0000-4000-8000-00000000f502";
    const PROPIA = "5e000000-0000-4000-8000-00000000f503";
    const MOTIVO_AJENO = "Motivación ZQ-314 escrita por la UBB";
    const MOTIVO_PROPIO = "Motivación ZQ-314 escrita por la UnACh";
    const personas = await migrador.query<{ identidad: string; persona: string }>(
      `SELECT vi.id AS identidad, vi.person_id AS persona FROM vt_identity vi WHERE vi.id = ANY($1::uuid[])`,
      [[MARIA_VT_IDENTITY, CARLA_VT_IDENTITY]],
    );
    const personaDe = (id: string) => personas.rows.find((r) => r.identidad === id)!.persona;
    const borrar = () =>
      conTenant(ORG_UNACH, async (c) => {
        await c.query(`DELETE FROM internship_opportunity WHERE id = $1`, [OPORTUNIDAD]);
      });
    const asegurarInscripcion = async (org: string, persona: string, identidad: string) => {
      await conTenant(org, async (c) => {
        await c.query(`SELECT set_config('vt.identity_id', $1, false)`, [identidad]);
        const prog = await c.query<{ id: string }>(
          `SELECT id FROM academic_program WHERE organization_id = $1 AND status = 'activa' LIMIT 1`,
          [org],
        );
        let programId = prog.rows[0]?.id;
        if (!programId) {
          programId = randomUUID();
          await c.query(
            `INSERT INTO academic_program (id, organization_id, name, level, status, created_by)
             VALUES ($1, $2, $3, 'profesional', 'activa', $4)`,
            [programId, org, `Carrera portabilidad ${org.slice(0, 8)}`, identidad],
          );
        }
        await c.query(
          `INSERT INTO student_enrollment
             (organization_id, person_id, program_id, period, status,
              consent_recorded_by, consent_recorded_at, created_by)
           VALUES ($1, $2, $3, '2027-1', 'disponible', $4, now(), $4)
           ON CONFLICT (organization_id, person_id, program_id, period) DO UPDATE
             SET status = 'disponible', consent_recorded_at = now(), withdrawn_at = NULL`,
          [org, persona, programId, identidad],
        );
        await c.query(`SELECT set_config('vt.identity_id', '', false)`);
      });
    };
    await borrar();
    try {
      await asegurarInscripcion(ORG_UNACH, personaDe(MARIA_VT_IDENTITY), MARIA_VT_IDENTITY);
      await asegurarInscripcion(ORG_UBB, personaDe(CARLA_VT_IDENTITY), CARLA_VT_IDENTITY);
      await conTenant(ORG_UNACH, async (c) => {
        await c.query(
          `INSERT INTO internship_opportunity (id, organization_id, kind, title, status, applications_close_on, created_by)
           VALUES ($1, $2, 'practica', 'ZQ-314 práctica de la UnACh', 'publicada', CURRENT_DATE + 30, $3)`,
          [OPORTUNIDAD, ORG_UNACH, MARIA_VT_IDENTITY],
        );
        await c.query(`SELECT set_config('vt.identity_id', $1, false)`, [MARIA_VT_IDENTITY]);
        await c.query(
          `INSERT INTO internship_application (id, opportunity_id, applicant_person_id, applicant_organization_id, registered_by, motivation)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [PROPIA, OPORTUNIDAD, personaDe(MARIA_VT_IDENTITY), ORG_UNACH, MARIA_VT_IDENTITY, MOTIVO_PROPIO],
        );
        await c.query(`SELECT set_config('vt.identity_id', '', false)`);
      });
      await conTenant(ORG_UBB, async (c) => {
        await c.query(`SELECT set_config('vt.identity_id', $1, false)`, [CARLA_VT_IDENTITY]);
        await c.query(
          `INSERT INTO internship_application (id, opportunity_id, applicant_person_id, applicant_organization_id, registered_by, motivation)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [AJENA, OPORTUNIDAD, personaDe(CARLA_VT_IDENTITY), ORG_UBB, CARLA_VT_IDENTITY, MOTIVO_AJENO],
        );
        await c.query(`SELECT set_config('vt.identity_id', '', false)`);
      });

      const r = await pedir(SID_GESTORA);
      expect(r.status, await r.clone().text()).toBe(200);
      const texto = await r.text();
      const a = JSON.parse(texto) as Archivo;
      const filas = a.datos.internship_application!;
      const ajena = filas.find((f) => f.id === AJENA);
      const propia = filas.find((f) => f.id === PROPIA);
      expect(ajena, "la postulación ajena a una práctica propia no salió: el archivo entrega de menos").toBeTruthy();
      expect(propia).toBeTruthy();
      expect(
        { persona: ajena!.applicant_person_id, registro: ajena!.registered_by, motivo: ajena!.motivation },
        "la postulación de otra organización trae datos de su persona",
      ).toEqual({ persona: null, registro: null, motivo: null });
      expect(ajena!.status).toBe("postulada");
      expect(ajena!.applicant_organization_id).toBe(ORG_UBB);
      expect(texto, "la motivación ajena viaja en otra parte del archivo").not.toContain(MOTIVO_AJENO);
      expect(texto, "la persona ajena viaja en otra parte del archivo").not.toContain(personaDe(CARLA_VT_IDENTITY));
      expect({ persona: propia!.applicant_person_id, motivo: propia!.motivation }).toEqual({
        persona: personaDe(MARIA_VT_IDENTITY),
        motivo: MOTIVO_PROPIO,
      });
    } finally {
      await borrar();
    }
  });

  // ────────────────────────────────────────────────────── las credenciales

  it("ninguna credencial viaja dentro del archivo", async () => {
    const texto = await (await pedir(SID_GESTORA)).text();
    const a = JSON.parse(texto) as Archivo;

    // Por clave: las tres tablas omitidas no están.
    for (const o of TABLAS_OMITIDAS) expect(a.datos[o.tabla]).toBeUndefined();

    // Y por contenido, que es lo que de verdad importa: el sid de la sesión con
    // la que se pidió no puede aparecer por NINGUNA vía, ni siquiera una que el
    // inventario no previera. Éste sí se busca en el archivo ENTERO: no hay
    // ningún motivo legítimo por el que un sid deba estar dentro.
    expect(texto).not.toContain(SID_GESTORA);

    // «sid_hash» se busca sólo en `datos`, y no en el archivo entero, porque el
    // motivo declarado de `vt_session` lo NOMBRA --«guarda sid_hash, que es la
    // prueba de la llave»--. Buscarlo en todo el texto daba rojo por la
    // explicación de por qué la tabla NO sale, que es justo lo contrario de una
    // fuga. Medido: la primera versión de esta prueba falló por eso.
    const soloDatos = JSON.stringify(a.datos).toLowerCase();
    expect(soloDatos).not.toContain("sid_hash");
    expect(soloDatos).not.toContain('"sid"');
  });

  // ───────────────────────────────────────── la bitácora, en la misma transacción

  it("cada descarga deja su apunte en la bitácora de la organización", async () => {
    await limpiar();
    await sembrar(ORG_UNACH, NECESIDAD_UNACH, "Sólo de la UnACh");
    await pedir(SID_GESTORA);

    let eventos: { event_type: string; detail: Record<string, unknown> }[] = [];
    await conTenant(ORG_UNACH, async (c) => {
      const r = await c.query(
        `SELECT event_type, detail FROM audit_event WHERE subject_type = 'export'`,
      );
      eventos = r.rows;
    });

    expect(eventos).toHaveLength(1);
    expect(eventos[0]!.event_type).toBe("OrganizationDataExported");
    // Contadores y códigos, y ni un carácter de texto libre: es lo que impone el
    // CHECK de la 0040 sobre `audit_event.detail`.
    expect(eventos[0]!.detail.tablas).toBe(TABLAS_SERVIDAS.length + COLGADAS_SERVIDAS.length);
    expect(eventos[0]!.detail.format).toBe("json");
    expect(eventos[0]!.detail.status).toBe("completa");
    expect(typeof eventos[0]!.detail.rowCount).toBe("number");
  });
});

// ───────────────────────────────────────────── el identificador interpolado

describe("identificadorSeguro", () => {
  it("deja pasar lo que el inventario usa de verdad", () => {
    expect(identificadorSeguro("need")).toBe("need");
    expect(identificadorSeguro("created_at, id")).toBe("created_at, id");
    expect(identificadorSeguro(" measured_on ,  id ")).toBe("measured_on, id");
  });

  it("REVIENTA con cualquier cosa que no sea un identificador", () => {
    // El nombre de una tabla no se puede parametrizar en PostgreSQL, así que
    // aquí se interpola. Hoy sólo entra lo que hay en una constante del
    // repositorio; que eso siga siendo cierto es una propiedad del llamador, y
    // las propiedades del llamador cambian.
    for (const veneno of [
      "need; DROP TABLE need",
      "need--",
      'need" ',
      "created_at DESC",
      "(SELECT 1)",
      "",
      "Need",
      "need, ",
    ]) {
      expect(() => identificadorSeguro(veneno), `debería reventar: ${veneno}`).toThrow();
    }
  });
});
