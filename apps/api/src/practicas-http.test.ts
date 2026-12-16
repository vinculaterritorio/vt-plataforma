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
import {
  MENSAJE_ANCLA_NO_DISPONIBLE,
  MENSAJE_POSTULACION_ASIGNADA,
  MENSAJE_POSTULACION_CERRADA,
  MENSAJE_TUTOR_AJENO,
} from "./modules/internships/internship.service";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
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
  organizationId: string;
  organizationName: string | null;
  status: string;
  applicationsCloseOn: string | null;
}
interface Postulacion {
  id: string;
  status: string;
  applicantName: string | null;
  motivation: string | null;
  rejectedReason: string | null;
}

/** Texto libre con datos de la persona, como el que midió el CONTRA (H4). */
const MOTIVACION = "Vive en San Carlos, teléfono 9 1234 5678; quiere trabajar en cadena de frío.";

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
  let tercera = "";
  let personaDeMaria = "";
  let nombreDeMaria = "";

  /*
   * B2 · D14: la postulación se siembra como lo hace el servicio —universidad
   * postulante, persona con inscripción disponible y consentimiento (0132).
   */
  const sembrarPostulacion = async (oportunidadId: string, motivacion: string | null): Promise<string> => {
    const { asegurarInscripcionEstudiante } = await import("./pruebas/asegurar-inscripcion-estudiante");
    await asegurarInscripcionEstudiante(migrador, ORG_UNACH, personaDeMaria, MARIA_VT_IDENTITY);
    return (
      await migrador.comoOrgEIdentidad<{ id: string }>(
        ORG_UNACH,
        MARIA_VT_IDENTITY,
        `INSERT INTO internship_application
           (opportunity_id, applicant_person_id, applicant_organization_id, registered_by, motivation)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [oportunidadId, personaDeMaria, ORG_UNACH, MARIA_VT_IDENTITY, motivacion],
      )
    ).rows[0]!.id;
  };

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
    // Quién postula lo dice la sesión, no el cuerpo (#364): aquí postula María
    // desde UnACh. Los dos lados del hueco, en `practicas-postulante-http.test.ts`.
    // `vt_identity` y `person` no llevan RLS: se leen sin inquilino.
    const maria = (
      await migrador.sinTenant<{ persona: string; nombre: string }>(
        `SELECT p.id AS persona, p.full_name AS nombre
           FROM vt_identity vi JOIN person p ON p.id = vi.person_id WHERE vi.id = $1`,
        [MARIA_VT_IDENTITY],
      )
    ).rows[0];
    expect(maria, "falta María en el corpus").toBeTruthy();
    personaDeMaria = maria!.persona;
    nombreDeMaria = maria!.nombre;
  });

  afterAll(async () => {
    // EN ORDEN DE DEPENDENCIA, y no de golpe. Borrar la oportunidad cascadea a
    // la postulación, pero `internship_assignment` la referencia con una clave
    // foránea compuesta SIN cascada —a propósito: una asignación real no debe
    // desaparecer porque alguien borre la oferta que la originó—. La primera
    // versión de esta limpieza fallaba en el teardown, con los seis tests en
    // verde y el archivo en rojo. Es exactamente el patrón que ya mordió a
    // documents.test.ts en este repositorio.
    // FORCE RLS: el informe lo escribe la universidad; vt_migrator no puede
    // apagar row_security. Limpieza como superusuario local de prueba.
    const urlSuper =
      process.env.DATABASE_URL?.replace(
        /\/\/[^@]+@/,
        `//postgres:${encodeURIComponent("vt_password_dev")}@`,
      ) ?? `postgresql://postgres:vt_password_dev@127.0.0.1:55432/vt`;
    const limpia = new Pool({ connectionString: urlSuper });
    const c = await limpia.connect();
    try {
      await c.query("BEGIN");
      await c.query("SET LOCAL row_security = off");
      await c.query(
        `DELETE FROM internship_checkpoint WHERE assignment_id IN (
           SELECT s.id FROM internship_assignment s
             JOIN internship_application a ON a.id = s.application_id
             JOIN internship_opportunity o ON o.id = a.opportunity_id
            WHERE o.organization_id = $1)`,
        [ORG_AGRICOLA_LAS_VEGAS],
      );
      await c.query(
        `DELETE FROM internship_report WHERE assignment_id IN (
           SELECT s.id FROM internship_assignment s
             JOIN internship_application a ON a.id = s.application_id
             JOIN internship_opportunity o ON o.id = a.opportunity_id
            WHERE o.organization_id = $1)`,
        [ORG_AGRICOLA_LAS_VEGAS],
      );
      await c.query(
        `DELETE FROM internship_assignment WHERE application_id IN (
           SELECT a.id FROM internship_application a
             JOIN internship_opportunity o ON o.id = a.opportunity_id
            WHERE o.organization_id = $1)`,
        [ORG_AGRICOLA_LAS_VEGAS],
      );
      await c.query(`DELETE FROM internship_opportunity WHERE organization_id = $1`, [
        ORG_AGRICOLA_LAS_VEGAS,
      ]);
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK").catch(() => undefined);
      throw e;
    } finally {
      c.release();
      await limpia.end();
    }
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
    // #400 — la convención de plataforma: el nombre de quien publica viaja
    // resuelto en la oportunidad, no sólo su identificador.
    expect(o.organizationId).toBe(ORG_AGRICOLA_LAS_VEGAS);
    expect(o.organizationName, "el alta devuelve la oportunidad con organizationName").toBe(
      "Agrícola Las Vegas Ltda.",
    );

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
    expect(
      ((await conPlazo.json()) as Oportunidad).organizationName,
      "publicar devuelve la misma forma que el alta",
    ).toBe("Agrícola Las Vegas Ltda.");
  });

  it("la publicada la ve otra organización, pero no la edita", async () => {
    const lista = (await (
      await pedir("/internships/opportunities", SID_UNACH)
    ).json()) as Oportunidad[];
    expect(lista.some((o) => o.id === oportunidad), "una práctica que no se ve no se postula").toBe(
      true,
    );
    // #400 — el listado también resuelve el nombre, igual que el alta.
    expect(
      lista.find((o) => o.id === oportunidad)!.organizationName,
      "el listado devuelve la oportunidad con organizationName",
    ).toBe("Agrícola Las Vegas Ltda.");

    const intruso = await pedir(
      `/internships/opportunities/${oportunidad}/actions/publish`,
      SID_UNACH,
      { method: "POST", body: JSON.stringify({ applicationsCloseOn: enDias(90) }) },
    );
    expect(intruso.status).toBe(404);
  });

  it("B2 · D14: sin enrollmentId la universidad recibe 400 y no escribe; la empresa sigue en 403", async () => {
    const contar = async () =>
      Number(
        (
          await migrador.query<{ n: string }>(
            `SELECT count(*) AS n FROM internship_application WHERE opportunity_id = $1`,
            [oportunidad],
          )
        ).rows[0]!.n,
      );
    const antes = await contar();
    const sinInscripcion = await pedir(`/internships/opportunities/${oportunidad}/applications`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ motivation: "Quiere trabajar en cadena de frío." }),
    });
    expect(sinInscripcion.status, await sinInscripcion.clone().text()).toBe(400);
    expect(await contar()).toBe(antes);

    const empresa = await pedir(`/internships/opportunities/${oportunidad}/applications`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ motivation: "No debería." }),
    });
    const texto = await empresa.clone().text();
    expect(empresa.status, texto).toBe(403);
    const { error } = (await empresa.json()) as { error: { code: string; message: string } };
    expect(error.code).toBe("VT_AUTH_FORBIDDEN");
    expect(error.message).toBe(MENSAJE_POSTULACION_CERRADA);
    expect(texto).not.toMatch(/internship|PostulacionCerrada|policy|apply/i);
    expect(await contar()).toBe(antes);
  });

  it("RF-009: la postulación la ven las DOS partes y NADIE más; quien publica no recibe el NOMBRE antes de seleccionar (I-30)", async () => {
    await sembrarPostulacion(oportunidad, MOTIVACION);

    // Quien registró.
    const veUnach = (await (
      await pedir(`/internships/opportunities/${oportunidad}/applications`, SID_UNACH)
    ).json()) as Postulacion[];
    expect(veUnach.length).toBe(1);
    expect(veUnach[0]!.applicantName, "la acompaña: necesita saber quién es").toBe(nombreDeMaria);
    expect(veUnach[0]!.motivation, "la escribió ella: la ve").toBe(MOTIVACION);

    // Quien publicó: ve la fila (la institución y la motivación, que es lo que
    // se le dirige para decidir), pero no quién es hasta seleccionarla.
    const resAgricola = await pedir(`/internships/opportunities/${oportunidad}/applications`, SID_AGRICOLA);
    const textoAgricola = await resAgricola.clone().text();
    const veAgricola = (await resAgricola.json()) as Postulacion[];
    expect(veAgricola.length).toBe(1);
    expect(veAgricola[0]!.applicantName, "la empresa recibe el nombre antes de seleccionar").toBeNull();
    // H4 del CONTRA de la 0111: la motivación es texto libre sobre la persona
    // (localidad, teléfono…): la misma regla que el nombre.
    expect(veAgricola[0]!.motivation, "la empresa recibe la motivación antes de seleccionar").toBeNull();
    expect(textoAgricola, "la motivación viaja en otro campo de la respuesta").not.toContain(MOTIVACION);
    expect(textoAgricola, "el nombre viaja en otro campo de la respuesta").not.toContain(nombreDeMaria);
    expect(textoAgricola, "el identificador de la persona viaja en la respuesta").not.toContain(personaDeMaria);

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

    // Seleccionada, la empresa ya recibe el nombre (I-30): sin él no hay práctica.
    const trasElegir = (await (
      await pedir(`/internships/opportunities/${oportunidad}/applications`, SID_AGRICOLA)
    ).json()) as Postulacion[];
    expect(trasElegir.map((p) => p.applicantName)).toEqual([nombreDeMaria]);
    expect(trasElegir.map((p) => p.motivation)).toEqual([MOTIVACION]);
    // Y la tercera sigue sin recibir nada.
    const tercera = (await (
      await pedir(`/internships/opportunities/${oportunidad}/applications`, SID_TERCERA)
    ).json()) as Postulacion[];
    expect(tercera).toEqual([]);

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

    // D7 / #481: la universidad acompaña pero no cierra (solo quien publicó).
    const cierreUniv = await pedir(`/internships/assignments/${a.id}/actions/close`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        status: "completada",
        note: "La universidad no debería poder cerrar esta práctica publicada por la empresa.",
      }),
    });
    expect(cierreUniv.status).toBe(403);

    const cierre = await pedir(`/internships/assignments/${a.id}/actions/close`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        status: "completada",
        note: "Completó las 360 horas y entregó el informe final.",
      }),
    });
    expect(cierre.status).toBe(200);

    // Oleada A / B-2: tras el cierre, el seguimiento es 409.
    // Mutación que pone rojo: quitar el chequeo `en_curso` en registrarSeguimiento.
    const trasCierre = await pedir(`/internships/assignments/${a.id}/checkpoints`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        occurredOn: enDias(15),
        kind: "seguimiento",
        summary: "Intentar registrar seguimiento después del cierre.",
      }),
    });
    expect(trasCierre.status).toBe(409);

    // Y la evaluación no se reescribe: la base no concede UPDATE.
    await expect(
      migrador.query(`SET ROLE vt_app_runtime; UPDATE internship_checkpoint SET summary = 'x'`),
      "se corrige emitiendo otra, no encima",
    ).rejects.toThrow(/permission denied|permiso/i);
  });

  it("Oleada A / B-4: tutor de otra organización → 400", async () => {
    // Mutación que pone rojo: quitar la validación de membresía vigente de la
    // org que publica en crearAsignacion.
    const o = (await (
      await pedir("/internships/opportunities", SID_AGRICOLA, {
        method: "POST",
        body: JSON.stringify({ kind: "practica", title: `VT-M07-tutor-ajeno-${Date.now()}` }),
      })
    ).json()) as Oportunidad;
    await pedir(`/internships/opportunities/${o.id}/actions/publish`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ applicationsCloseOn: enDias(30) }),
    });
    const appId = await sembrarPostulacion(o.id, "Fixture tutor ajeno Oleada A.");
    await pedir(`/internships/applications/${appId}/actions/select`, SID_AGRICOLA, {
      method: "POST",
      body: "{}",
    });
    const res = await pedir(`/internships/applications/${appId}/assignment`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        startsOn: enDias(1),
        tutorMembershipId: MEMBERSHIP_MARIA_UNACH,
      }),
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { message: string } }).error.message).toMatch(
      /tutora no es válida/i,
    );
  });

  // «No se postula fuera de plazo» (RF-005) daba aquí 409 por HTTP hasta #314
  // g2. Con la ruta cerrada (I-30) la respuesta es el 403 y NO depende de la
  // oportunidad: una vencida, una inexistente y un id que no es uuid reciben
  // B2: la empresa sigue cerrada (403) sin mirar la oportunidad. La universidad
  // sin inscripción válida no escribe (400 / 404 / 409 según el caso).
  it("empresa: el 403 de postular no depende de la oportunidad (D14)", async () => {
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

    const postular = (id: string) =>
      pedir(`/internships/opportunities/${id}/applications`, SID_AGRICOLA, { method: "POST", body: "{}" });
    const cuerpo = async (res: Response) => {
      const { error } = (await res.json()) as { error: { code: string; message: string } };
      return { estado: res.status, code: error.code, message: error.message };
    };
    const esperado = { estado: 403, code: "VT_AUTH_FORBIDDEN", message: MENSAJE_POSTULACION_CERRADA };
    expect(await cuerpo(await postular(o.id)), "vencida").toEqual(esperado);
    expect(await cuerpo(await postular("00000000-0000-4000-8000-000000031400")), "inexistente").toEqual(esperado);
    expect(await cuerpo(await postular("no-es-un-uuid")), "id inválido").toEqual(esperado);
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
    const postulacion = { id: await sembrarPostulacion(o.id, null) };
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

    // Descartada no se vuelve a descartar (0111): 409 que lo dice, no un 500,
    // y el motivo escrito no se reescribe.
    const otraVez = await pedir(`/internships/applications/${postulacion.id}/actions/discard`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ reason: "Otro motivo distinto del primero." }),
    });
    expect(otraVez.status, await otraVez.clone().text()).toBe(409);
    const intacto = await migrador.query<{ rejected_reason: string }>(
      `SELECT rejected_reason FROM internship_application WHERE id = $1`,
      [postulacion.id],
    );
    expect(intacto.rows[0]!.rejected_reason).toBe(motivo);
  });

  it("H2 del CONTRA de la 0111: seleccionar → asignar → descartar es 409 que dice qué hacer, no 500", async () => {
    const o = (await (
      await pedir("/internships/opportunities", SID_AGRICOLA, {
        method: "POST",
        body: JSON.stringify({ kind: "practica", title: "Práctica asignada que no se descarta" }),
      })
    ).json()) as Oportunidad;
    await migrador.query(
      `UPDATE internship_opportunity SET status = 'publicada', applications_close_on = $2 WHERE id = $1`,
      [o.id, enDias(30)],
    );
    const id = await sembrarPostulacion(o.id, null);
    const elige = await pedir(`/internships/applications/${id}/actions/select`, SID_AGRICOLA, { method: "POST", body: "{}" });
    expect(elige.status, await elige.clone().text()).toBe(200);
    const asigna = await pedir(`/internships/applications/${id}/assignment`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ startsOn: enDias(1) }),
    });
    expect(asigna.status, await asigna.clone().text()).toBe(201);

    const res = await pedir(`/internships/applications/${id}/actions/discard`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ reason: "Ya no hay cupo para esta práctica." }),
    });
    const texto = await res.clone().text();
    expect(res.status, texto).toBe(409);
    const { error } = (await res.json()) as { error: { code: string; message: string } };
    expect(error).toMatchObject({ code: "VT_CONFLICT", message: MENSAJE_POSTULACION_ASIGNADA });
    expect(texto, "el error deja ver el nombre de una restricción").not.toMatch(/internship_/);
    const fila = await migrador.query<{ status: string }>(`SELECT status FROM internship_application WHERE id = $1`, [id]);
    expect(fila.rows[0]!.status).toBe("seleccionada");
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

  /*
   * Oleada A · puente RF-003. Antes el servicio guardaba subjectId «tal cual»
   * (OpenAPI lo decía). Ahora el mismo 400 cubre ajeno e inexistente (#323).
   * Ciclo con postulación sembrada por SQL: no alcanzable en producción hasta
   * la decisión D1 / I-30.
   */
  it("Oleada A: ancla inexistente o ajena da el mismo 400 al crear (RF-003)", async () => {
    const cuerpo = async (res: Response) => {
      const { error } = (await res.json()) as { error: { code: string; message: string } };
      return { status: res.status, code: error.code, message: error.message };
    };
    const inexistente = await pedir("/internships/opportunities", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        kind: "practica",
        title: "Ancla inexistente",
        subjectType: "challenge",
        subjectId: "00000000-0000-4000-8000-000000099999",
      }),
    });
    expect(await cuerpo(inexistente)).toEqual({
      status: 400,
      code: "VT_VALIDATION_FAILED",
      message: MENSAJE_ANCLA_NO_DISPONIBLE,
    });

    // Desafío de UnACh: Agrícola no puede anclarlo. Mismo mensaje que inexistente.
    const desafioAjeno = (
      await migrador.comoOrgEIdentidad<{ id: string }>(
        ORG_UNACH,
        MARIA_VT_IDENTITY,
        `INSERT INTO challenge (organization_id, created_by, title, status, visibility)
         VALUES ($1, $2, 'Desafío ajeno para ancla', 'draft', 'private')
         RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0]!.id;
    const ajeno = await pedir("/internships/opportunities", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        kind: "practica",
        title: "Ancla ajena",
        subjectType: "challenge",
        subjectId: desafioAjeno,
      }),
    });
    expect(await cuerpo(ajeno)).toEqual({
      status: 400,
      code: "VT_VALIDATION_FAILED",
      message: MENSAJE_ANCLA_NO_DISPONIBLE,
    });
  });

  it("D13: propio→201, participa→201, no-participa→400, desafío ajeno→400", async () => {
    // Requiere migración 0128 (participante lee project + su fila PO).
    const propio = (
      await migrador.comoOrgEIdentidad<{ id: string }>(
        ORG_AGRICOLA_LAS_VEGAS,
        RODRIGO_VT_IDENTITY,
        `INSERT INTO project (organization_id, created_by, title, status)
         VALUES ($1, $2, $3, 'formulacion') RETURNING id`,
        [ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY, `VT-D13-HTTP-propio-${Date.now()}`],
      )
    ).rows[0]!.id;

    const participado = (
      await migrador.comoOrgEIdentidad<{ id: string }>(
        ORG_UNACH,
        MARIA_VT_IDENTITY,
        `INSERT INTO project (organization_id, created_by, title, status)
         VALUES ($1, $2, $3, 'formulacion') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY, `VT-D13-HTTP-participa-${Date.now()}`],
      )
    ).rows[0]!.id;
    await migrador.comoOrgEIdentidad(
      ORG_UNACH,
      MARIA_VT_IDENTITY,
      `INSERT INTO project_organization (project_id, organization_id, role)
       VALUES ($1, $2, 'coejecutora')
       ON CONFLICT (project_id, organization_id) DO NOTHING`,
      [participado, ORG_AGRICOLA_LAS_VEGAS],
    );

    const ajenoSinPo = (
      await migrador.comoOrgEIdentidad<{ id: string }>(
        ORG_UNACH,
        MARIA_VT_IDENTITY,
        `INSERT INTO project (organization_id, created_by, title, status)
         VALUES ($1, $2, $3, 'formulacion') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY, `VT-D13-HTTP-nopart-${Date.now()}`],
      )
    ).rows[0]!.id;

    const desafioAjeno = (
      await migrador.comoOrgEIdentidad<{ id: string }>(
        ORG_UNACH,
        MARIA_VT_IDENTITY,
        `INSERT INTO challenge (organization_id, created_by, title, status, visibility)
         VALUES ($1, $2, $3, 'draft', 'private') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY, `VT-D13-HTTP-desafio-${Date.now()}`],
      )
    ).rows[0]!.id;

    const post = (subjectType: string, subjectId: string, title: string) =>
      pedir("/internships/opportunities", SID_AGRICOLA, {
        method: "POST",
        body: JSON.stringify({ kind: "tesis", title, subjectType, subjectId }),
      });

    expect(
      (await post("project", propio, `VT-D13-ok-propio-${Date.now()}`)).status,
    ).toBe(201);
    expect(
      (await post("project", participado, `VT-D13-ok-participa-${Date.now()}`)).status,
    ).toBe(201);

    const noPart = await post("project", ajenoSinPo, `VT-D13-neg-nopart-${Date.now()}`);
    const desaf = await post("challenge", desafioAjeno, `VT-D13-neg-desafio-${Date.now()}`);
    expect(noPart.status).toBe(400);
    expect(desaf.status).toBe(400);
    const msgN = ((await noPart.json()) as { error: { message: string } }).error.message;
    const msgD = ((await desaf.json()) as { error: { message: string } }).error.message;
    expect(msgN).toBe(MENSAJE_ANCLA_NO_DISPONIBLE);
    expect(msgD).toBe(MENSAJE_ANCLA_NO_DISPONIBLE);

    await migrador.query(`DELETE FROM internship_opportunity WHERE title LIKE 'VT-D13-%'`);
    await migrador.query(`DELETE FROM project_organization WHERE project_id = ANY($1::uuid[])`, [
      [propio, participado, ajenoSinPo],
    ]);
    await migrador.query(`DELETE FROM project WHERE title LIKE 'VT-D13-HTTP-%'`);
    await migrador.query(`DELETE FROM challenge WHERE title LIKE 'VT-D13-HTTP-%'`);
  });

  it("Oleada A: tutor de otra organización es 400 al asignar", async () => {
    // Fixture SQL: ciclo no alcanzable en producción hasta D1 / I-30.
    const o = (await (
      await pedir("/internships/opportunities", SID_AGRICOLA, {
        method: "POST",
        body: JSON.stringify({ kind: "practica", title: "Práctica con tutor ajeno" }),
      })
    ).json()) as Oportunidad;
    await migrador.query(
      `UPDATE internship_opportunity SET status = 'publicada', applications_close_on = $2 WHERE id = $1`,
      [o.id, enDias(30)],
    );
    const id = await sembrarPostulacion(o.id, null);
    expect(
      (await pedir(`/internships/applications/${id}/actions/select`, SID_AGRICOLA, {
        method: "POST",
        body: "{}",
      })).status,
    ).toBe(200);

    const res = await pedir(`/internships/applications/${id}/assignment`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        startsOn: enDias(1),
        tutorMembershipId: MEMBERSHIP_MARIA_UNACH,
      }),
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { message: string } }).error.message).toBe(
      MENSAJE_TUTOR_AJENO,
    );
  });
});
