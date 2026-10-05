/**
 * M07 de punta a punta con PostgreSQL real y TRES organizaciones.
 *
 * Hacen falta tres, y no dos, porque RF-009 no dice «aisla por tenant»: dice que
 * una postulación la ven exactamente DOS partes. Con dos organizaciones no se
 * puede distinguir «la ve quien debe» de «la ve todo el mundo».
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { MIN_MOTIVO_DESCARTE_POSTULACION, MIN_NOTA_CIERRE_PRACTICA, MIN_RESUMEN_SEGUIMIENTO } from "@vt/contracts";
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
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000f101"; // publica
const SID_UNACH = "5f000000-0000-4000-8000-00000000f102"; // registra a la postulante
const SID_TERCERA = "5f000000-0000-4000-8000-00000000f103"; // ni una cosa ni la otra

interface Oportunidad {
  id: string;
  status: string;
  applicationsCloseOn: string | null;
}
interface Postulacion {
  id: string;
  status: string;
  applicantName: string | null;
  rejectedReason: string | null;
}

const enDias = (n: number) => {
  const d = new Date();
  /*
   * setUTCDate y no setDate, y no es un detalle de estilo.
   *
   * La línea de abajo formatea en UTC (`toISOString`). Haciendo la aritmética en
   * hora LOCAL y el formato en UTC, los dos marcos se cruzan: medido el
   * 06-09-2026 a las 20:04 en UTC-3, `enDias(-1)` devolvía "2026-09-06" —el
   * MISMO día que `hoy()` en el servicio— así que un plazo «de ayer» no cerraba
   * y la prueba del plazo vencido recibía 201 en vez de 409.
   *
   * No era un defecto del producto: el servicio compara bien. Era esta función,
   * y sólo falla dentro de una ventana horaria, que es la peor forma de fallar
   * —pasa toda la mañana y se rompe de noche—.
   */
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

describe("M07: prácticas por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  // Con el tenant puesto en la organización que PUBLICA. ADR-043: vt_migrator
  // es dueño de estas tablas pero no es superusuario y FORCE ROW LEVEL SECURITY
  // le aplica igual, así que sin `vt.organization_id` el SELECT del sello
  // devuelve cero filas, el UPDATE del plazo no alcanza ninguna y el DELETE de
  // limpieza deja el archivo en rojo con los tests en verde.
  let migrador: MigradorConTenant;
  let oportunidad = "";
  let persona = "";
  let tercera = "";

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
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, URL_MIGRADOR);

    /*
     * La tercera organización: cualquiera que no sea ninguna de las dos partes,
     * pero con una membresía VIGENTE y elegida de forma determinista.
     *
     * Las dos condiciones se añadieron el 08-09-2026 porque faltaban las dos, y
     * su ausencia hacía que esta prueba dependiera del orden FÍSICO de las filas:
     *
     *   · sin `status = 'active'` podía tocarle `…013`, que es la membresía
     *     REVOCADA de Andes SpA del corpus. La sesión que se acuña con ella no
     *     tiene contexto vivo —la proyección de `session.store.ts` lo anula—, y
     *     la petición devuelve 403 en vez de una lista vacía. La afirmación
     *     entonces no falla diciendo «se ve una postulación ajena»: falla con
     *     `expected undefined to be +0`, porque el cuerpo no es un array.
     *   · sin `ORDER BY` no hay orden garantizado, y `LIMIT 1` devuelve lo que el
     *     motor tenga a mano.
     *
     * Pasaba por suerte. Lo destapó una escritura nueva sobre `membership` —la
     * memoria del último contexto, B-04— que reescribió dos filas y las empujó
     * al final del montón, ascendiendo la revocada al primer puesto.
     *
     * Lo que esta prueba quiere de esa organización es poder MIRAR y no ver
     * nada; para eso su sesión tiene que ser utilizable.
     */
    const t = (
      await migrador.leerEnCadaOrganizacion<{ membership_id: string }>(
        // Se busca justo una organización que NO es el tenant por defecto.
        // Desde la 0075 (#263) `membership` no se lee sin autoridad, así que
        // se pregunta a cada organización con su inquilino y se ordena aquí.
        `SELECT m.id AS membership_id, m.organization_id, m.vt_identity_id
           FROM membership m
          WHERE m.organization_id NOT IN ($1, $2)
            AND m.status = 'active'
            AND m.valid_from <= now()
            AND (m.valid_until IS NULL OR m.valid_until > now())
          ORDER BY m.id
          LIMIT 1`,
        [ORG_UNACH, ORG_AGRICOLA_LAS_VEGAS],
      )
    ).sort((a, b) => a.membership_id.localeCompare(b.membership_id))[0] as
      | { membership_id: string; organization_id: string; vt_identity_id: string }
      | undefined;
    expect(t, "no hay ninguna membresía vigente en una tercera organización").toBeTruthy();
    tercera = t!.organization_id;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_AGRICOLA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });
    await svc.registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_TERCERA, {
      identityId: t!.vt_identity_id,
      organizationId: t!.organization_id,
      membershipId: t!.membership_id,
    });

    // `person` tampoco lleva RLS.
    const p = (await migrador.sinTenant(`SELECT id FROM person LIMIT 1`)).rows[0] as {
      id: string;
    };
    persona = p.id;
  });

  afterAll(async () => {
    // EN ORDEN DE DEPENDENCIA, y no de golpe. Borrar la oportunidad cascadea a
    // la postulación, pero `internship_assignment` la referencia con una clave
    // foránea compuesta SIN cascada —a propósito: una asignación real no debe
    // desaparecer porque alguien borre la oferta que la originó—. La primera
    // versión de esta limpieza fallaba en el teardown, con los seis tests en
    // verde y el archivo en rojo. Es exactamente el patrón que ya mordió a
    // documents.test.ts en este repositorio.
    await migrador.query(
      `DELETE FROM internship_checkpoint WHERE assignment_id IN (
         SELECT s.id FROM internship_assignment s
           JOIN internship_application a ON a.id = s.application_id
           JOIN internship_opportunity o ON o.id = a.opportunity_id
          WHERE o.organization_id = $1)`,
      [ORG_AGRICOLA_LAS_VEGAS],
    );
    await migrador.query(
      `DELETE FROM internship_assignment WHERE application_id IN (
         SELECT a.id FROM internship_application a
           JOIN internship_opportunity o ON o.id = a.opportunity_id
          WHERE o.organization_id = $1)`,
      [ORG_AGRICOLA_LAS_VEGAS],
    );
    await migrador.query(`DELETE FROM internship_opportunity WHERE organization_id = $1`, [
      ORG_AGRICOLA_LAS_VEGAS,
    ]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("#280: descartar con un motivo corto es 400 y dice el mínimo", async () => {
    // El motivo se valida antes de buscar la postulación: basta un id con forma.
    const res = await pedir(
      "/internships/applications/00000000-0000-4000-8000-0000000028a0/actions/discard",
      SID_AGRICOLA,
      {
        method: "POST",
        body: JSON.stringify({ reason: `  ${"x".repeat(MIN_MOTIVO_DESCARTE_POSTULACION - 1)}  ` }),
      },
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { message: string } }).error.message).toContain(
      `al menos ${MIN_MOTIVO_DESCARTE_POSTULACION} caracteres`,
    );
  });

  it("una oportunidad nace en borrador y no se publica sin plazo (RF-001)", async () => {
    const res = await pedir("/internships/opportunities", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ kind: "practica", title: "Práctica en packing" }),
    });
    expect(res.status).toBe(201);
    const o = (await res.json()) as Oportunidad;
    oportunidad = o.id;
    expect(o.status).toBe("borrador");

    const sinPlazo = await pedir(
      `/internships/opportunities/${oportunidad}/actions/publish`,
      SID_AGRICOLA,
      { method: "POST", body: "{}" },
    );
    expect(sinPlazo.status).toBe(400);
    expect(((await sinPlazo.json()) as any).error.message).toMatch(/hasta cuándo|plazo/i);

    const conPlazo = await pedir(
      `/internships/opportunities/${oportunidad}/actions/publish`,
      SID_AGRICOLA,
      { method: "POST", body: JSON.stringify({ applicationsCloseOn: enDias(30) }) },
    );
    expect(conPlazo.status).toBe(200);
  });

  it("la publicada la ve otra organización, pero no la edita", async () => {
    const lista = (await (
      await pedir("/internships/opportunities", SID_UNACH)
    ).json()) as Oportunidad[];
    expect(lista.some((o) => o.id === oportunidad), "una práctica que no se ve no se postula").toBe(
      true,
    );

    const intruso = await pedir(
      `/internships/opportunities/${oportunidad}/actions/publish`,
      SID_UNACH,
      { method: "POST", body: JSON.stringify({ applicationsCloseOn: enDias(90) }) },
    );
    expect(intruso.status).toBe(404);
  });

  it("RF-009: la postulación la ven las DOS partes y NADIE más", async () => {
    const res = await pedir(`/internships/opportunities/${oportunidad}/applications`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        applicantPersonId: persona,
        motivation: "Quiere trabajar en cadena de frío.",
      }),
    });
    expect(res.status).toBe(201);

    // Quien registró.
    const veUnach = (await (
      await pedir(`/internships/opportunities/${oportunidad}/applications`, SID_UNACH)
    ).json()) as Postulacion[];
    expect(veUnach.length).toBe(1);
    expect(veUnach[0]!.applicantName, "la acompaña: necesita saber quién es").toBeTruthy();

    // Quien publicó.
    const veAgricola = (await (
      await pedir(`/internships/opportunities/${oportunidad}/applications`, SID_AGRICOLA)
    ).json()) as Postulacion[];
    expect(veAgricola.length).toBe(1);
    expect(veAgricola[0]!.applicantName, "tiene que poder seleccionar").toBeTruthy();

    // Cualquier otra: nada. Ni el nombre, ni la fila.
    const veTercera = (await (
      await pedir(`/internships/opportunities/${oportunidad}/applications`, SID_TERCERA)
    ).json()) as Postulacion[];
    expect(veTercera.length, `desde ${tercera} no se ve ninguna`).toBe(0);
  });

  it("VER y DECIDIR son cosas distintas (RF-006)", async () => {
    const [postulacion] = (await (
      await pedir(`/internships/opportunities/${oportunidad}/applications`, SID_AGRICOLA)
    ).json()) as Postulacion[];

    // UnACh la ve —acaba de listarla— pero no elige por la empresa.
    const noElige = await pedir(
      `/internships/applications/${postulacion!.id}/actions/select`,
      SID_UNACH,
      { method: "POST", body: "{}" },
    );
    expect(noElige.status).toBe(404);

    const elige = await pedir(
      `/internships/applications/${postulacion!.id}/actions/select`,
      SID_AGRICOLA,
      { method: "POST", body: "{}" },
    );
    expect(elige.status).toBe(200);
    expect(((await elige.json()) as Postulacion).status).toBe("seleccionada");

    const sello = (
      await migrador.query(
        `SELECT selected_by, selected_at, assignable FROM internship_application WHERE id = $1`,
        [postulacion!.id],
      )
    ).rows[0] as { selected_by: string; selected_at: Date; assignable: boolean };
    expect(sello.selected_by, "sale del contexto, no del cuerpo").toBe(RODRIGO_VT_IDENTITY);
    expect(sello.assignable).toBe(true);
  });

  it("asignar, evaluar y cerrar, con la base impidiendo los atajos (RF-007, RF-008)", async () => {
    const [postulacion] = (await (
      await pedir(`/internships/opportunities/${oportunidad}/applications`, SID_AGRICOLA)
    ).json()) as Postulacion[];

    const asignacion = await pedir(
      `/internships/applications/${postulacion!.id}/assignment`,
      SID_AGRICOLA,
      { method: "POST", body: JSON.stringify({ startsOn: enDias(1) }) },
    );
    expect(asignacion.status).toBe(201);
    const a = (await asignacion.json()) as { id: string; status: string };
    expect(a.status).toBe("en_curso");

    // La institución que acompaña TAMBIÉN evalúa: ve la asignación por RLS.
    const seguimiento = await pedir(`/internships/assignments/${a.id}/checkpoints`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        occurredOn: enDias(10),
        kind: "evaluacion_intermedia",
        summary: "Buen desempeño en terreno, falta el informe de avance.",
        score: 6,
      }),
    });
    expect(seguimiento.status).toBe(201);

    // Y una nota fuera de rango no entra.
    expect(
      (
        await pedir(`/internships/assignments/${a.id}/checkpoints`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({
            occurredOn: enDias(11),
            summary: "Otra observación del periodo de práctica.",
            score: 9,
          }),
        })
      ).status,
    ).toBe(400);

    // Un seguimiento que no dice nada, tampoco (#280: y lo dice con el número).
    const vacio = await pedir(`/internships/assignments/${a.id}/checkpoints`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ occurredOn: enDias(12), summary: "bien" }),
    });
    expect(vacio.status).toBe(400);
    expect(((await vacio.json()) as { error: { message: string } }).error.message).toContain(
      `al menos ${MIN_RESUMEN_SEGUIMIENTO} caracteres`,
    );

    // Cerrar sin decir cómo terminó, no.
    const sinNota = await pedir(`/internships/assignments/${a.id}/actions/close`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ status: "completada", note: "ok" }),
    });
    expect(sinNota.status).toBe(400);
    expect(((await sinNota.json()) as { error: { message: string } }).error.message).toContain(
      `al menos ${MIN_NOTA_CIERRE_PRACTICA} caracteres`,
    );

    const cierre = await pedir(`/internships/assignments/${a.id}/actions/close`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        status: "completada",
        note: "Completó las 360 horas y entregó el informe final.",
      }),
    });
    expect(cierre.status).toBe(200);

    // Y la evaluación no se reescribe: la base no concede UPDATE.
    await expect(
      migrador.query(`SET ROLE vt_app_runtime; UPDATE internship_checkpoint SET summary = 'x'`),
      "se corrige emitiendo otra, no encima",
    ).rejects.toThrow(/permission denied|permiso/i);
  });

  it("no se postula fuera de plazo (RF-005)", async () => {
    const o = (await (
      await pedir("/internships/opportunities", SID_AGRICOLA, {
        method: "POST",
        body: JSON.stringify({ kind: "tesis", title: "Tesis cerrada" }),
      })
    ).json()) as Oportunidad;
    await migrador.query(
      `UPDATE internship_opportunity SET status = 'publicada', applications_close_on = $2
        WHERE id = $1`,
      [o.id, enDias(-1)],
    );

    const res = await pedir(`/internships/opportunities/${o.id}/applications`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ applicantPersonId: persona }),
    });
    expect(res.status).toBe(409);
    expect(((await res.json()) as any).error.message).toMatch(/plazo/i);
  });

  /*
   * Descartar, con éxito (#312). Hasta el 05-10-2026 esta operación sólo se
   * pedía para verla rechazar un motivo corto: ningún 200 suyo se había
   * comparado con el contrato. Decide quien publicó la oportunidad; quien
   * registró la postulación la ve, pero no la descarta.
   */
  it("descartar una postulación: sólo quien publicó, con motivo, y queda escrito (RF-006)", async () => {
    const o = (await (
      await pedir("/internships/opportunities", SID_AGRICOLA, {
        method: "POST",
        body: JSON.stringify({ kind: "practica", title: "Práctica para descartar" }),
      })
    ).json()) as Oportunidad;
    await migrador.query(
      `UPDATE internship_opportunity SET status = 'publicada', applications_close_on = $2
        WHERE id = $1`,
      [o.id, enDias(30)],
    );
    const alta = await pedir(`/internships/opportunities/${o.id}/applications`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ applicantPersonId: persona }),
    });
    expect(alta.status, await alta.clone().text()).toBe(201);
    // El alta devuelve la lista de postulaciones de la oportunidad, no la fila suelta.
    const [postulacion] = (await alta.json()) as [Postulacion];
    const motivo = "No cumple el requisito de disponibilidad horaria.";
    expect(motivo.length).toBeGreaterThanOrEqual(MIN_MOTIVO_DESCARTE_POSTULACION);
    const descartar = (sid: string) =>
      pedir(`/internships/applications/${postulacion.id}/actions/discard`, sid, {
        method: "POST",
        body: JSON.stringify({ reason: motivo }),
      });

    expect((await descartar(SID_UNACH)).status, "quien registró no decide por la empresa").toBe(404);
    const intacta = await migrador.query<{ status: string }>(
      `SELECT status FROM internship_application WHERE id = $1`,
      [postulacion.id],
    );
    expect(intacta.rows[0]!.status).not.toBe("descartada");

    const res = await descartar(SID_AGRICOLA);
    expect(res.status, await res.clone().text()).toBe(200);
    expect(((await res.json()) as Postulacion).status).toBe("descartada");
    const fila = await migrador.query<{ status: string; rejected_reason: string }>(
      `SELECT status, rejected_reason FROM internship_application WHERE id = $1`,
      [postulacion.id],
    );
    expect(fila.rows[0]).toEqual({ status: "descartada", rejected_reason: motivo });
  });

  it("el listado de oportunidades dice CUANTAS hay, no solo las que caben", async () => {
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
    const res = await pedir("/internships/opportunities?limit=1", SID_AGRICOLA);
    expect(res.status).toBe(200);
    const cuerpo = (await res.json()) as unknown[];
    expect(cuerpo.length, "el limite pedido manda sobre el cuerpo").toBeLessThanOrEqual(1);
    const total = Number(res.headers.get("X-Total-Count"));
    expect(Number.isFinite(total), "falta X-Total-Count: la lista corta en silencio").toBe(true);
    expect(total, "el total dice menos de lo que devuelve").toBeGreaterThanOrEqual(cuerpo.length);
    expect(res.headers.get("X-Limit")).toBe("1");
  });
});
