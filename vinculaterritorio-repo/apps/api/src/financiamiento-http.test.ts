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
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { AppModule } from "./app.module";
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

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);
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
});
