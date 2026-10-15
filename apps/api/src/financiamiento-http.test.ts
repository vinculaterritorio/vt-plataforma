/**
 * M13 de punta a punta con PostgreSQL real.
 *
 * Lo que aquí se mide y no se puede medir con un doble: que los dos vocabularios
 * son disjuntos **en la base**, no sólo en una lista de TypeScript. Si alguien
 * borrara la validación del servicio, el CHECK seguiría rechazándolo — y eso se
 * comprueba atacando la tabla directamente al final.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { MIN_FUNDAMENTO_PREEVALUACION, type RequestContext } from "@vt/contracts";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool, withTenantContext, withTx } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { AppModule } from "./app.module";
import { MIN_ETIQUETA_ITEM_POSTULACION, MIN_NOMBRE_FINANCIAMIENTO } from "@vt/contracts";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MEMBERSHIP_MARIA_ST_NUBLE,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_ST_NUBLE,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_UNACH = "5f000000-0000-4000-8000-00000000e001";
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000e002";
/**
 * María en la Secretaría Técnica de Ñuble: `gestor_regional`. Es la MISMA
 * persona que SID_UNACH —donde es `gestor_institucional`—, y eso es lo que hace
 * honesta la prueba del catálogo: si el 403 saliera de la identidad y no del
 * rol, estas dos sesiones darían lo mismo.
 */
const SID_ST_NUBLE = "5f000000-0000-4000-8000-00000000e003";
/**
 * #342. Un `gestor_regional` de una organización que NO es la Secretaría
 * Técnica: un organismo del Estado, donde ese rol es el que corresponde (I-3).
 * Mismo rol que SID_ST_NUBLE, otro tipo de organización: si el control mirara
 * sólo el rol —como hasta #342—, estas dos sesiones darían lo mismo. Todo
 * propio de esta prueba, con ids fijos, y se borra al terminar.
 */
const SID_ESTADO = "5f000000-0000-4000-8000-00000000e004";
const ORG_ESTADO = "00000000-0000-4000-8000-000000342101";
const PERSONA_ESTADO = "00000000-0000-4000-8000-000000342102";
const IDENT_ESTADO = "00000000-0000-4000-8000-000000342103";
const MEMB_ESTADO = "00000000-0000-4000-8000-000000342104";
const FUNDAMENTO = "Tiene inicio de actividades y experiencia previa en el instrumento.";

interface PreEvaluacion {
  id: string;
  outcome: string;
  origin: string;
  binding: boolean;
}
interface Postulacion {
  id: string;
  status: string;
  officialResult: string | null;
  resultSourceUrl: string | null;
}

describe("M13: financiamiento por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  // Los datos de tenant de este archivo son TODOS de UnACh: el proyecto, sus
  // pre-evaluaciones y sus postulaciones. Agrícola sólo entra por HTTP, para
  // comprobar que no ve nada, y nunca escribe. Por eso el tenant por defecto es
  // ORG_UNACH y no hace falta ningún `comoOrg`. El catálogo (funding_source,
  // funding_instrument, funding_call) no lleva organization_id ni RLS: va por
  // `sinTenant`.
  let migrador: MigradorConTenant;
  let convocatoria = "";
  let proyecto = "";

  /** El día de la base: el mismo reloj con el que el servicio compara (CURRENT_DATE). */
  const hoyEnLaBase = async (): Promise<string> =>
    (await migrador.sinTenant<{ dia: string }>(`SELECT CURRENT_DATE::text AS dia`)).rows[0]!.dia;

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  /*
   * #342. El organismo del Estado de esta prueba, entero. Si el control se
   * rompiera, su gestor habría escrito en el catálogo y dejado bitácora en SU
   * organización: se borra también eso, con su inquilino, o la organización no
   * se podría borrar y la corrida siguiente fallaría por otro motivo.
   */
  const limpiarElEstado = async () => {
    await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [IDENT_ESTADO]);
    await migrador.sinTenant(`DELETE FROM rate_limit_counter WHERE subject = $1`, [IDENT_ESTADO]);
    await migrador.comoOrg(ORG_ESTADO, `DELETE FROM audit_event WHERE organization_id = $1`, [ORG_ESTADO]);
    await migrador.sinTenant(
      `DELETE FROM funding_call WHERE verified_by = $1
          OR instrument_id IN (SELECT id FROM funding_instrument WHERE verified_by = $1)`,
      [IDENT_ESTADO],
    );
    await migrador.sinTenant(`DELETE FROM funding_instrument WHERE verified_by = $1`, [IDENT_ESTADO]);
    await migrador.sinTenant(`DELETE FROM funding_source WHERE verified_by = $1`, [IDENT_ESTADO]);
    await migrador.comoOrg(ORG_ESTADO, `DELETE FROM membership WHERE organization_id = $1`, [ORG_ESTADO]);
    await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [IDENT_ESTADO]);
    await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [PERSONA_ESTADO]);
    await migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [ORG_ESTADO]);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_AGRICOLA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });
    await svc.registerFixture(SID_ST_NUBLE, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
    });

    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);

    // #342: el organismo del Estado y su gestor regional. Lo que una corrida
    // cortada a la mitad haya dejado, primero.
    await limpiarElEstado();
    await migrador.sinTenant(
      `INSERT INTO organization (id, legal_name, kind) VALUES ($1, 'Prueba 342 Organismo del Estado', 'estado')`,
      [ORG_ESTADO],
    );
    await migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, 'Prueba 342 Gestor del Estado')`, [
      PERSONA_ESTADO,
    ]);
    await migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [
      IDENT_ESTADO,
      PERSONA_ESTADO,
    ]);
    await migrador.comoOrg(
      ORG_ESTADO,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'gestor_regional', 'active')`,
      [MEMB_ESTADO, IDENT_ESTADO, ORG_ESTADO],
    );
    await svc.registerFixture(SID_ESTADO, {
      identityId: IDENT_ESTADO,
      organizationId: ORG_ESTADO,
      membershipId: MEMB_ESTADO,
    });

    // El catálogo lo mantiene plataforma: se siembra como migrador. Estas tres
    // tablas no tienen organization_id ni RLS, así que van sin tenant.
    const s = (
      await migrador.sinTenant(
        `INSERT INTO funding_source (name, kind, official_url, verified_on)
         VALUES ('CORFO test', 'estado', 'https://www.corfo.cl', CURRENT_DATE) RETURNING id`,
      )
    ).rows[0] as { id: string };
    const i = (
      await migrador.sinTenant(
        `INSERT INTO funding_instrument (source_id, name, official_url, verified_on)
         VALUES ($1, 'Voucher de Innovacion', 'https://www.corfo.cl/voucher', CURRENT_DATE)
         RETURNING id`,
        [s.id],
      )
    ).rows[0] as { id: string };
    const c = (
      await migrador.sinTenant(
        `INSERT INTO funding_call (instrument_id, name, opens_on, closes_on, official_url, verified_on)
         VALUES ($1, 'Voucher 2026 segunda apertura', CURRENT_DATE - 10, CURRENT_DATE + 30,
                 'https://www.corfo.cl/voucher/2026-2', CURRENT_DATE)
         RETURNING id`,
        [i.id],
      )
    ).rows[0] as { id: string };
    convocatoria = c.id;

    const p = (
      await migrador.query(
        `INSERT INTO project (organization_id, created_by, title)
         VALUES ($1, $2, 'Proyecto financiable') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    proyecto = p.id;
  });

  afterAll(async () => {
    await migrador.query(`DELETE FROM funding_application WHERE organization_id = $1`, [ORG_UNACH]);
    // Los ítems caen por CASCADE con la postulación; los archivos NO: `file_asset`
    // es append-only y nadie los borra en producción. Aquí sí, o cada corrida deja
    // bytes que la siguiente encuentra. Va DESPUÉS del DELETE de arriba porque
    // `funding_application_item.file_id` los referencia.
    // Se limpia por LAS DOS organizaciones, no sólo por la de los datos. La
    // prueba de la postulación ajena intenta escribir como Agrícola y espera un
    // 404; el día que ese control se rompa, la fila quedaría aquí con
    // organization_id de Agrícola y envenenaría la corrida siguiente. Medido el
    // 06-09-2026: al sabotear ese control quedaron dos `colado.pdf` de Agrícola
    // que impidieron reponer el CHECK de 0033 en la base.
    for (const org of [ORG_UNACH, ORG_AGRICOLA_LAS_VEGAS]) {
      await migrador.comoOrg(
        org,
        `DELETE FROM file_asset WHERE subject_type = 'funding_application_item'
           AND organization_id = $1`,
        [org],
      );
    }
    await migrador.query(`DELETE FROM funding_prescreen WHERE organization_id = $1`, [ORG_UNACH]);
    await migrador.sinTenant(`DELETE FROM funding_call WHERE id = $1`, [convocatoria]);
    await migrador.sinTenant(`DELETE FROM funding_instrument WHERE name = 'Voucher de Innovacion'`);
    await migrador.sinTenant(`DELETE FROM funding_source WHERE name = 'CORFO test'`);
    // Lo que dieron de alta las pruebas del catálogo, de hijo a padre.
    await migrador.sinTenant(
      `DELETE FROM funding_call WHERE instrument_id IN
         (SELECT i.id FROM funding_instrument i JOIN funding_source s ON s.id = i.source_id
           WHERE s.name LIKE 'ALTA-TEST%')`,
    );
    await migrador.sinTenant(
      `DELETE FROM funding_instrument WHERE source_id IN
         (SELECT id FROM funding_source WHERE name LIKE 'ALTA-TEST%')`,
    );
    await migrador.sinTenant(`DELETE FROM funding_source WHERE name LIKE 'ALTA-TEST%'`);
    await migrador.query(`DELETE FROM project WHERE id = $1`, [proyecto]);
    await limpiarElEstado();
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("el catálogo se ve desde cualquier organización, con su fuente (RF-003, RF-004)", async () => {
    for (const sid of [SID_UNACH, SID_AGRICOLA]) {
      const res = await pedir("/funding/calls?open=true", sid);
      expect(res.status).toBe(200);
      const filas = (await res.json()) as { id: string; officialUrl: string; verifiedOn: string }[];
      const nuestra = filas.find((f) => f.id === convocatoria)!;
      expect(nuestra, "una convocatoria es información común").toBeTruthy();
      expect(nuestra.officialUrl).toMatch(/^https:\/\//);
      expect(nuestra.verifiedOn, "sin fecha de verificación sería un rumor").toBeTruthy();
    }
  });

  /*
   * VT-INT-FUND-002 y VT-AI-GOV-003, por la ruta real.
   *
   * La función que calcula la frescura tiene su propia suite con los dos lados;
   * esto prueba lo que aquélla no puede: que el catálogo la USA. Una
   * comprobación escrita y no cableada es la forma más silenciosa de no tener
   * una comprobación.
   */
  it("el catálogo dice si lo que muestra sigue fresco, y no sólo cuándo se comprobó", async () => {
    const filas = (await (await pedir("/funding/calls?open=true", SID_UNACH)).json()) as {
      id: string;
      diasDesdeVerificacion: number | null;
      pendienteDeVerificacion: boolean;
    }[];
    const nuestra = filas.find((f) => f.id === convocatoria)!;

    expect(typeof nuestra.pendienteDeVerificacion).toBe("boolean");
    expect(nuestra.diasDesdeVerificacion).not.toBeNull();
    // La convocatoria del fixture se verificó al sembrarla, así que está fresca.
    expect(nuestra.pendienteDeVerificacion).toBe(false);
  });

  it("y una convocatoria vieja sale marcada como pendiente de verificación", async () => {
    // Se envejece la FILA, no el reloj: mover el reloj movería también los
    // plazos de apertura y cierre, y entonces no se sabría cuál de las dos cosas
    // hizo cambiar la respuesta.
    await migrador.query(
      `UPDATE funding_call SET verified_on = (now() - interval '400 days')::date WHERE id = $1`,
      [convocatoria],
    );

    const filas = (await (await pedir("/funding/calls?open=true", SID_UNACH)).json()) as {
      id: string;
      diasDesdeVerificacion: number | null;
      pendienteDeVerificacion: boolean;
    }[];
    const nuestra = filas.find((f) => f.id === convocatoria)!;

    expect(nuestra.pendienteDeVerificacion).toBe(true);
    expect(nuestra.diasDesdeVerificacion).toBeGreaterThan(365);
  });
  it("P0 RF-006: una pre-evaluación no puede decir «aprobado», y se explica", async () => {
    const res = await pedir(`/funding/calls/${convocatoria}/prescreens`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        subjectType: "project",
        subjectId: proyecto,
        origin: "ia",
        outcome: "aprobado",
        rationale: FUNDAMENTO,
      }),
    });
    expect(res.status).toBe(400);
    const cuerpo = (await res.json()) as { error: { message: string } };
    expect(cuerpo.error.message, "quien lo lee tiene que entender la regla").toMatch(
      /no es una decisión/i,
    );
  });

  it("#280: un fundamento corto es 400 y dice el mínimo que anuncia la pantalla", async () => {
    const res = await pedir(`/funding/calls/${convocatoria}/prescreens`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        subjectType: "project",
        subjectId: proyecto,
        origin: "ia",
        outcome: "probable",
        rationale: `  ${"x".repeat(MIN_FUNDAMENTO_PREEVALUACION - 1)}  `,
      }),
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { message: string } }).error.message).toContain(
      `al menos ${MIN_FUNDAMENTO_PREEVALUACION} caracteres`,
    );
  });

  it("la que sí vale sale marcada como no vinculante (RF-006)", async () => {
    const res = await pedir(`/funding/calls/${convocatoria}/prescreens`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        subjectType: "project",
        subjectId: proyecto,
        origin: "ia",
        outcome: "probable",
        rationale: FUNDAMENTO,
        criteria: [
          { label: "Inicio de actividades", status: "cumplido" },
          { label: "Carta de compromiso", status: "faltante" },
          { label: "Tamaño de empresa", status: "dudoso" },
        ],
      }),
    });
    expect(res.status).toBe(201);
    const p = (await res.json()) as PreEvaluacion;
    expect(p.binding, "el dato mismo lo dice, no sólo la pantalla").toBe(false);
    expect(p.origin).toBe("ia");

    const criterios = (await (
      await pedir(`/funding/prescreens/${p.id}/criteria`, SID_UNACH)
    ).json()) as { status: string }[];
    expect(criterios.map((c) => c.status).sort()).toEqual(["cumplido", "dudoso", "faltante"]);
  });

  it("P0 RF-011: un resultado oficial sin fuente verificable no se registra", async () => {
    const app1 = (await (
      await pedir(`/funding/calls/${convocatoria}/applications`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({ title: "Postulación Voucher", projectId: proyecto }),
      })
    ).json()) as Postulacion;
    expect(app1.status).toBe("preparacion");

    // Antes de presentar no hay resultado posible.
    expect(
      (
        await pedir(`/funding/applications/${app1.id}/actions/record-result`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({
            result: "adjudicado",
            sourceUrl: "https://www.corfo.cl/r",
            verifiedOn: "2026-09-05",
          }),
        })
      ).status,
    ).toBe(409);

    await pedir(`/funding/applications/${app1.id}/actions/submit`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ submittedOn: "2026-09-01", reference: "FOLIO-123" }),
    });

    const sinFuente = await pedir(
      `/funding/applications/${app1.id}/actions/record-result`,
      SID_UNACH,
      { method: "POST", body: JSON.stringify({ result: "adjudicado" }) },
    );
    expect(sinFuente.status).toBe(400);
    expect(((await sinFuente.json()) as any).error.message).toMatch(/fuente|correo/i);

    const conFuente = await pedir(
      `/funding/applications/${app1.id}/actions/record-result`,
      SID_UNACH,
      {
        method: "POST",
        body: JSON.stringify({
          result: "adjudicado",
          sourceUrl: "https://www.corfo.cl/resultados/2026-2",
          verifiedOn: "2026-09-05",
        }),
      },
    );
    expect(conFuente.status).toBe(200);
    const cerrada = (await conFuente.json()) as Postulacion;
    expect(cerrada.officialResult).toBe("adjudicado");
    expect(cerrada.resultSourceUrl).toMatch(/^https:\/\//);
  });

  it("y la BASE lo rechazaría igual aunque el servicio fallara", async () => {
    // Es el punto entero del diseño: el control no depende de que nadie olvide
    // una validación. Se ataca la tabla directamente.
    await expect(
      migrador.query(
        `INSERT INTO funding_prescreen
           (organization_id, call_id, subject_type, subject_id, origin, outcome, rationale)
         VALUES ($1, $2, 'project', $3, 'ia', 'adjudicado', $4)`,
        [ORG_UNACH, convocatoria, proyecto, FUNDAMENTO],
      ),
      "una pre-evaluación no puede escribir la palabra de una decisión",
    ).rejects.toThrow(/funding_prescreen_outcome_check|check constraint/i);

    await expect(
      migrador.query(
        `UPDATE funding_application SET official_result = 'adjudicado',
                result_source_url = NULL, result_verified_on = NULL
          WHERE organization_id = $1`,
        [ORG_UNACH],
      ),
      "no hay resultado oficial sin fuente",
    ).rejects.toThrow(/resultado_verificado|check constraint/i);
  });

  it("un proyecto que no se ve no se pre-evalúa (RF-005)", async () => {
    // El proyecto EXISTE y es de UnACh; desde Agrícola no se ve.
    const res = await pedir(`/funding/calls/${convocatoria}/prescreens`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        subjectType: "project",
        subjectId: proyecto,
        origin: "manual",
        outcome: "probable",
        rationale: FUNDAMENTO,
      }),
    });
    expect(res.status).toBe(404);
  });

  it("la pre-evaluación de otra organización no se ve (RLS)", async () => {
    // Se compara CONTRA LAS DE UnACh y no contra cero. Con `length === 0` este
    // test medía «Agrícola no tiene nada», que es otra cosa: el spec de
    // navegador siembra pre-evaluaciones suyas en esta misma base y lo ponía
    // rojo sin que RLS hubiera fallado en nada.
    // Siembra la suya: depender de que otro `it` de este archivo haya corrido
    // antes hace que el test pase o falle según el filtro con que se invoque.
    await pedir(`/funding/calls/${convocatoria}/prescreens`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        subjectType: "project",
        subjectId: proyecto,
        origin: "manual",
        outcome: "improbable",
        rationale: FUNDAMENTO,
      }),
    });
    const mias = (await (
      await pedir("/funding/prescreens?subjectType=project&subjectId=" + proyecto, SID_UNACH)
    ).json()) as PreEvaluacion[];
    expect(mias.length, "el fixture de UnACh no sembró nada que ocultar").toBeGreaterThan(0);

    const ajenas = (await (
      await pedir("/funding/prescreens", SID_AGRICOLA)
    ).json()) as PreEvaluacion[];
    const filtradas = new Set(ajenas.map((p) => p.id));
    for (const m of mias) {
      expect(filtradas.has(m.id), `Agrícola ve la pre-evaluación ${m.id} de UnACh`).toBe(false);
    }
  });

  it("las postulaciones de un proyecto se listan por proyecto (M05 RF-011)", async () => {
    const lista = (await (
      await pedir(`/funding/applications?projectId=${proyecto}`, SID_UNACH)
    ).json()) as Postulacion[];
    expect(lista.length).toBeGreaterThan(0);
  });
  // ==========================================================================
  // RF-001 — MANTENER EL CATÁLOGO.
  //
  // Hasta 0023 esto no existía: las tres tablas sólo tenían GRANT SELECT y no
  // había ruta de alta, así que el catálogo únicamente podía nacer dentro de un
  // archivo de test. Sin catálogo no hay convocatoria, y sin convocatoria once
  // de las trece RF del módulo son inalcanzables.
  //
  // Lo mantiene `gestor_regional` —la Secretaría Técnica, que es regional y no
  // de ninguna organización consumidora—. Se prueba por los TRES lados: quien
  // puede, quien no, y que lo escrito se ve igual desde cualquier organización.
  // ==========================================================================
  describe("RF-001: el catálogo lo mantiene gestor_regional", () => {
    let fuenteAlta = "";
    let instrumentoAlta = "";
    let convocatoriaAlta = "";

    it("gestor_regional da de alta fuente, instrumento y convocatoria", async () => {
      const rf = await pedir("/funding/sources", SID_ST_NUBLE, {
        method: "POST",
        body: JSON.stringify({
          name: "ALTA-TEST SERCOTEC",
          kind: "estado",
          officialUrl: "https://www.sercotec.cl",
          verifiedOn: "2026-09-04",
        }),
      });
      expect(rf.status).toBe(201);
      const fuente = (await rf.json()) as { id: string; officialUrl: string; verifiedOn: string };
      fuenteAlta = fuente.id;
      expect(fuente.verifiedOn, "la fecha se devuelve como día, sin hora ni zona").toBe(
        "2026-09-04",
      );

      const ri = await pedir(`/funding/sources/${fuenteAlta}/instruments`, SID_ST_NUBLE, {
        method: "POST",
        body: JSON.stringify({
          name: "Capital Semilla",
          officialUrl: "https://www.sercotec.cl/capital-semilla",
          verifiedOn: "2026-09-04",
        }),
      });
      expect(ri.status).toBe(201);
      instrumentoAlta = ((await ri.json()) as { id: string }).id;

      const rc = await pedir(`/funding/instruments/${instrumentoAlta}/calls`, SID_ST_NUBLE, {
        method: "POST",
        body: JSON.stringify({
          name: "Capital Semilla 2026",
          opensOn: "2026-09-01",
          closesOn: "2026-12-15",
          amountMax: 8000000,
          officialUrl: "https://www.sercotec.cl/capital-semilla/2026",
          verifiedOn: "2026-09-04",
        }),
      });
      expect(rc.status).toBe(201);
      const conv = (await rc.json()) as {
        id: string;
        opensOn: string;
        closesOn: string;
        instrumentName: string;
      };
      convocatoriaAlta = conv.id;
      expect(conv.opensOn, "una fecha de calendario no puede correrse un día").toBe("2026-09-01");
      expect(conv.closesOn).toBe("2026-12-15");
      expect(conv.instrumentName).toBe("Capital Semilla");
    });

    /*
     * Editar el catálogo, con éxito (#312). Hasta el 05-10-2026 ninguna suite
     * recibía un 200 de estos dos PATCH: sólo se pedían para verlos negar, así
     * que su respuesta nunca se había comparado con el contrato. La envoltura
     * de `fetch` la compara aquí; lo que se afirma a mano es que lo escrito
     * queda en la fila y que lo que no se mandó no se toca.
     */
    it("gestor_regional corrige una fuente y un instrumento, y sólo cambia lo que mandó", async () => {
      const rf = await pedir(`/funding/sources/${fuenteAlta}`, SID_ST_NUBLE, {
        method: "PATCH",
        body: JSON.stringify({ officialUrl: "https://www.sercotec.cl/programas", verifiedOn: "2026-09-05" }),
      });
      expect(rf.status, await rf.clone().text()).toBe(200);
      expect(await rf.json()).toMatchObject({
        id: fuenteAlta,
        name: "ALTA-TEST SERCOTEC",
        kind: "estado",
        officialUrl: "https://www.sercotec.cl/programas",
        verifiedOn: "2026-09-05",
      });
      const fuente = await migrador.sinTenant<{ name: string; official_url: string; dia: string }>(
        `SELECT name, official_url, verified_on::text AS dia FROM funding_source WHERE id = $1`,
        [fuenteAlta],
      );
      expect(fuente.rows[0]).toEqual({
        name: "ALTA-TEST SERCOTEC",
        official_url: "https://www.sercotec.cl/programas",
        dia: "2026-09-05",
      });

      const ri = await pedir(`/funding/instruments/${instrumentoAlta}`, SID_ST_NUBLE, {
        method: "PATCH",
        body: JSON.stringify({ description: "Subsidio para iniciar un negocio." }),
      });
      expect(ri.status, await ri.clone().text()).toBe(200);
      expect(await ri.json()).toMatchObject({
        id: instrumentoAlta,
        sourceId: fuenteAlta,
        name: "Capital Semilla",
        description: "Subsidio para iniciar un negocio.",
        officialUrl: "https://www.sercotec.cl/capital-semilla",
      });
      const instrumento = await migrador.sinTenant<{ name: string; description: string }>(
        `SELECT name, description FROM funding_instrument WHERE id = $1`,
        [instrumentoAlta],
      );
      expect(instrumento.rows[0]).toEqual({
        name: "Capital Semilla",
        description: "Subsidio para iniciar un negocio.",
      });
    });

    /*
     * #314 G4b (I-31, concilio del 15-10-2026). El CONTRA midió que el sello
     * de verificación sobrevivía a un cambio de contenido: se cambiaba la URL
     * oficial y el catálogo seguía diciendo «comprobado el 04-09» de una página
     * que nadie había mirado. Y el evento no decía de qué URL a qué URL.
     */
    it("#314 G4b: cambiar la URL o el nombre sin fecha nueva es 400 y no toca la fila", async () => {
      const antes = await migrador.sinTenant<{ name: string; official_url: string; dia: string }>(
        `SELECT name, official_url, verified_on::text AS dia FROM funding_instrument WHERE id = $1`,
        [instrumentoAlta],
      );
      for (const cuerpo of [
        { officialUrl: "https://www.sercotec.cl/capital-semilla-nueva" },
        { name: "Capital Semilla Emprende" },
      ]) {
        const res = await pedir(`/funding/instruments/${instrumentoAlta}`, SID_ST_NUBLE, {
          method: "PATCH",
          body: JSON.stringify(cuerpo),
        });
        expect(res.status, JSON.stringify(cuerpo)).toBe(400);
        expect(((await res.json()) as { error: { message: string } }).error.message).toContain(
          "comprobaste la nueva publicación",
        );
      }
      const despues = await migrador.sinTenant(
        `SELECT name, official_url, verified_on::text AS dia FROM funding_instrument WHERE id = $1`,
        [instrumentoAlta],
      );
      expect(despues.rows[0]).toEqual(antes.rows[0]);
    });

    it("#314 G4b: con fecha nueva cambia, renueva el sello y la bitácora guarda la URL de antes y la de después, sin la consulta", async () => {
      // Con un correo, un RUT y un token en la consulta (CONTRA O3): la tabla de
      // la bitácora no se borra, así que la consulta no entra.
      const nueva =
        "https://www.sercotec.cl/capital-semilla?email=ana.perez%40gmail.com&rut=12345678-9&token=eyJhbGciOiJIUzI1NiJ9.e30.x#seccion";
      const res = await pedir(`/funding/instruments/${instrumentoAlta}`, SID_ST_NUBLE, {
        method: "PATCH",
        body: JSON.stringify({ officialUrl: nueva, verifiedOn: "2026-09-06" }),
      });
      expect(res.status, await res.clone().text()).toBe(200);
      expect(await res.json()).toMatchObject({ officialUrl: nueva, verifiedOn: "2026-09-06" });

      const fila = await migrador.sinTenant<{ dia: string; verified_by: string }>(
        `SELECT verified_on::text AS dia, verified_by FROM funding_instrument WHERE id = $1`,
        [instrumentoAlta],
      );
      expect(fila.rows[0]).toEqual({ dia: "2026-09-06", verified_by: MARIA_VT_IDENTITY });

      const ultimoEvento = async () =>
        (
          await migrador.comoOrg<{ detail: Record<string, unknown> }>(
            ORG_ST_NUBLE,
            `SELECT detail FROM audit_event
              WHERE event_type = 'FundingInstrumentUpdated' AND subject_id = $1
              ORDER BY id DESC LIMIT 1`,
            [instrumentoAlta],
          )
        ).rows[0]?.detail;
      const detalle = await ultimoEvento();
      expect(detalle).toEqual({
        subjectId: instrumentoAlta,
        previousUrl: "https://www.sercotec.cl/capital-semilla",
        officialUrl: "https://www.sercotec.cl/capital-semilla",
      });
      expect(JSON.stringify(detalle)).not.toMatch(/%40|eyJ|rut=|#/);

      // Y corregir sólo la descripción no exige fecha ni repite las URL.
      const desc = await pedir(`/funding/instruments/${instrumentoAlta}`, SID_ST_NUBLE, {
        method: "PATCH",
        body: JSON.stringify({ description: "Subsidio para iniciar un negocio, versión 2026." }),
      });
      expect(desc.status, await desc.clone().text()).toBe(200);
      expect(await ultimoEvento()).toEqual({ subjectId: instrumentoAlta });

      // Se deja como estaba para las pruebas que siguen: con la fecha de HOY,
      // que se admite aunque el sello vigente sea de antes.
      const vuelta = await pedir(`/funding/instruments/${instrumentoAlta}`, SID_ST_NUBLE, {
        method: "PATCH",
        body: JSON.stringify({
          officialUrl: "https://www.sercotec.cl/capital-semilla",
          verifiedOn: await hoyEnLaBase(),
          description: "Subsidio para iniciar un negocio.",
        }),
      });
      expect(vuelta.status, await vuelta.clone().text()).toBe(200);
    });

    /*
     * CONTRA O1 (15-10-2026): el 400 se esquivaba mandando la fecha que ya
     * estaba, o una más vieja. El sello tiene que ser posterior al vigente o el
     * de hoy cuando cambia lo publicado, y no retrocede nunca.
     */
    it("#314 O1: la fecha de antes o una más vieja no renuevan el sello; la de hoy sí, aunque ya fuera de hoy", async () => {
      // Un sello vigente de antes de hoy, para que «la fecha de antes» no sea hoy.
      const vigente = "2026-09-06";
      await migrador.comoOrg(
        ORG_ST_NUBLE,
        `UPDATE funding_instrument SET verified_on = $2::date WHERE id = $1`,
        [instrumentoAlta, vigente],
      );
      for (const verifiedOn of [vigente, "2020-01-01"]) {
        const res = await pedir(`/funding/instruments/${instrumentoAlta}`, SID_ST_NUBLE, {
          method: "PATCH",
          body: JSON.stringify({ officialUrl: "https://www.sercotec.cl/otra", verifiedOn }),
        });
        expect(res.status, verifiedOn).toBe(400);
      }
      // Sin cambio de contenido tampoco retrocede.
      const atras = await pedir(`/funding/instruments/${instrumentoAlta}`, SID_ST_NUBLE, {
        method: "PATCH",
        body: JSON.stringify({ verifiedOn: "2020-01-01" }),
      });
      expect(atras.status).toBe(400);
      const fila = await migrador.sinTenant<{ official_url: string; dia: string }>(
        `SELECT official_url, verified_on::text AS dia FROM funding_instrument WHERE id = $1`,
        [instrumentoAlta],
      );
      expect(fila.rows[0]).toEqual({ official_url: "https://www.sercotec.cl/capital-semilla", dia: vigente });

      // Hoy vale; y con el vigente ya de hoy, hoy otra vez también.
      const hoy = await hoyEnLaBase();
      const mismoDia = await pedir(`/funding/instruments/${instrumentoAlta}`, SID_ST_NUBLE, {
        method: "PATCH",
        body: JSON.stringify({ officialUrl: "https://www.sercotec.cl/capital-semilla/", verifiedOn: hoy }),
      });
      expect(mismoDia.status, await mismoDia.clone().text()).toBe(200);
      const deVuelta = await pedir(`/funding/instruments/${instrumentoAlta}`, SID_ST_NUBLE, {
        method: "PATCH",
        body: JSON.stringify({ officialUrl: "https://www.sercotec.cl/capital-semilla", verifiedOn: hoy }),
      });
      expect(deVuelta.status).toBe(200);
    });

    /*
     * CONTRA R1 (15-10-2026): una URL que el alta admitía rompía la corrección
     * (400 que nombraba la clave y el evento) o daba 500 (U+0085, que la base
     * tiene por espacio y JavaScript no). Ahora hay una sola regla.
     */
    it("#314 R1: una URL con arroba en la ruta se da de alta, se corrige y queda en la bitácora", async () => {
      const alta = await pedir(`/funding/sources/${fuenteAlta}/instruments`, SID_ST_NUBLE, {
        method: "POST",
        body: JSON.stringify({
          name: "ALTA-TEST con arroba",
          officialUrl: "https://medium.com/@sercotec/fondo",
          verifiedOn: "2026-09-04",
        }),
      });
      expect(alta.status, await alta.clone().text()).toBe(201);
      const id = ((await alta.json()) as { id: string }).id;
      const res = await pedir(`/funding/instruments/${id}`, SID_ST_NUBLE, {
        method: "PATCH",
        body: JSON.stringify({ officialUrl: "https://www.youtube.com/@sercotec", verifiedOn: "2026-09-05" }),
      });
      expect(res.status, await res.clone().text()).toBe(200);
      const ev = await migrador.comoOrg<{ detail: Record<string, unknown> }>(
        ORG_ST_NUBLE,
        `SELECT detail FROM audit_event WHERE event_type = 'FundingInstrumentUpdated' AND subject_id = $1
          ORDER BY id DESC LIMIT 1`,
        [id],
      );
      expect(ev.rows[0]?.detail).toEqual({
        subjectId: id,
        previousUrl: "https://medium.com/@sercotec/fondo",
        officialUrl: "https://www.youtube.com/@sercotec",
      });
    });

    it("#314 R1: una URL ANTERIOR a la regla no impide corregir: en la bitácora va sólo su host", async () => {
      const id = (
        await migrador.sinTenant<{ id: string }>(
          `INSERT INTO funding_instrument (source_id, name, official_url, verified_on)
           VALUES ($1, 'ALTA-TEST con credencial vieja', 'https://ana:secreto@sercotec.cl/vieja', DATE '2026-09-04')
           RETURNING id`,
          [fuenteAlta],
        )
      ).rows[0]!.id;
      const res = await pedir(`/funding/instruments/${id}`, SID_ST_NUBLE, {
        method: "PATCH",
        body: JSON.stringify({ officialUrl: "https://www.sercotec.cl/nueva", verifiedOn: "2026-09-05" }),
      });
      expect(res.status, await res.clone().text()).toBe(200);
      const ev = await migrador.comoOrg<{ detail: Record<string, unknown> }>(
        ORG_ST_NUBLE,
        `SELECT detail FROM audit_event WHERE event_type = 'FundingInstrumentUpdated' AND subject_id = $1
          ORDER BY id DESC LIMIT 1`,
        [id],
      );
      expect(ev.rows[0]?.detail).toEqual({
        subjectId: id,
        previousUrl: "https://sercotec.cl",
        officialUrl: "https://www.sercotec.cl/nueva",
      });
    });

    it("#314 R1: caracteres invisibles, credencial o más de 2048 son 400 con mensaje del dominio, nunca 500", async () => {
      const malas = [
        "https://www.sercotec.cl/a\u0085b",
        "https://www.sercotec.cl/a\u200bb",
        "https://www.sercotec.cl/a\u00a0b",
        "https://www.sercotec.cl/a\u2028b",
        "https://ana@www.sercotec.cl/a",
        `https://www.sercotec.cl/${"a".repeat(2100)}`,
      ];
      for (const officialUrl of malas) {
        for (const [metodo, ruta] of [
          ["PATCH", `/funding/instruments/${instrumentoAlta}`],
          ["PATCH", `/funding/sources/${fuenteAlta}`],
          ["POST", `/funding/sources/${fuenteAlta}/instruments`],
        ] as const) {
          const res = await pedir(ruta, SID_ST_NUBLE, {
            method: metodo,
            body: JSON.stringify({ name: "ALTA-TEST invisible", officialUrl, verifiedOn: await hoyEnLaBase() }),
          });
          const cuerpo = await res.text();
          expect(res.status, `${metodo} ${ruta} ${JSON.stringify(officialUrl).slice(0, 40)}: ${cuerpo}`).toBe(400);
          expect(cuerpo).toMatch(/La dirección oficial/);
          expect(cuerpo).not.toMatch(/previousUrl|officialUrl|FundingInstrument|vocabulario|audit|CHECK/);
        }
      }
    });

    /*
     * CONTRA O2 (15-10-2026): el mismo hueco del sello en la fuente y en la
     * convocatoria.
     */
    it("#314 O2: la fuente y la convocatoria tampoco cambian lo publicado sin renovar el sello", async () => {
      const fuenteAntes = await migrador.sinTenant(
        `SELECT name, official_url, verified_on::text AS dia FROM funding_source WHERE id = $1`,
        [fuenteAlta],
      );
      const convAntes = await migrador.sinTenant(
        `SELECT name, official_url, closes_on::text AS cierra, verified_on::text AS dia FROM funding_call WHERE id = $1`,
        [convocatoriaAlta],
      );
      for (const [ruta, cuerpo] of [
        [`/funding/sources/${fuenteAlta}`, { officialUrl: "https://www.sercotec.cl/fuente-nueva" }],
        [`/funding/sources/${fuenteAlta}`, { officialUrl: "https://www.sercotec.cl/fuente-nueva", verifiedOn: "2020-01-01" }],
        [`/funding/calls/${convocatoriaAlta}`, { officialUrl: "https://www.sercotec.cl/c-nueva" }],
        [`/funding/calls/${convocatoriaAlta}`, { closesOn: "2026-11-30" }],
        [`/funding/calls/${convocatoriaAlta}`, { amountMax: 9000000 }],
      ] as const) {
        const res = await pedir(ruta, SID_ST_NUBLE, { method: "PATCH", body: JSON.stringify(cuerpo) });
        expect(res.status, `${ruta} ${JSON.stringify(cuerpo)}`).toBe(400);
      }
      expect(
        (
          await migrador.sinTenant(
            `SELECT name, official_url, verified_on::text AS dia FROM funding_source WHERE id = $1`,
            [fuenteAlta],
          )
        ).rows[0],
      ).toEqual(fuenteAntes.rows[0]);
      expect(
        (
          await migrador.sinTenant(
            `SELECT name, official_url, closes_on::text AS cierra, verified_on::text AS dia FROM funding_call WHERE id = $1`,
            [convocatoriaAlta],
          )
        ).rows[0],
      ).toEqual(convAntes.rows[0]);
    });

    it("y otras dos organizaciones ven EXACTAMENTE ese catálogo, no uno propio", async () => {
      const vistas: string[] = [];
      for (const sid of [SID_UNACH, SID_AGRICOLA]) {
        const filas = (await (await pedir("/funding/calls", sid)).json()) as {
          id: string;
          officialUrl: string;
          amountMax: number | null;
        }[];
        const mia = filas.find((f) => f.id === convocatoriaAlta);
        expect(mia, "el catálogo es común: quien no lo mantiene igualmente lo ve").toBeTruthy();
        vistas.push(JSON.stringify(mia));
      }
      expect(vistas[0], "dos organizaciones ven catálogos distintos").toBe(vistas[1]);
    });

    it("gestor_institucional y representante_empresarial reciben 403 en TODAS las altas", async () => {
      // El otro lado del control. Sin esto, un GRANT abierto se vería igual de
      // verde que uno cerrado.
      const rutas: [string, unknown][] = [
        [
          "/funding/sources",
          {
            name: "ALTA-TEST PROHIBIDA",
            kind: "privado",
            officialUrl: "https://x.cl",
            verifiedOn: "2026-09-04",
          },
        ],
        [
          `/funding/sources/${fuenteAlta}/instruments`,
          { name: "Instrumento prohibido", officialUrl: "https://x.cl", verifiedOn: "2026-09-04" },
        ],
        [
          `/funding/instruments/${instrumentoAlta}/calls`,
          { name: "Convocatoria prohibida", officialUrl: "https://x.cl", verifiedOn: "2026-09-04" },
        ],
      ];
      for (const sid of [SID_UNACH, SID_AGRICOLA]) {
        for (const [ruta, cuerpo] of rutas) {
          const res = await pedir(ruta, sid, { method: "POST", body: JSON.stringify(cuerpo) });
          expect(res.status, `${sid} pudo escribir en ${ruta}`).toBe(403);
          const e = (await res.json()) as { error: { code: string; message: string } };
          expect(e.error.code).toBe("VT_AUTH_FORBIDDEN");
          expect(e.error.message, "el 403 tiene que decir de quién es el catálogo").toMatch(
            /catálogo|Secretaría|regional/i,
          );
        }
        // Y la edición, que es la otra puerta.
        const patch = await pedir(`/funding/calls/${convocatoriaAlta}`, sid, {
          method: "PATCH",
          body: JSON.stringify({ closesOn: "2027-01-01" }),
        });
        expect(patch.status, "la edición quedó abierta aunque el alta no").toBe(403);
      }

      // Nada de lo rechazado llegó a la base.
      const cuenta = (
        await migrador.sinTenant(`SELECT count(*)::int AS n FROM funding_source WHERE name = $1`, [
          "ALTA-TEST PROHIBIDA",
        ])
      ).rows[0] as { n: number };
      expect(cuenta.n, "el 403 respondió pero la fila entró igual").toBe(0);
    });

    /*
     * #342 — EL ROL SOLO NO BASTA. Medido en navegador el 07-10-2026: con
     * `gestor_regional` en una organización que no es la Secretaría Técnica,
     * `POST /funding/sources` respondía 201 y la fuente la leían todas las
     * demás. `gestor_regional` es también el rol de un organismo del Estado
     * (I-3); mantener el catálogo exige además que la organización del contexto
     * sea `operador`.
     *
     * Es el MISMO rol que SID_ST_NUBLE, que arriba recibe 201 en estas mismas
     * rutas: lo único que cambia es el tipo de la organización. Se recorren las
     * SEIS escrituras, no sólo el alta de fuentes.
     */
    it("#342: gestor_regional de una organización que NO es la Secretaría Técnica recibe 403 en las seis escrituras", async () => {
      // La premisa: la sesión vale, el rol es el mismo que mantiene el catálogo,
      // y lo que difiere es el tipo. Sin esto, un 403 por otra causa pasaría.
      const sesion = (await (await pedir("/session", SID_ESTADO)).json()) as {
        activeContext: { role: string; organizationKind: string } | null;
      };
      expect(sesion.activeContext).toMatchObject({ role: "gestor_regional", organizationKind: "estado" });
      const enLaSecretaria = (await (await pedir("/session", SID_ST_NUBLE)).json()) as {
        activeContext: { role: string; organizationKind: string } | null;
      };
      expect(enLaSecretaria.activeContext).toMatchObject({ role: "gestor_regional", organizationKind: "operador" });

      const antes = (
        await migrador.sinTenant(
          `SELECT (SELECT count(*) FROM funding_source)::int AS fuentes,
                  (SELECT count(*) FROM funding_instrument)::int AS instrumentos,
                  (SELECT count(*) FROM funding_call)::int AS convocatorias,
                  (SELECT md5(string_agg(c.id::text || coalesce(c.closes_on::text, '') || c.verified_on::text, ','
                                         ORDER BY c.id)) FROM funding_call c) AS huella`,
        )
      ).rows[0];

      const escrituras: [string, string, unknown][] = [
        ["POST", "/funding/sources", { name: "ALTA-TEST DEL ESTADO", kind: "estado", officialUrl: "https://x.cl", verifiedOn: "2026-09-04" }],
        ["POST", `/funding/sources/${fuenteAlta}/instruments`, { name: "Instrumento del Estado", officialUrl: "https://x.cl", verifiedOn: "2026-09-04" }],
        ["POST", `/funding/instruments/${instrumentoAlta}/calls`, { name: "Convocatoria del Estado", officialUrl: "https://x.cl", verifiedOn: "2026-09-04" }],
        ["PATCH", `/funding/sources/${fuenteAlta}`, { officialUrl: "https://cambiada.cl" }],
        ["PATCH", `/funding/instruments/${instrumentoAlta}`, { officialUrl: "https://cambiada.cl" }],
        ["PATCH", `/funding/calls/${convocatoriaAlta}`, { closesOn: "2027-01-01" }],
      ];
      for (const [metodo, ruta, cuerpo] of escrituras) {
        const res = await pedir(ruta, SID_ESTADO, { method: metodo, body: JSON.stringify(cuerpo) });
        expect(res.status, `${metodo} ${ruta}`).toBe(403);
        const e = (await res.json()) as { error: { code: string; message: string } };
        expect(e.error.code).toBe("VT_AUTH_FORBIDDEN");
        // Qué pasó y de quién es: sin ids de rol ni de tipo.
        expect(e.error.message).toMatch(/lo mantiene la Secretaría Técnica regional/);
        expect(e.error.message).toMatch(/Tu organización lo consulta y postula, no lo edita/);
        expect(e.error.message).not.toMatch(/[a-z]_[a-z]/);
      }

      // Nada de lo rechazado llegó a la base, ni como alta ni como edición.
      const despues = (
        await migrador.sinTenant(
          `SELECT (SELECT count(*) FROM funding_source)::int AS fuentes,
                  (SELECT count(*) FROM funding_instrument)::int AS instrumentos,
                  (SELECT count(*) FROM funding_call)::int AS convocatorias,
                  (SELECT md5(string_agg(c.id::text || coalesce(c.closes_on::text, '') || c.verified_on::text, ','
                                         ORDER BY c.id)) FROM funding_call c) AS huella`,
        )
      ).rows[0];
      expect(despues).toEqual(antes);
      // Y leerlo sigue pudiendo, como cualquier organización.
      expect((await pedir("/funding/sources", SID_ESTADO)).status).toBe(200);
    });

    /*
     * LA SEGUNDA BARRERA (ADR-042, migración 0088). Lo de arriba lo decide el
     * servicio; esto es lo que pasa si el servicio fallara. Se escribe con la
     * MISMA conexión que usa el API —el pool del runtime— y con el inquilino
     * que `withTenantContext` fijaría para cada organización, sin pasar por
     * `exigirQuienMantieneElCatalogo`.
     *
     * Un INSERT rechazado por la política es un error; un UPDATE no: no
     * encuentra la fila y afecta a cero. Por eso se afirman las dos formas.
     */
    it("#342: y la BASE lo rechaza igual aunque el servicio fallara: el catálogo sólo se escribe con el inquilino de la Secretaría Técnica", async () => {
      const escribir = (organizationId: string, sql: string, valores: unknown[]) =>
        withTx((tx) =>
          withTenantContext(tx, { organizationId } as RequestContext, (t) => t.query(sql, valores)),
        ).then(
          (filas) => ({ filas: (filas as unknown[]).length, rechazo: null as string | null }),
          (e: unknown) => ({ filas: 0, rechazo: `${(e as { code?: string }).code}: ${(e as Error).message}` }),
        );
      const ALTA = `INSERT INTO funding_source (name, kind, official_url, verified_on)
                    VALUES ($1, 'estado', 'https://x.cl', CURRENT_DATE) RETURNING id`;
      const CAMBIO = `UPDATE funding_source SET official_url = 'https://cambiada.cl' WHERE id = $1 RETURNING id`;

      for (const [organizacion, quien] of [
        [ORG_ESTADO, "un organismo del Estado"],
        [ORG_UNACH, "una universidad"],
        [ORG_AGRICOLA_LAS_VEGAS, "una empresa"],
      ] as const) {
        const alta = await escribir(organizacion, ALTA, [`ALTA-TEST BASE ${quien}`]);
        // Sin la 0088 no hay rechazo (null) y la fila entra: se dice con todas las letras.
        expect(alta.rechazo ?? `la base ACEPTÓ el alta con el inquilino de ${quien}`).toMatch(
          /^42501: new row violates row-level security policy for table "funding_source"/,
        );
        const cambio = await escribir(organizacion, CAMBIO, [fuenteAlta]);
        expect(cambio, `con el inquilino de ${quien}`).toEqual({ filas: 0, rechazo: null });
      }

      // El lado que debe pasar, por la misma vía: sin él, un rechazo por
      // cualquier otra causa (permisos, una errata) pasaría por la barrera.
      const alta = await escribir(ORG_ST_NUBLE, ALTA, ["ALTA-TEST BASE Secretaría Técnica"]);
      expect(alta).toEqual({ filas: 1, rechazo: null });
      const cambio = await escribir(
        ORG_ST_NUBLE,
        `UPDATE funding_source SET verified_on = CURRENT_DATE WHERE id = $1 RETURNING id`,
        [fuenteAlta],
      );
      expect(cambio).toEqual({ filas: 1, rechazo: null });

      const quedaron = await migrador.sinTenant<{ name: string; official_url: string }>(
        `SELECT name, official_url FROM funding_source WHERE name LIKE 'ALTA-TEST BASE %' OR id = $1 ORDER BY name`,
        [fuenteAlta],
      );
      expect(quedaron.rows.map((f) => f.name).filter((n) => n.startsWith("ALTA-TEST BASE"))).toEqual([
        "ALTA-TEST BASE Secretaría Técnica",
      ]);
      expect(quedaron.rows.every((f) => f.official_url !== "https://cambiada.cl")).toBe(true);
    });

    it("gestor_regional corrige el cierre y la fecha en que volvió a mirarlo", async () => {
      const res = await pedir(`/funding/calls/${convocatoriaAlta}`, SID_ST_NUBLE, {
        method: "PATCH",
        body: JSON.stringify({ closesOn: "2026-12-31", verifiedOn: "2026-09-05" }),
      });
      expect(res.status).toBe(200);
      const conv = (await res.json()) as { closesOn: string; verifiedOn: string };
      expect(conv.closesOn).toBe("2026-12-31");
      expect(conv.verifiedOn).toBe("2026-09-05");
    });

    it("una fecha de verificación en el FUTURO no se acepta, y la base tampoco", async () => {
      const manana = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
      const res = await pedir("/funding/sources", SID_ST_NUBLE, {
        method: "POST",
        body: JSON.stringify({
          name: "ALTA-TEST FUTURO",
          kind: "estado",
          officialUrl: "https://x.cl",
          verifiedOn: manana,
        }),
      });
      expect(res.status).toBe(400);
      expect(((await res.json()) as any).error.message).toMatch(/futuro|mañana|todavía/i);

      // Y aunque alguien borrara esa validación, el CHECK de 0023 lo pararía.
      await expect(
        migrador.sinTenant(
          `INSERT INTO funding_source (name, kind, official_url, verified_on)
           VALUES ('ALTA-TEST FUTURO SQL', 'estado', 'https://x.cl', CURRENT_DATE + 1)`,
        ),
        "nadie comprobó mañana",
      ).rejects.toThrow(/verificacion_no_futura|check constraint/i);
    });

    it("dos aperturas con el mismo nombre bajo el mismo instrumento: 409, no un duplicado mudo", async () => {
      const res = await pedir(`/funding/instruments/${instrumentoAlta}/calls`, SID_ST_NUBLE, {
        method: "POST",
        body: JSON.stringify({
          name: "Capital Semilla 2026",
          officialUrl: "https://www.sercotec.cl/capital-semilla/2026",
          verifiedOn: "2026-09-04",
        }),
      });
      expect(res.status).toBe(409);
    });

    it("#277: un nombre por debajo de MIN_NOMBRE_FINANCIAMIENTO es 400 y dice el mínimo; no escribe nada", async () => {
      const corto = "Z".repeat(MIN_NOMBRE_FINANCIAMIENTO - 1);
      const res = await pedir("/funding/sources", SID_ST_NUBLE, {
        method: "POST",
        body: JSON.stringify({
          name: `  ${corto}  `,
          kind: "estado",
          officialUrl: "https://x.cl",
          verifiedOn: "2026-09-04",
        }),
      });
      expect(res.status, "los espacios no cuentan: se mide el texto recortado").toBe(400);
      expect(((await res.json()) as any).error.message).toContain(
        `al menos ${MIN_NOMBRE_FINANCIAMIENTO} caracteres`,
      );
      const cuenta = (
        await migrador.sinTenant(`SELECT count(*)::int AS n FROM funding_source WHERE name = $1`, [
          corto,
        ])
      ).rows[0] as { n: number };
      expect(cuenta.n).toBe(0);
    });
  });

  it("#277: el ítem de checklist mide contra MIN_ETIQUETA_ITEM_POSTULACION, a los dos lados del mínimo", async () => {
    const app1 = (await (
      await pedir(`/funding/calls/${convocatoria}/applications`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({ title: "Postulación con mínimo de ítem" }),
      })
    ).json()) as Postulacion;

    const corto = await pedir(`/funding/applications/${app1.id}/items`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ label: "x".repeat(MIN_ETIQUETA_ITEM_POSTULACION - 1) }),
    });
    expect(corto.status).toBe(400);
    expect(((await corto.json()) as any).error.message).toContain(
      `al menos ${MIN_ETIQUETA_ITEM_POSTULACION} caracteres`,
    );

    const justo = await pedir(`/funding/applications/${app1.id}/items`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ label: "x".repeat(MIN_ETIQUETA_ITEM_POSTULACION) }),
    });
    expect(justo.status, "en el mínimo exacto el API y el CHECK de 0018 aceptan").toBe(201);
  });

  // ========================================================================
  // Defectos confirmados que este ciclo cierra.
  // ========================================================================
  it("marcar un ítem que no existe responde 404, no 500", async () => {
    const post = await pedir(`/funding/calls/${convocatoria}/applications`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ title: "Postulación con checklist" }),
    });
    const app1 = (await post.json()) as Postulacion;

    const inexistente = "00000000-0000-4000-8000-0000000000ff";
    const res = await pedir(`/funding/applications/${app1.id}/items/${inexistente}`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({ done: true }),
    });
    expect(res.status, "un ítem inexistente no es un fallo del servidor").toBe(404);
    expect(((await res.json()) as any).error.code).toBe("VT_NOT_FOUND");

    // El lado que SÍ tiene que pasar: un ítem real se marca.
    const item = (await (
      await pedir(`/funding/applications/${app1.id}/items`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({ label: "Carta de compromiso" }),
      })
    ).json()) as { id: string };
    const ok = await pedir(`/funding/applications/${app1.id}/items/${item.id}`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({ done: true }),
    });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { done: boolean }).done).toBe(true);
  });

  it("RF-013: lo que se escribe como parte se puede LEER", async () => {
    const app1 = (await (
      await pedir(`/funding/calls/${convocatoria}/applications`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({ title: "Postulación con partes" }),
      })
    ).json()) as Postulacion;

    const alta = await pedir(`/funding/applications/${app1.id}/parties`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ organizationId: ORG_AGRICOLA_LAS_VEGAS, role: "asesor" }),
    });
    expect(alta.status).toBe(201);

    const res = await pedir(`/funding/applications/${app1.id}/parties`, SID_UNACH);
    expect(res.status, "sin lectura, RF-013 no se puede satisfacer").toBe(200);
    const partes = (await res.json()) as {
      organizationId: string;
      organizationName: string | null;
      role: string;
    }[];
    expect(partes.length).toBe(1);
    expect(partes[0]!.role).toBe("asesor");
    expect(partes[0]!.organizationId).toBe(ORG_AGRICOLA_LAS_VEGAS);
    expect(partes[0]!.organizationName, "un uuid no le dice a nadie quién es").toMatch(/Agrícola/);

    // El otro lado: la postulación de otra organización no entrega sus partes.
    expect((await pedir(`/funding/applications/${app1.id}/parties`, SID_AGRICOLA)).status).toBe(
      404,
    );

    /*
     * Y lo que se escribió como parte se puede QUITAR (#312): hasta el
     * 05-10-2026 ninguna suite pedía este DELETE con éxito. Responde 204 sin
     * cuerpo —el contrato no declara ninguno—, así que no hay forma que
     * comparar: lo que se afirma es el efecto. Desde otra organización es el
     * mismo 404, y no borra.
     */
    const ruta = `/funding/applications/${app1.id}/parties/${ORG_AGRICOLA_LAS_VEGAS}/asesor`;
    expect((await pedir(ruta, SID_AGRICOLA, { method: "DELETE" })).status).toBe(404);
    expect(
      ((await (await pedir(`/funding/applications/${app1.id}/parties`, SID_UNACH)).json()) as unknown[])
        .length,
      "el 404 de la organización ajena no puede haber borrado nada",
    ).toBe(1);

    const quitada = await pedir(ruta, SID_UNACH, { method: "DELETE" });
    expect(quitada.status).toBe(204);
    expect(await quitada.text()).toBe("");
    expect(
      ((await (await pedir(`/funding/applications/${app1.id}/parties`, SID_UNACH)).json()) as unknown[])
        .length,
    ).toBe(0);
    // Quitar lo que ya no está no es un éxito silencioso.
    expect((await pedir(ruta, SID_UNACH, { method: "DELETE" })).status).toBe(404);
  });

  it("las fechas viajan como día de calendario, no como instante", async () => {
    // `date` en PostgreSQL es un día. Serializado como Date de JS se convierte en
    // un instante UTC, y un navegador al oeste del API lo pinta un día antes.
    const app1 = (await (
      await pedir(`/funding/calls/${convocatoria}/applications`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({ title: "Postulación fechada" }),
      })
    ).json()) as Postulacion;

    const presentada = (await (
      await pedir(`/funding/applications/${app1.id}/actions/submit`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({ submittedOn: "2026-09-01", reference: "FOLIO-FECHA" }),
      })
    ).json()) as Postulacion & { submittedOn: string };
    expect(presentada.submittedOn, "se entregó el 1, no el 31 de agosto").toBe("2026-09-01");

    const cerrada = (await (
      await pedir(`/funding/applications/${app1.id}/actions/record-result`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({
          result: "no_adjudicado",
          sourceUrl: "https://www.corfo.cl/resultados/x",
          verifiedOn: "2026-09-04",
        }),
      })
    ).json()) as Postulacion & { resultVerifiedOn: string };
    expect(cerrada.resultVerifiedOn).toBe("2026-09-04");

    const listada = (
      (await (await pedir(`/funding/applications`, SID_UNACH)).json()) as (Postulacion & {
        submittedOn: string;
      })[]
    ).find((a) => a.id === app1.id)!;
    expect(listada.submittedOn, "la lista y el detalle no coinciden").toBe("2026-09-01");

    const conv = (
      (await (await pedir("/funding/calls", SID_UNACH)).json()) as {
        id: string;
        verifiedOn: string;
      }[]
    ).find((c) => c.id === convocatoria)!;
    expect(conv.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  // ========================================================================
  // RF-009, la mitad de DOCUMENTOS. `funding_application_item.file_id` existe
  // desde 0018 y no lo escribía ni lo leía nadie: la checklist decía qué
  // faltaba y el papel que la satisface no se podía adjuntar.
  //
  // Lo que aquí se mide y no se puede medir con un doble:
  //   - que el CHECK de `file_asset` admite el sujeto nuevo Y SIGUE rechazando
  //     uno inventado (0033), atacando la tabla directamente;
  //   - que dos postulaciones de la MISMA universidad no se ven los documentos.
  //     RLS no las separa —su política sólo compara organization_id—; lo hace el
  //     AND sobre el identificador, y eso sólo se prueba con dos filas reales.
  // ========================================================================
  describe("RF-009: los documentos de la checklist", () => {
    /** Una postulación nueva con un ítem, que es el par que piden todas. */
    const conItem = async (titulo: string, etiqueta = "Carta de compromiso") => {
      const postulacion = (await (
        await pedir(`/funding/calls/${convocatoria}/applications`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({ title: titulo }),
        })
      ).json()) as Postulacion;
      const item = (await (
        await pedir(`/funding/applications/${postulacion.id}/items`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({ label: etiqueta }),
        })
      ).json()) as { id: string };
      return { postulacion, item };
    };

    /**
     * Un PDF de prueba EMPIEZA como un PDF — desde el 07-09-2026.
     *
     * Estos fixtures mandaban texto plano diciendo que era un PDF, y eso pasaba
     * porque nadie miraba el contenido. Ahora se mira (VT-INT-SEC-001, cableado
     * en las tres puertas de subida) y un texto que dice ser PDF se rechaza, con
     * razón. Se le antepone la firma real; el resto del cuerpo sigue siendo el
     * texto que cada prueba quiera comprobar de vuelta.
     *
     * Sólo para `application/pdf`: los demás tipos de esta suite —o no tienen
     * firma, como el texto, o se mandan precisamente para que los rechacen—.
     */
    const CABECERA_PDF = "%PDF-1.7" + String.fromCharCode(10);
    const comoLlegaAlServidor = (mime: string, texto: string) =>
      mime === "application/pdf" && texto !== "" ? CABECERA_PDF + texto : texto;

    const subir = (
      appId: string,
      itemId: string,
      sid: string,
      cuerpo: { fileName: string; mimeType: string; texto: string },
    ) =>
      pedir(`/funding/applications/${appId}/items/${itemId}/document`, sid, {
        method: "POST",
        body: JSON.stringify({
          fileName: cuerpo.fileName,
          mimeType: cuerpo.mimeType,
          contentBase64: Buffer.from(
            comoLlegaAlServidor(cuerpo.mimeType, cuerpo.texto),
          ).toString("base64"),
        }),
      });

    it("se adjunta el documento que el ítem pide y se descarga de vuelta", async () => {
      const { postulacion, item } = await conItem("Postulación con papeles");

      const antes = await pedir(
        `/funding/applications/${postulacion.id}/items/${item.id}/document`,
        SID_UNACH,
      );
      expect(antes.status, "sin adjuntar no hay nada que descargar").toBe(404);

      const res = await subir(postulacion.id, item.id, SID_UNACH, {
        fileName: "carta-de-compromiso.pdf",
        mimeType: "application/pdf",
        texto: "Compromiso de la empresa.",
      });
      expect(res.status, await res.clone().text()).toBe(201);
      const meta = (await res.json()) as {
        id: string;
        fileName: string;
        mimeType: string;
        sizeBytes: number;
      };
      expect(meta.fileName).toBe("carta-de-compromiso.pdf");
      // Contra lo que se envió, no contra un número escrito a mano: el cuerpo
      // ahora lleva la firma del PDF delante, y un literal aquí sólo diría en
      // qué versión del fixture se escribió.
      expect(meta.sizeBytes).toBe(
        Buffer.byteLength(comoLlegaAlServidor("application/pdf", "Compromiso de la empresa.")),
      );

      const bytes = await pedir(
        `/funding/applications/${postulacion.id}/items/${item.id}/document`,
        SID_UNACH,
      );
      expect(bytes.status).toBe(200);
      expect(await bytes.text()).toBe(
        comoLlegaAlServidor("application/pdf", "Compromiso de la empresa."),
      );
      expect(bytes.headers.get("content-disposition")).toContain("carta-de-compromiso.pdf");
      expect(
        bytes.headers.get("x-content-type-options"),
        "el mime lo declaró quien subió: sin nosniff el navegador puede adivinar otro",
      ).toBe("nosniff");
    });

    it("el listado dice cuál ítem tiene documento y cuál no", async () => {
      const { postulacion, item } = await conItem("Postulación mixta", "Inicio de actividades");
      const sinPapel = (await (
        await pedir(`/funding/applications/${postulacion.id}/items`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({ label: "Cotización del proveedor" }),
        })
      ).json()) as { id: string };

      await subir(postulacion.id, item.id, SID_UNACH, {
        fileName: "e-rut.pdf",
        mimeType: "application/pdf",
        texto: "Inicio de actividades.",
      });

      const items = (await (
        await pedir(`/funding/applications/${postulacion.id}/items`, SID_UNACH)
      ).json()) as {
        id: string;
        document: { id: string; fileName: string; sizeBytes: number } | null;
      }[];

      const con = items.find((i) => i.id === item.id)!;
      const sin = items.find((i) => i.id === sinPapel.id)!;
      expect(con.document, "el ítem con documento sale sin él").not.toBeNull();
      expect(con.document!.fileName).toBe("e-rut.pdf");
      expect(con.document!.sizeBytes).toBe(
        Buffer.byteLength(comoLlegaAlServidor("application/pdf", "Inicio de actividades.")),
      );
      expect(sin.document, "un ítem sin documento no puede parecer que lo tiene").toBeNull();
    });

    it("adjuntar NO marca el ítem: sigue contando como pendiente", async () => {
      // El ítem lo marca una persona que miró el archivo. Que el archivo esté
      // subido no dice que sirva —puede ser el borrador, o el año equivocado—, y
      // dar por reunido un requisito que nadie revisó es lo que hace que una
      // postulación se presente incompleta.
      const { postulacion, item } = await conItem("Postulación con papel sin revisar");
      await subir(postulacion.id, item.id, SID_UNACH, {
        fileName: "borrador.pdf",
        mimeType: "application/pdf",
        texto: "Borrador sin firmar.",
      });

      const items = (await (
        await pedir(`/funding/applications/${postulacion.id}/items`, SID_UNACH)
      ).json()) as { id: string; done: boolean; required: boolean; document: unknown }[];
      const fila = items.find((i) => i.id === item.id)!;
      expect(fila.document).not.toBeNull();
      expect(fila.done, "adjuntar no es cumplir").toBe(false);

      // El otro lado: marcarlo a mano SÍ lo cumple, y el documento sigue ahí.
      await pedir(`/funding/applications/${postulacion.id}/items/${item.id}`, SID_UNACH, {
        method: "PATCH",
        body: JSON.stringify({ done: true }),
      });
      const despues = (await (
        await pedir(`/funding/applications/${postulacion.id}/items`, SID_UNACH)
      ).json()) as { id: string; done: boolean; document: unknown }[];
      const marcada = despues.find((i) => i.id === item.id)!;
      expect(marcada.done).toBe(true);
      expect(marcada.document, "marcar no puede perder el documento").not.toBeNull();
    });

    it("y el camino que usa el navegador: multipart, no JSON", async () => {
      // La pantalla sube con FormData (`apiClient.postForm`). Probar sólo el
      // fallback JSON dejaría sin ejercitar el camino de producción: el
      // interceptor de multer, el nombre del campo `file` y el mime del
      // navegador.
      const { postulacion, item } = await conItem("Postulación desde el navegador");
      const form = new FormData();
      form.append(
        "file",
        new Blob(["Subido por multipart."], { type: "text/plain" }),
        "desde-el-navegador.txt",
      );
      // Sin `content-type`: lo pone `fetch` con el boundary. Fijarlo a
      // application/json —lo que hace `pedir`— rompe el parseo.
      const res = await fetch(
        `${baseUrl}/api/v1/funding/applications/${postulacion.id}/items/${item.id}/document`,
        { method: "POST", headers: { cookie: `vt_sid=${SID_UNACH}` }, body: form },
      );
      expect(res.status, await res.clone().text()).toBe(201);
      const meta = (await res.json()) as { fileName: string; mimeType: string };
      expect(meta.fileName).toBe("desde-el-navegador.txt");
      expect(meta.mimeType).toBe("text/plain");

      const bytes = await pedir(
        `/funding/applications/${postulacion.id}/items/${item.id}/document`,
        SID_UNACH,
      );
      expect(await bytes.text()).toBe("Subido por multipart.");
    });

    it("un tipo no admitido y un archivo vacío son 400, por los dos lados", async () => {
      const { postulacion, item } = await conItem("Postulación con basura");

      const ejecutable = await subir(postulacion.id, item.id, SID_UNACH, {
        fileName: "carta.exe",
        mimeType: "application/x-msdownload",
        texto: "MZ",
      });
      expect(ejecutable.status, "un .exe no es un documento de postulación").toBe(400);

      const vacio = await subir(postulacion.id, item.id, SID_UNACH, {
        fileName: "carta.pdf",
        mimeType: "application/pdf",
        texto: "",
      });
      expect(vacio.status, "un archivo de cero bytes se daría por custodiado").toBe(400);
      expect(((await vacio.json()) as { error: { code: string } }).error.code).toBe(
        "VT_VALIDATION_FAILED",
      );

      // El lado que SÍ tiene que pasar: mismo ítem, archivo legítimo.
      const bueno = await subir(postulacion.id, item.id, SID_UNACH, {
        fileName: "carta.pdf",
        mimeType: "application/pdf",
        texto: "Carta de verdad.",
      });
      expect(bueno.status, "la validación se pasó de estricta y no entra nada").toBe(201);

      // Y que ninguno de los dos rechazos dejó rastro: el ítem tiene UN
      // documento, el bueno. Un 400 que igual escribe la fila es peor que el 500.
      const items = (await (
        await pedir(`/funding/applications/${postulacion.id}/items`, SID_UNACH)
      ).json()) as { id: string; document: { fileName: string } | null }[];
      expect(items.find((i) => i.id === item.id)!.document!.fileName).toBe("carta.pdf");
    });

    it("una postulación AJENA responde 404 en subir, listar y descargar", async () => {
      // 404 y no 403: un 403 confirma que la postulación existe, que es
      // justamente lo que no tiene por qué saber otra organización.
      const { postulacion, item } = await conItem("Postulación privada");
      await subir(postulacion.id, item.id, SID_UNACH, {
        fileName: "privado.pdf",
        mimeType: "application/pdf",
        texto: "Sólo de UnACh.",
      });

      expect(
        (await pedir(`/funding/applications/${postulacion.id}/items`, SID_AGRICOLA)).status,
      ).toBe(404);
      expect(
        (
          await pedir(
            `/funding/applications/${postulacion.id}/items/${item.id}/document`,
            SID_AGRICOLA,
          )
        ).status,
      ).toBe(404);
      const colado = await subir(postulacion.id, item.id, SID_AGRICOLA, {
        fileName: "colado.pdf",
        mimeType: "application/pdf",
        texto: "No debería entrar.",
      });
      expect(colado.status).toBe(404);

      // Y con un archivo INVÁLIDO también 404, nunca 400. El orden importa: si
      // el servicio validara antes de comprobar de quién es la postulación, un
      // .exe contra una postulación ajena respondería «tipo no admitido», que
      // traducido es «esa postulación existe, prueba con un PDF». Saboteado el
      // 06-09-2026 invirtiendo esas dos líneas: sin esta comprobación la suite
      // entera se quedaba verde.
      const coladoInvalido = await subir(postulacion.id, item.id, SID_AGRICOLA, {
        fileName: "colado.exe",
        mimeType: "application/x-msdownload",
        texto: "MZ",
      });
      expect(
        coladoInvalido.status,
        "un 400 aquí confirma que la postulación ajena existe",
      ).toBe(404);

      // Y no entró: el documento sigue siendo el de UnACh.
      const bytes = await pedir(
        `/funding/applications/${postulacion.id}/items/${item.id}/document`,
        SID_UNACH,
      );
      expect(await bytes.text()).toBe(comoLlegaAlServidor("application/pdf", "Sólo de UnACh."));
    });

    it("un ítem de OTRA postulación de la MISMA organización también es 404", async () => {
      // Las dos son de UnACh: RLS no separa nada aquí, su política sólo compara
      // organization_id. Lo que las separa es el AND sobre application_id, y sin
      // él el id de un ítem valdría en cualquier postulación de la universidad.
      const a = await conItem("Postulación A", "Carta de A");
      const b = await conItem("Postulación B", "Carta de B");
      await subir(a.postulacion.id, a.item.id, SID_UNACH, {
        fileName: "de-a.pdf",
        mimeType: "application/pdf",
        texto: "Pertenece a la A.",
      });

      expect(
        (
          await pedir(
            `/funding/applications/${a.postulacion.id}/items/${a.item.id}/document`,
            SID_UNACH,
          )
        ).status,
      ).toBe(200);
      expect(
        (
          await pedir(
            `/funding/applications/${b.postulacion.id}/items/${a.item.id}/document`,
            SID_UNACH,
          )
        ).status,
        "el documento de la A se descargó por la ruta de la B",
      ).toBe(404);

      const colado = await subir(b.postulacion.id, a.item.id, SID_UNACH, {
        fileName: "cruzado.pdf",
        mimeType: "application/pdf",
        texto: "Ítem de la A por la ruta de la B.",
      });
      expect(colado.status, "se adjuntó a un ítem que no es de esa postulación").toBe(404);

      // Y el ítem de la A conserva SU documento, no el cruzado.
      const bytes = await pedir(
        `/funding/applications/${a.postulacion.id}/items/${a.item.id}/document`,
        SID_UNACH,
      );
      expect(await bytes.text()).toBe(comoLlegaAlServidor("application/pdf", "Pertenece a la A."));
    });

    it("el nombre del archivo NO entra en la auditoría (privacidad.md §2.2)", async () => {
      // `detail` es {ids, códigos, contadores}: prohibido el texto libre. Un
      // nombre de archivo lo pone quien sube y puede llevar PII —«RUT-12345678-9
      // de Juan Pérez.pdf»—, y audit_event es append-only: lo que entra no sale.
      const { postulacion, item } = await conItem("Postulación auditada");
      const res = await subir(postulacion.id, item.id, SID_UNACH, {
        fileName: "RUT-12345678-9-de-Juan-Perez.pdf",
        mimeType: "application/pdf",
        texto: "Cédula de identidad.",
      });
      const meta = (await res.json()) as { id: string };

      const eventos = await migrador.query(
        `SELECT detail::text AS d FROM audit_event
          WHERE subject_type = 'funding_application_item' AND subject_id = $1`,
        [item.id],
      );
      expect(eventos.rows.length, "adjuntar tiene que dejar evidencia").toBe(1);
      const detalle = String((eventos.rows[0] as { d: string }).d);
      expect(detalle, "el nombre del archivo se filtró a la auditoría").not.toContain("Juan");
      expect(detalle).not.toContain("12345678");
      expect(detalle).not.toContain(".pdf");
      // Y lo que SÍ tiene que estar, o la evidencia no sirve de nada.
      expect(detalle).toContain(meta.id);
      expect(detalle).toContain("application/pdf");
    });

    it("si `file_id` apunta al archivo de OTRA postulación, la descarga es 404", async () => {
      // El segundo cerrojo de la descarga: `AND subject_type/subject_id` sobre
      // `file_asset`. Con `file_id` bien puesto no se nota —el ítem ya se
      // comprobó—, y por eso quitarlo dejaba las 26 pruebas en verde. Se nota
      // cuando `file_id` miente, que es justo para lo que está.
      //
      // La corrupción se escribe a mano con el migrador: por el API no hay forma
      // de llegar aquí, y un cerrojo que no se puede poner rojo no es un
      // cerrojo. RLS no ayuda —las dos postulaciones son de UnACh—.
      const a = await conItem("Postulación con el original", "Carta de A");
      const b = await conItem("Postulación que apunta mal", "Carta de B");
      const doc = (await (
        await subir(a.postulacion.id, a.item.id, SID_UNACH, {
          fileName: "original-de-a.pdf",
          mimeType: "application/pdf",
          texto: "Documento privado de la postulación A.",
        })
      ).json()) as { id: string };

      await migrador.query(
        `UPDATE funding_application_item SET file_id = $2 WHERE id = $1`,
        [b.item.id, doc.id],
      );
      const apuntado = await migrador.query(
        `SELECT file_id FROM funding_application_item WHERE id = $1`,
        [b.item.id],
      );
      expect(
        String((apuntado.rows[0] as { file_id: string }).file_id),
        "la corrupción no se escribió: la prueba no probaría nada",
      ).toBe(doc.id);

      const res = await pedir(
        `/funding/applications/${b.postulacion.id}/items/${b.item.id}/document`,
        SID_UNACH,
      );
      expect(res.status, "el documento de la A salió por el ítem de la B").toBe(404);
      expect(await res.text()).not.toContain("privado de la postulación A");
    });

    it("el CHECK del motor admite el sujeto nuevo y sigue rechazando uno inventado", async () => {
      // Atacando la tabla directamente: si alguien borrara la validación del
      // servicio, esto seguiría siendo verdad. 0033 amplió el CHECK de 0016/0017;
      // lo que no puede haber hecho es dejarlo pasar todo.
      const { item } = await conItem("Postulación contra el motor");
      const insertar = (sujeto: string) =>
        migrador.query(
          `INSERT INTO file_asset
             (organization_id, need_id, subject_type, subject_id, uploaded_by,
              file_name, mime_type, size_bytes, content)
           VALUES ($1, NULL, $2, $3, $4, 'directo.txt', 'text/plain', 3, '\\x616263'::bytea)
           RETURNING id`,
          [ORG_UNACH, sujeto, item.id, MARIA_VT_IDENTITY],
        );

      const admitido = await insertar("funding_application_item");
      expect(admitido.rows.length, "0033 no amplió el CHECK").toBe(1);

      await expect(
        insertar("funding_item"),
        "el CHECK se amplió de más y ya admite cualquier cosa",
      ).rejects.toThrow(/file_asset_subject_type_check|violates check constraint/i);
    });
  });

  it("el listado de convocatorias dice CUANTAS hay, no solo las que caben", async () => {
    /*
     * Este endpoint IGNORABA el `limit` que el frontend ya le mandaba via
     * `conTope`: la pantalla creia estar acotando y no lo estaba. Medido el
     * 12-09-2026 sobre los siete servicios que mandan tope: cinco no lo leian.
     *
     * QUE PRUEBA ESTO Y QUE NO. Prueba que el tope se respeta y que la cabecera
     * viaja: antes del cambio no existia, `Number(null)` es NaN y la comparacion
     * falla. NO prueba que el total sea mayor que la pagina, porque eso exigiria
     * sembrar filas y cada modulo las crea distinto; lo que si se afirma es que
     * el total nunca es MENOR que lo devuelto, que es la mentira que importa.
     */
    const res = await pedir("/funding/calls?limit=1", SID_UNACH);
    expect(res.status).toBe(200);
    const cuerpo = (await res.json()) as unknown[];
    expect(cuerpo.length, "el limite pedido manda sobre el cuerpo").toBeLessThanOrEqual(1);
    const total = Number(res.headers.get("X-Total-Count"));
    expect(Number.isFinite(total), "falta X-Total-Count: la lista corta en silencio").toBe(true);
    expect(total, "el total dice menos de lo que devuelve").toBeGreaterThanOrEqual(cuerpo.length);
    expect(res.headers.get("X-Limit")).toBe("1");
  });
});
