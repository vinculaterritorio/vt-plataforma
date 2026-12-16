/**
 * #323 — nueve respuestas a un recurso inexistente que no eran 404.
 *
 * `entradas-invalidas-http.test.ts` recorre las operaciones del contrato con un
 * id malformado y con uno inexistente, y hasta el 05-10-2026 toleraba nueve
 * respuestas en dos tablas de excepciones y un `it.fails`. Esas tablas ya no
 * existen; aquí está lo que el recorrido no puede medir:
 *
 *  1. **Los dos lados de cada 404.** Un listado que responde 404 a todo también
 *     pasaría el recorrido. Cada uno se pide desde quien SÍ puede leerlo —y
 *     trae su fila— y desde quien no.
 *
 *  2. **«No lo veo» y «no existe» son la misma respuesta** (S-009, B3 §33). El
 *     padre de OTRA organización responde lo mismo que un uuid que no existe:
 *     estado, código y mensaje. Distinguirlos le diría a quien pregunta que ahí
 *     hay algo de otra casa. La existencia del padre se mira bajo
 *     `withTenantContext`, de modo que es la RLS quien decide qué «existe».
 *
 *  3. **Lo que la política vigente deja leer, sigue leyéndose.** Una oportunidad
 *     publicada, una oferta vigente del ecosistema y un activo publicado se ven
 *     desde otra organización: su listado sigue en 200 (vacío, porque la RLS de
 *     las filas hijas las reserva). Y quien registró una postulación la sigue
 *     viendo aunque la oportunidad ya esté cerrada y no se le muestre.
 *
 * Datos: todo se siembra con ids propios y se borra en `afterAll`, que cuenta lo
 * que quedó. Las tablas llevan FORCE ROW LEVEL SECURITY: un DELETE sin el
 * inquilino correcto borra cero filas sin error.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  CARLA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { asegurarInscripcionEstudiante } from "./pruebas/asegurar-inscripcion-estudiante";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_MARIA = "32300000-0000-4000-8000-000000000001"; // UnACh; administra la plataforma mientras corre el archivo
const SID_RODRIGO = "32300000-0000-4000-8000-000000000002"; // Agrícola: la dueña de lo sembrado

/** Ids fijos de este archivo: se limpia por ellos. */
const I = (n: string) => `00000000-0000-4000-8000-0000003230${n}`;
const FUENTE = I("01");
const INSTRUMENTO = I("02");
const CONVOCATORIA = I("03");
const PREEVALUACION = I("04");
const OPORTUNIDAD_BORRADOR = I("05");
const OPORTUNIDAD_PUBLICADA = I("06");
const OPORTUNIDAD_CERRADA = I("07");
const POSTULACION_PROPIA = I("08"); // de Agrícola a su propia oportunidad en borrador
const POSTULACION_DE_UNACH = I("09"); // la registró UnACh; la oportunidad luego se cerró
const POSTULACION_ASIGNADA = I("0a");
const ASIGNACION = I("0b");
const OFERTA_BORRADOR = I("0c");
const OFERTA_VIGENTE = I("0d");
const ACTIVO_BORRADOR = I("0e");
const ACTIVO_PUBLICADO = I("0f");
const PERSONA = I("10");
const PERSONA_POSTULANTE = I("11");
const CODIGO = "ZQ-323-CONTEO";
const CODIGO_QUE_NO_EXISTE = "ZQ-323-NO-EXISTE";
const FUNDAMENTO = "Prueba #323: fundamento con largo suficiente.";

/** Lo que el 404 de un listado le dice a la persona que haga. */
const QUE_HACER = /Revisa el enlace o vuelve al listado/;

interface Envelope {
  error: { code: string; message: string; correlationId?: string };
}

describe("#323: un recurso inexistente es 404, y el ajeno es el mismo 404", () => {
  let app: INestApplication;
  let baseUrl: string;
  let agricola: MigradorConTenant;
  let crudo: Pool;
  let restaurarAdmins: (() => Promise<void>) | undefined;

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const error = async (res: Response) => ((await res.json()) as Envelope).error;

  /** Lo sembrado, en orden de borrado. `true` = tabla con inquilino (de Agrícola). */
  const limpiar = async () => {
    const ids = (lista: string[]) => [lista];
    await agricola.query(`DELETE FROM internship_checkpoint WHERE assignment_id = $1`, [ASIGNACION]);
    await agricola.query(`DELETE FROM internship_assignment WHERE id = $1`, [ASIGNACION]);
    await agricola.query(
      `DELETE FROM internship_opportunity WHERE id = ANY($1::uuid[])`,
      ids([OPORTUNIDAD_BORRADOR, OPORTUNIDAD_PUBLICADA, OPORTUNIDAD_CERRADA]),
    );
    await agricola.query(`DELETE FROM funding_prescreen_criterion WHERE prescreen_id = $1`, [PREEVALUACION]);
    await agricola.query(`DELETE FROM funding_prescreen WHERE id = $1`, [PREEVALUACION]);
    await agricola.query(
      `DELETE FROM training_enrollment WHERE offer_id = ANY($1::uuid[])`,
      ids([OFERTA_BORRADOR, OFERTA_VIGENTE]),
    );
    await agricola.query(`DELETE FROM training_offer WHERE id = ANY($1::uuid[])`, ids([OFERTA_BORRADOR, OFERTA_VIGENTE]));
    await agricola.query(
      `DELETE FROM knowledge_lesson WHERE asset_id = ANY($1::uuid[])`,
      ids([ACTIVO_BORRADOR, ACTIVO_PUBLICADO]),
    );
    await agricola.query(`DELETE FROM knowledge_asset WHERE id = ANY($1::uuid[])`, ids([ACTIVO_BORRADOR, ACTIVO_PUBLICADO]));
    await agricola.sinTenant(`DELETE FROM funding_call WHERE id = $1`, [CONVOCATORIA]);
    await agricola.sinTenant(`DELETE FROM funding_instrument WHERE id = $1`, [INSTRUMENTO]);
    await agricola.sinTenant(`DELETE FROM funding_source WHERE id = $1`, [FUENTE]);
    await agricola.sinTenant(`DELETE FROM indicator_definition WHERE code = $1`, [CODIGO]);
    // B2: las inscripciones referencian person; se borran con el inquilino de cada univ.
    for (const org of [ORG_UNACH, ORG_UBB]) {
      await agricola.comoOrg(
        org,
        `DELETE FROM student_enrollment WHERE person_id = ANY($1::uuid[])`,
        ids([PERSONA, PERSONA_POSTULANTE]),
      );
    }
    await agricola.sinTenant(`DELETE FROM person WHERE id = ANY($1::uuid[])`, ids([PERSONA, PERSONA_POSTULANTE]));
  };

  /** Cuántas filas de este archivo quedan, mirando cada organización con su inquilino. */
  const residuo = async (): Promise<number> => {
    const todos = [
      PREEVALUACION, OPORTUNIDAD_BORRADOR, OPORTUNIDAD_PUBLICADA, OPORTUNIDAD_CERRADA, POSTULACION_PROPIA,
      POSTULACION_DE_UNACH, POSTULACION_ASIGNADA, ASIGNACION, OFERTA_BORRADOR, OFERTA_VIGENTE, ACTIVO_BORRADOR,
      ACTIVO_PUBLICADO,
    ];
    const conInquilino = await agricola.leerEnCadaOrganizacion<{ n: number }>(
      `SELECT (SELECT count(*) FROM funding_prescreen WHERE id = ANY($1::uuid[]))::int
            + (SELECT count(*) FROM funding_prescreen_criterion WHERE prescreen_id = ANY($1::uuid[]))::int
            + (SELECT count(*) FROM internship_opportunity WHERE id = ANY($1::uuid[]))::int
            + (SELECT count(*) FROM internship_application WHERE id = ANY($1::uuid[]))::int
            + (SELECT count(*) FROM internship_assignment WHERE id = ANY($1::uuid[]))::int
            + (SELECT count(*) FROM internship_checkpoint WHERE assignment_id = ANY($1::uuid[]))::int
            + (SELECT count(*) FROM training_offer WHERE id = ANY($1::uuid[]))::int
            + (SELECT count(*) FROM training_enrollment WHERE offer_id = ANY($1::uuid[]))::int
            + (SELECT count(*) FROM knowledge_asset WHERE id = ANY($1::uuid[]))::int
            + (SELECT count(*) FROM knowledge_lesson WHERE asset_id = ANY($1::uuid[]))::int AS n`,
      [todos],
    );
    const sinInquilino = await agricola.sinTenant<{ n: number }>(
      `SELECT (SELECT count(*) FROM funding_source WHERE id = $1)::int
            + (SELECT count(*) FROM funding_instrument WHERE id = $2)::int
            + (SELECT count(*) FROM funding_call WHERE id = $3)::int
            + (SELECT count(*) FROM indicator_definition WHERE code = $4)::int
            + (SELECT count(*) FROM person WHERE id = ANY($5::uuid[]))::int AS n`,
      [FUENTE, INSTRUMENTO, CONVOCATORIA, CODIGO, [PERSONA, PERSONA_POSTULANTE]],
    );
    return conInquilino.reduce((suma, fila) => suma + fila.n, 0) + sinInquilino.rows[0]!.n;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await svc.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });

    agricola = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, URL_MIGRADOR);
    crudo = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    restaurarAdmins = await aislarPlatformAdmin(crudo, [MARIA_VT_IDENTITY]);
    // Lo que una corrida cortada a la mitad haya dejado.
    await limpiar();

    // ── Personas (sin RLS) ──────────────────────────────────────────────────
    await agricola.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, 'Prueba 323 Persona'), ($2, 'Prueba 323 Postulante')`, [
      PERSONA,
      PERSONA_POSTULANTE,
    ]);

    // ── Financiamiento: una preevaluación de Agrícola con un criterio ───────
    await agricola.sinTenant(
      `INSERT INTO funding_source (id, name, kind, official_url, verified_on)
       VALUES ($1, 'ZQ-323 fuente', 'estado', 'https://zq-323.invalid', CURRENT_DATE)`,
      [FUENTE],
    );
    await agricola.sinTenant(
      `INSERT INTO funding_instrument (id, source_id, name, official_url, verified_on)
       VALUES ($1, $2, 'ZQ-323 instrumento', 'https://zq-323.invalid/i', CURRENT_DATE)`,
      [INSTRUMENTO, FUENTE],
    );
    await agricola.sinTenant(
      `INSERT INTO funding_call (id, instrument_id, name, official_url, verified_on)
       VALUES ($1, $2, 'ZQ-323 convocatoria', 'https://zq-323.invalid/c', CURRENT_DATE)`,
      [CONVOCATORIA, INSTRUMENTO],
    );
    await agricola.query(
      `INSERT INTO funding_prescreen (id, organization_id, call_id, subject_type, subject_id, origin, outcome, rationale, created_by)
       VALUES ($1, $2, $3, 'organization', $2, 'manual', 'probable', $4, $5)`,
      [PREEVALUACION, ORG_AGRICOLA_LAS_VEGAS, CONVOCATORIA, FUNDAMENTO, RODRIGO_VT_IDENTITY],
    );
    await agricola.query(
      `INSERT INTO funding_prescreen_criterion (prescreen_id, label, status) VALUES ($1, 'ZQ-323 criterio', 'cumplido')`,
      [PREEVALUACION],
    );

    // ── Prácticas: tres oportunidades de Agrícola ───────────────────────────
    await agricola.query(
      `INSERT INTO internship_opportunity (id, organization_id, kind, title, status, applications_close_on, created_by)
       VALUES ($1, $4, 'practica', 'ZQ-323 en borrador', 'borrador', NULL, $5),
              ($2, $4, 'practica', 'ZQ-323 publicada', 'publicada', CURRENT_DATE + 30, $5),
              ($3, $4, 'practica', 'ZQ-323 cerrada', 'publicada', CURRENT_DATE - 1, $5)`,
      [OPORTUNIDAD_BORRADOR, OPORTUNIDAD_PUBLICADA, OPORTUNIDAD_CERRADA, ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY],
    );
    // B2 · D14 / 0132: postulan universidades con inscripción. UnACh en la
    // cerrada; la UBB en la publicada+asignación, para que UnACh NO sea parte
    // de la asignación (las pruebas de 404 ajeno de #323).
    await asegurarInscripcionEstudiante(
      agricola,
      ORG_UNACH,
      PERSONA_POSTULANTE,
      MARIA_VT_IDENTITY,
    );
    await asegurarInscripcionEstudiante(
      agricola,
      ORG_UBB,
      PERSONA_POSTULANTE,
      CARLA_VT_IDENTITY,
      "2027-2",
    );
    await agricola.comoOrgEIdentidad(
      ORG_UNACH,
      MARIA_VT_IDENTITY,
      `INSERT INTO internship_application (id, opportunity_id, applicant_person_id, applicant_organization_id, registered_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [POSTULACION_DE_UNACH, OPORTUNIDAD_CERRADA, PERSONA_POSTULANTE, ORG_UNACH, MARIA_VT_IDENTITY],
    );
    await agricola.query(`UPDATE internship_opportunity SET status = 'cerrada' WHERE id = $1`, [OPORTUNIDAD_CERRADA]);
    await agricola.comoOrgEIdentidad(
      ORG_UBB,
      CARLA_VT_IDENTITY,
      `INSERT INTO internship_application
         (id, opportunity_id, applicant_person_id, applicant_organization_id, registered_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [POSTULACION_ASIGNADA, OPORTUNIDAD_PUBLICADA, PERSONA_POSTULANTE, ORG_UBB, CARLA_VT_IDENTITY],
    );
    await agricola.comoOrgEIdentidad(
      ORG_AGRICOLA_LAS_VEGAS,
      RODRIGO_VT_IDENTITY,
      `UPDATE internship_application SET status = 'seleccionada', selected_by = $2, selected_at = now() WHERE id = $1`,
      [POSTULACION_ASIGNADA, RODRIGO_VT_IDENTITY],
    );
    await agricola.query(
      `INSERT INTO internship_assignment (id, application_id, starts_on) VALUES ($1, $2, CURRENT_DATE)`,
      [ASIGNACION, POSTULACION_ASIGNADA],
    );
    await agricola.query(
      `INSERT INTO internship_checkpoint (assignment_id, occurred_on, summary, author)
       VALUES ($1, CURRENT_DATE, 'ZQ-323 seguimiento de prueba', $2)`,
      [ASIGNACION, RODRIGO_VT_IDENTITY],
    );

    // ── Formación: una oferta en borrador y otra vigente para el ecosistema ─
    await agricola.query(
      `INSERT INTO training_offer (id, organization_id, title, visibility, status, created_by)
       VALUES ($1, $3, 'ZQ-323 oferta en borrador', 'institucional', 'borrador', $4),
              ($2, $3, 'ZQ-323 oferta vigente', 'ecosistema', 'vigente', $4)`,
      [OFERTA_BORRADOR, OFERTA_VIGENTE, ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY],
    );
    await agricola.query(
      `INSERT INTO training_enrollment (offer_id, organization_id, person_label, created_by)
       VALUES ($1, $3, 'ZQ-323 participante', $4), ($2, $3, 'ZQ-323 participante', $4)`,
      [OFERTA_BORRADOR, OFERTA_VIGENTE, ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY],
    );

    // ── Conocimiento: un activo en borrador y otro publicado al ecosistema ──
    await agricola.query(
      `INSERT INTO knowledge_asset (id, organization_id, kind, title, visibility, status, created_by)
       VALUES ($1, $2, 'informe', 'ZQ-323 activo en borrador', 'institucional', 'borrador', $3)`,
      [ACTIVO_BORRADOR, ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY],
    );
    await agricola.query(
      `INSERT INTO knowledge_asset
         (id, organization_id, kind, title, visibility, status, created_by, published_at, published_by, publication_rationale)
       VALUES ($1, $2, 'informe', 'ZQ-323 activo publicado', 'ecosistema', 'publicado', $3, now(), $3, $4)`,
      [ACTIVO_PUBLICADO, ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY, FUNDAMENTO],
    );
    await agricola.query(
      `INSERT INTO knowledge_lesson (asset_id, statement, recorded_by)
       VALUES ($1, 'ZQ-323 aprendizaje de prueba', $3), ($2, 'ZQ-323 aprendizaje de prueba', $3)`,
      [ACTIVO_BORRADOR, ACTIVO_PUBLICADO, RODRIGO_VT_IDENTITY],
    );

    // ── Indicadores: una definición sólo de este archivo ────────────────────
    await agricola.sinTenant(
      `INSERT INTO indicator_definition
         (code, name, formula_numerator, window_label, unit, scope_level, source_ref)
       VALUES ($1, 'Definición de prueba #323', 'nº de cosas', 'Mes', 'conteo', 'organizacion', 'prueba #323')`,
      [CODIGO],
    );
  });

  afterAll(async () => {
    try {
      await limpiar();
      expect(await residuo(), "la limpieza dejó filas de este archivo").toBe(0);
    } finally {
      await restaurarAdmins?.();
      await crudo?.end();
      await agricola?.end();
      await app?.close();
      await closePool();
    }
  });

  // ==========================================================================
  // Los cinco listados
  // ==========================================================================
  const LISTADOS: {
    nombre: string;
    ruta: (id: string) => string;
    /** Padre con una fila que la dueña lee. */
    propio: string;
    /** Padre que otra org no ve → 404 indistinguible. */
    ajeno: string;
  }[] = [
    {
      nombre: "criterios de una preevaluación",
      ruta: (id: string) => `/funding/prescreens/${id}/criteria`,
      propio: PREEVALUACION,
      ajeno: PREEVALUACION,
    },
    {
      nombre: "postulaciones de una oportunidad",
      ruta: (id: string) => `/internships/opportunities/${id}/applications`,
      // Dueña: publicada con postulación de la UBB. Ajeno: borrador (UnACh no lo ve).
      propio: OPORTUNIDAD_PUBLICADA,
      ajeno: OPORTUNIDAD_BORRADOR,
    },
    {
      nombre: "seguimiento de una asignación",
      ruta: (id: string) => `/internships/assignments/${id}/checkpoints`,
      propio: ASIGNACION,
      ajeno: ASIGNACION,
    },
    {
      nombre: "participaciones de una oferta",
      ruta: (id: string) => `/training/offers/${id}/enrollments`,
      propio: OFERTA_BORRADOR,
      ajeno: OFERTA_BORRADOR,
    },
    {
      nombre: "aprendizajes de un activo",
      ruta: (id: string) => `/knowledge/assets/${id}/lessons`,
      propio: ACTIVO_BORRADOR,
      ajeno: ACTIVO_BORRADOR,
    },
  ];

  for (const listado of LISTADOS) {
    describe(listado.nombre, () => {
      it("su dueña lo lee, con su fila: el 404 no es la respuesta a todo", async () => {
        const res = await pedir(listado.ruta(listado.propio), SID_RODRIGO);
        expect(res.status, await res.clone().text()).toBe(200);
        expect((await res.json()) as unknown[]).toHaveLength(1);
      });

      it("si el padre no existe es 404 VT_NOT_FOUND, con un mensaje que dice qué pasó Y QUÉ HACER, sin nada interno", async () => {
        const res = await pedir(listado.ruta(randomUUID()), SID_RODRIGO);
        expect(res.status).toBe(404);
        const e = await error(res);
        expect(e.code).toBe("VT_NOT_FOUND");
        expect(e.message).toMatch(/no existe o no está disponible/);
        // «Los errores dicen qué pasó y qué hacer» (CLAUDE.md, reglas de producto).
        expect(e.message, "el 404 no dice qué hacer").toMatch(QUE_HACER);
        expect(e.message).not.toMatch(/uuid|_|[0-9a-f]{8}-|SELECT|relation/i);
      });

      it("desde OTRA organización es el MISMO 404 que el inexistente: estado, código y mensaje", async () => {
        const ajeno = await pedir(listado.ruta(listado.ajeno), SID_MARIA);
        const inexistente = await pedir(listado.ruta(randomUUID()), SID_MARIA);
        expect(ajeno.status, "ya no es un 200 con [] que confirma que el padre existe").toBe(404);
        expect(inexistente.status).toBe(404);
        const [a, b] = [await error(ajeno), await error(inexistente)];
        expect({ code: a.code, message: a.message }).toEqual({ code: b.code, message: b.message });
        // El ajeno también dice qué hacer, y con las mismas palabras: la salida no delata cuál de los dos es.
        expect(a.message).toMatch(QUE_HACER);
        // Y es el mismo que recibe la dueña ante uno que no existe: tampoco se distingue por quién pregunta.
        const deLaDuenia = await error(await pedir(listado.ruta(randomUUID()), SID_RODRIGO));
        expect({ code: a.code, message: a.message }).toEqual({ code: deLaDuenia.code, message: deLaDuenia.message });
      });
    });
  }

  describe("lo que la política vigente deja leer desde otra organización, sigue en 200", () => {
    it("oportunidad PUBLICADA ajena: se ve, y su listado responde 200 sin las postulaciones de otros", async () => {
      const res = await pedir(`/internships/opportunities/${OPORTUNIDAD_PUBLICADA}/applications`, SID_MARIA);
      expect(res.status).toBe(200);
      expect(await res.json(), "la RLS reserva las postulaciones a sus dos partes").toEqual([]);
    });

    it("oportunidad CERRADA ajena: quien registró una postulación la sigue viendo, aunque la oportunidad ya no se le muestre", async () => {
      // El padre es invisible para UnACh (ni propia ni publicada), pero su
      // postulación sí es suya: exigir ver el padre le quitaría una lectura
      // que la política `internship_application_partes` le da a propósito.
      const visible = await agricola.comoOrg(ORG_UNACH, `SELECT 1 FROM internship_opportunity WHERE id = $1`, [
        OPORTUNIDAD_CERRADA,
      ]);
      expect(visible.rowCount, "el fixture ya no mide lo que dice: UnACh ve la oportunidad cerrada").toBe(0);

      const res = await pedir(`/internships/opportunities/${OPORTUNIDAD_CERRADA}/applications`, SID_MARIA);
      expect(res.status, await res.clone().text()).toBe(200);
      expect(((await res.json()) as { id: string }[]).map((p) => p.id)).toEqual([POSTULACION_DE_UNACH]);
    });

    it("oferta VIGENTE del ecosistema ajena: 200, sin las participaciones de la otra organización", async () => {
      const res = await pedir(`/training/offers/${OFERTA_VIGENTE}/enrollments`, SID_MARIA);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual([]);
    });

    /*
     * CONTRA O5 de #314 (15-10-2026): antes era 200 con `[]` y el POST daba
     * 404; la diferencia con un activo inexistente decía que existía. Ahora el
     * mismo 404, con el mismo cuerpo salvo el identificador de correlación.
     */
    it("activo PUBLICADO al ecosistema ajeno: el MISMO 404 que uno que no existe", async () => {
      const ajeno = await pedir(`/knowledge/assets/${ACTIVO_PUBLICADO}/lessons`, SID_MARIA);
      const inexistente = await pedir(
        `/knowledge/assets/00000000-0000-4000-8000-00000000dead/lessons`,
        SID_MARIA,
      );
      expect(ajeno.status).toBe(404);
      expect(inexistente.status).toBe(404);
      const error = async (r: Response) => {
        const { code, message } = ((await r.json()) as { error: { code: string; message: string } }).error;
        return { code, message };
      };
      expect(await error(ajeno)).toEqual(await error(inexistente));
    });
  });

  // ==========================================================================
  // Deshabilitar y habilitar a una persona
  // ==========================================================================
  describe("deshabilitar o habilitar a una persona que no existe", () => {
    const accion = (personaId: string, cual: "deactivate" | "reactivate") =>
      pedir(`/admin/persons/${personaId}/actions/${cual}`, SID_MARIA, { method: "POST", body: "{}" });

    for (const cual of ["deactivate", "reactivate"] as const) {
      it(`${cual}: inexistente o con un id que no es uuid → 404 VT_NOT_FOUND, no «ya está…»`, async () => {
        for (const id of [randomUUID(), "no-es-un-uuid"]) {
          const res = await accion(id, cual);
          expect(res.status, id).toBe(404);
          const e = await error(res);
          expect(e.code).toBe("VT_NOT_FOUND");
          expect(e.message).toMatch(/no existe o no está disponible/);
          expect(e.message, "el 404 no dice qué hacer").toMatch(/Vuelve al directorio de personas/);
          expect(e.message).not.toMatch(/ya está|uuid|_|[0-9a-f]{8}-/i);
        }
      });
    }

    it("el 409 sigue siendo de quien SÍ existe y ya está en ese estado, y no la toca", async () => {
      const res = await accion(PERSONA, "reactivate");
      expect(res.status).toBe(409);
      const e = await error(res);
      expect(e.code).toBe("VT_CONFLICT");
      expect(e.message).toMatch(/ya está habilitada/);
      expect(e.message, "ya no hace falta cubrirse con «o no existe»").not.toMatch(/no existe/);
      const fila = await agricola.sinTenant<{ deactivated_at: Date | null }>(
        `SELECT deactivated_at FROM person WHERE id = $1`,
        [PERSONA],
      );
      expect(fila.rows[0]!.deactivated_at).toBeNull();
    });
  });

  // ==========================================================================
  // Comparación de un indicador
  // ==========================================================================
  describe("comparar un indicador entre organizaciones", () => {
    const comparar = (codigo: string, consulta: string) =>
      pedir(`/indicators/definitions/${codigo}/comparison${consulta}`, SID_MARIA);

    it("un código que no existe es 404, como en series y en sign", async () => {
      const res = await comparar(CODIGO_QUE_NO_EXISTE, "?from=2026-01-01&to=2026-01-31");
      expect(res.status).toBe(404);
      expect((await error(res)).code).toBe("VT_NOT_FOUND");
      // La hermana, con el mismo código: la misma respuesta.
      const serie = await pedir(`/indicators/definitions/${CODIGO_QUE_NO_EXISTE}/series`, SID_MARIA);
      expect(serie.status).toBe(404);
    });

    it("sin from ni to es 400 y dice cuál falta; no un 200 al que le faltan periodStart y periodEnd", async () => {
      const sinNada = await comparar(CODIGO, "");
      expect(sinNada.status).toBe(400);
      const e = await error(sinNada);
      expect(e.code).toBe("VT_VALIDATION_FAILED");
      expect(e.message).toMatch(/from/);
      expect(e.message).toMatch(/to/);

      const sinHasta = await comparar(CODIGO, "?from=2026-01-01");
      expect(sinHasta.status).toBe(400);
      expect((await error(sinHasta)).message).toMatch(/\bto\b/);
      const sinDesde = await comparar(CODIGO, "?to=2026-01-31");
      expect(sinDesde.status).toBe(400);
      expect((await error(sinDesde)).message).toMatch(/\bfrom\b/);
    });

    it("una fecha que no existe o sin forma de día es 400, no un 500 del motor", async () => {
      for (const consulta of ["?from=2026-02-31&to=2026-03-31", "?from=ayer&to=2026-03-31", "?from=2026-01-01&to=31-01-2026"]) {
        const res = await comparar(CODIGO, consulta);
        expect(res.status, consulta).toBe(400);
        expect((await error(res)).message, consulta).toMatch(/AAAA-MM-DD/);
      }
    });

    /*
     * Las hermanas, que salieron al medir ésta: en `series` y `aggregate` el
     * periodo es opcional, pero si llega tiene que ser un día. Llegaba al motor
     * sin mirar y era un 500 («invalid input syntax for type date»).
     */
    it("series y aggregate: un from o un to que no es un día es 400, no un 500", async () => {
      for (const hermana of ["series", "aggregate"]) {
        for (const consulta of ["?from=ayer", "?to=2026-02-31", "?from=2026-01-01&to=31-01-2026"]) {
          const res = await pedir(`/indicators/definitions/${CODIGO}/${hermana}${consulta}`, SID_MARIA);
          expect(res.status, `${hermana}${consulta}`).toBe(400);
          expect((await error(res)).code).toBe("VT_VALIDATION_FAILED");
        }
        // Sin periodo sigue siendo válido: aquí es opcional.
        expect((await pedir(`/indicators/definitions/${CODIGO}/${hermana}`, SID_MARIA)).status, hermana).toBe(200);
      }
    });

    it("el 400 de los parámetros no delata qué códigos existen: se responde antes de mirar la definición", async () => {
      const res = await comparar(CODIGO_QUE_NO_EXISTE, "");
      expect(res.status).toBe(400);
    });

    it("con código y periodo, 200 con el periodo que se pidió", async () => {
      const res = await comparar(CODIGO, "?from=2026-01-01&to=2026-01-31");
      expect(res.status, await res.clone().text()).toBe(200);
      expect(await res.json()).toMatchObject({
        code: CODIGO,
        periodStart: "2026-01-01",
        periodEnd: "2026-01-31",
        rows: [],
        hiddenBySmallN: 0,
        ranked: false,
      });
    });
  });
});
