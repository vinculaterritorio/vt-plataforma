/**
 * #314 grupo 2 — quién postula a una práctica: «Postula la universidad»
 * (decisión del dueño D-20.1, 20-10-2026, que reemplaza la guarda de I-30).
 *
 * Un gestor institucional de una universidad postula a SU estudiante, que
 * figura por el nombre que escribe su universidad (`applicant_label`, 0118): no
 * tiene cuenta y no se le crea ninguna `person`. Se mide por ROL, por HTTP y con
 * PostgreSQL real:
 *
 *   · universidad + gestor institucional (María en UnACh, Carla en la UBB) → 201;
 *   · empresa (Rodrigo), secretaría técnica (María en la ST), organismo del
 *     Estado (sembrado aquí) y otro rol en una universidad (la membresía
 *     `representante_empresarial` de María en UnACh, anterior a la regla) → 403
 *     que dice qué hacer, sin fila;
 *   · oportunidad que no se ve (borrador ajeno) o que no existe → el mismo 404;
 *   · la misma estudiante dos veces → 409; la propia oportunidad → 409;
 *   · la empresa no recibe el nombre antes de seleccionar y sí después;
 *   · la postulante no se selecciona a sí misma (404: no es quien publica);
 *   · retirarse anonimiza (acta del 15-10, §2) y sólo lo hace la postulante.
 *
 * Y lo de #364 que sigue valiendo: un `applicantPersonId` en el cuerpo es 400
 * sin mirar a quién nombra, y la respuesta no trae el nombre de esa persona.
 *
 * Datos: las oportunidades de este fichero se borran por id en `afterAll` (con
 * ellas, en cascada, sus postulaciones), y el organismo del Estado sembrado,
 * con su persona, identidad, membresía y bitácora, se borra y se AFIRMA borrado
 * (`afirmarSinResiduos`, #404).
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { afirmarSinResiduos, borrarBitacoraDeActores, borrarOrganizacionesSembradas } from "./pruebas/sin-residuos";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  CARLA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_UNACH_REPRESENTANTE,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MEMBERSHIP_CARLA_UBB,
  ORG_UNACH,
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { mensajeDeNoPostular } from "./common/quien-postula-a-practicas";
import {
  MENSAJE_NOMBRE_DE_ESTUDIANTE,
  MENSAJE_OPORTUNIDAD_PROPIA,
  MENSAJE_POSTULANTE_EN_EL_CUERPO,
  MENSAJE_YA_POSTULADA,
} from "./modules/internships/internship.service";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_AGRICOLA = "31420000-0000-4000-8000-000000000001"; // publica (empresa)
const SID_UNACH = "31420000-0000-4000-8000-000000000002"; // María, gestora de UnACh
const SID_UBB = "31420000-0000-4000-8000-000000000003"; // Carla, gestora de la UBB
const SID_MARIA_ST = "31420000-0000-4000-8000-000000000004"; // María, Secretaría Técnica
const SID_UNACH_REPR = "31420000-0000-4000-8000-000000000005"; // María, representante en UnACh (anterior a la regla)
const SID_ESTADO = "31420000-0000-4000-8000-000000000006"; // organismo del Estado sembrado

// El organismo del Estado: se siembra y se borra aquí.
const ORG_ESTADO = "31420000-0000-4000-8000-0000000000e1";
const PERSONA_ESTADO = "31420000-0000-4000-8000-0000000000e2";
const IDENTIDAD_ESTADO = "31420000-0000-4000-8000-0000000000e3";
const MEMBRESIA_ESTADO = "31420000-0000-4000-8000-0000000000e4";

/** Texto libre con datos de la persona, como el que midió el CONTRA de la 0111 (H4). */
const MOTIVACION = "Vive en San Carlos, teléfono 9 1234 5678; quiere trabajar en cadena de frío.";

interface Postulacion {
  id: string;
  status: string;
  applicantName: string | null;
  applicantOrganizationName: string | null;
  motivation: string | null;
}
interface Fila {
  id: string;
  applicant_person_id: string | null;
  applicant_label: string | null;
  applicant_organization_id: string;
  registered_by: string;
  motivation: string | null;
  status: string;
}

describe("#314 g2 (D-20.1): postula la universidad, por rol", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  /** Oportunidades por organización dueña, para borrarlas con su inquilino. */
  const oportunidades: Record<string, string[]> = {};

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const postular = (oportunidad: string, sid: string, cuerpo: unknown) =>
    pedir(`/internships/opportunities/${oportunidad}/applications`, sid, {
      method: "POST",
      body: JSON.stringify(cuerpo),
    });
  const listar = async (oportunidad: string, sid: string) => {
    const res = await pedir(`/internships/opportunities/${oportunidad}/applications`, sid);
    expect(res.status, await res.clone().text()).toBe(200);
    return (await res.json()) as Postulacion[];
  };
  /** Las filas de esa oportunidad tal como las guarda la base, leídas como quien la publicó. */
  const filasDe = async (oportunidad: string, dueña = ORG_AGRICOLA_LAS_VEGAS) =>
    (
      await migrador.comoOrg<Fila>(
        dueña,
        `SELECT id, applicant_person_id, applicant_label, applicant_organization_id, registered_by,
                motivation, status
           FROM internship_application WHERE opportunity_id = $1 ORDER BY created_at, id`,
        [oportunidad],
      )
    ).rows;
  const errorDe = async (res: Response) => {
    const texto = await res.text();
    const { correlationId: _cadaPeticion, ...error } =
      ((JSON.parse(texto) as { error?: Record<string, unknown> }).error ?? {});
    return { estado: res.status, ...error, texto };
  };

  /** Una oportunidad de `sid` (de la organización `org`), publicada salvo que se diga. */
  const oportunidad = async (
    titulo: string,
    { sid = SID_AGRICOLA, org = ORG_AGRICOLA_LAS_VEGAS, publicar = true } = {},
  ): Promise<string> => {
    const creada = await pedir("/internships/opportunities", sid, {
      method: "POST",
      body: JSON.stringify({ kind: "practica", title: titulo }),
    });
    expect(creada.status, await creada.clone().text()).toBe(201);
    const { id } = (await creada.json()) as { id: string };
    (oportunidades[org] ??= []).push(id);
    if (publicar) {
      const res = await pedir(`/internships/opportunities/${id}/actions/publish`, sid, {
        method: "POST",
        body: JSON.stringify({ applicationsCloseOn: "2099-12-31" }),
      });
      expect(res.status, await res.clone().text()).toBe(200);
    }
    return id;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, URL_MIGRADOR);

    // El organismo del Estado, con su rol de catálogo (gestor_regional, 0085).
    await migrador.sinTenant(
      `INSERT INTO organization (id, legal_name, kind, comuna_cut) VALUES ($1, 'Organismo del Estado 314-g2', 'estado', '16101')`,
      [ORG_ESTADO],
    );
    await migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, 'Gestora del Estado 314-g2')`, [PERSONA_ESTADO]);
    await migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [IDENTIDAD_ESTADO, PERSONA_ESTADO]);
    await migrador.comoOrg(
      ORG_ESTADO,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'gestor_regional', 'active')`,
      [MEMBRESIA_ESTADO, IDENTIDAD_ESTADO, ORG_ESTADO],
    );

    const svc = app.get(SessionService);
    const fijar = (sid: string, identityId: string, organizationId: string, membershipId: string) =>
      svc.registerFixture(sid, { identityId, organizationId, membershipId });
    await fijar(SID_AGRICOLA, RODRIGO_VT_IDENTITY, ORG_AGRICOLA_LAS_VEGAS, MEMBERSHIP_RODRIGO_AGRICOLA);
    await fijar(SID_UNACH, MARIA_VT_IDENTITY, ORG_UNACH, MEMBERSHIP_MARIA_UNACH);
    await fijar(SID_UBB, CARLA_VT_IDENTITY, ORG_UBB, MEMBERSHIP_CARLA_UBB);
    await fijar(SID_MARIA_ST, MARIA_VT_IDENTITY, ORG_ST_NUBLE, MEMBERSHIP_MARIA_ST_NUBLE);
    await fijar(SID_UNACH_REPR, MARIA_VT_IDENTITY, ORG_UNACH, MEMBERSHIP_MARIA_UNACH_REPRESENTANTE);
    await fijar(SID_ESTADO, IDENTIDAD_ESTADO, ORG_ESTADO, MEMBRESIA_ESTADO);
  });

  afterAll(async () => {
    // Cascada a internship_application. Ninguna llega a asignación.
    for (const [org, ids] of Object.entries(oportunidades)) {
      await migrador.comoOrg(org, `DELETE FROM internship_opportunity WHERE id = ANY($1::uuid[])`, [ids]);
    }
    await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [IDENTIDAD_ESTADO]);
    await migrador.comoOrg(ORG_ESTADO, `DELETE FROM membership WHERE id = $1`, [MEMBRESIA_ESTADO]);
    await borrarBitacoraDeActores(migrador, [IDENTIDAD_ESTADO]);
    await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [IDENTIDAD_ESTADO]);
    await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [PERSONA_ESTADO]);
    await borrarOrganizacionesSembradas(migrador, [ORG_ESTADO]);
    await afirmarSinResiduos(migrador, "practicas-postulante-http", {
      personas: [PERSONA_ESTADO],
      identidades: [IDENTIDAD_ESTADO],
      organizaciones: [ORG_ESTADO],
    });
    // Sin inquilino la RLS escondería las filas y contaría 0 de más: se cuenta por dueña.
    for (const [org, ids] of Object.entries(oportunidades)) {
      const r = await migrador.comoOrg<{ n: number }>(
        org,
        `SELECT count(*)::int AS n FROM internship_opportunity WHERE id = ANY($1::uuid[])`,
        [ids],
      );
      expect(r.rows[0]!.n, `quedan oportunidades de ${org}`).toBe(0);
    }
    await migrador?.end();
    await app?.close();
    await closePool();
  });

  it("universidad + gestor institucional: 201, la fila es de la universidad, por nombre y sin persona, y la bitácora no lleva el nombre", async () => {
    const o = await oportunidad("ZQ-314g2 práctica, alta");
    const res = await postular(o, SID_UNACH, { applicantName: "  Javiera   Soto Muñoz ", motivation: MOTIVACION });
    expect(res.status, await res.clone().text()).toBe(201);
    const lista = (await res.json()) as Postulacion[];
    expect(lista.map((p) => [p.applicantName, p.motivation, p.status])).toEqual([
      ["Javiera Soto Muñoz", MOTIVACION, "postulada"],
    ]);

    const [fila] = await filasDe(o);
    expect(fila, "la base no guardó la postulación").toBeTruthy();
    expect(fila).toMatchObject({
      applicant_person_id: null, // ninguna `person` inventada
      applicant_label: "Javiera Soto Muñoz",
      applicant_organization_id: ORG_UNACH, // del contexto
      registered_by: MARIA_VT_IDENTITY, // la sesión
      status: "postulada",
    });

    const eventos = await migrador.comoOrg<{ subject_type: string; detail: unknown }>(
      ORG_UNACH,
      `SELECT subject_type, detail FROM audit_event
        WHERE event_type = 'InternshipApplicationSubmitted' AND subject_id = $1`,
      [o],
    );
    expect(eventos.rows).toHaveLength(1);
    expect(eventos.rows[0]!.subject_type).toBe("internship_opportunity");
    expect(eventos.rows[0]!.detail).toMatchObject({ applicationId: fila!.id });
    const enLaBitacora = JSON.stringify(eventos.rows[0]);
    expect(enLaBitacora).not.toContain("Javiera");
    expect(enLaBitacora).not.toContain("San Carlos");
  });

  it("empresa, secretaría técnica, organismo del Estado y otro rol en una universidad: 403 que dice qué hacer, y ninguna fila", async () => {
    const o = await oportunidad("ZQ-314g2 práctica, quién no postula");
    const casos: [string, string, string][] = [
      ["empresa", SID_AGRICOLA, mensajeDeNoPostular("tipo_de_organizacion")],
      ["secretaría técnica", SID_MARIA_ST, mensajeDeNoPostular("tipo_de_organizacion")],
      ["organismo del Estado", SID_ESTADO, mensajeDeNoPostular("tipo_de_organizacion")],
      ["otro rol en una universidad", SID_UNACH_REPR, mensajeDeNoPostular("rol")],
    ];
    for (const [quien, sid, mensaje] of casos) {
      const { texto, ...r } = await errorDe(await postular(o, sid, { applicantName: "Persona de prueba" }));
      expect(r, `${quien}: ${texto}`).toMatchObject({ estado: 403, code: "VT_AUTH_FORBIDDEN", message: mensaje });
      // Sin internos: ni ids de rol o de tipo, ni la política.
      expect(texto, quien).not.toMatch(/gestor_|representante_|internship|apply|universidad'|kind/i);
    }
    expect(await filasDe(o), "una sesión que no postula escribió una postulación").toEqual([]);
  });

  it("una oportunidad que no se ve (borrador ajeno) y una que no existe dan el MISMO 404", async () => {
    const borrador = await oportunidad("ZQ-314g2 práctica, borrador", { publicar: false });
    const inexistente = "31420000-0000-4000-8000-00000000dead";
    const a = await errorDe(await postular(borrador, SID_UNACH, { applicantName: "Persona de prueba" }));
    const b = await errorDe(await postular(inexistente, SID_UNACH, { applicantName: "Persona de prueba" }));
    expect(a.estado, a.texto).toBe(404);
    const { texto: _a, ...ra } = a;
    const { texto: _b, ...rb } = b;
    expect(ra, "el 404 distingue lo ajeno de lo inexistente").toEqual(rb);
    expect(await filasDe(borrador)).toEqual([]);
  });

  it("la misma estudiante dos veces es 409 (también con otras mayúsculas y espacios); otra universidad sí puede", async () => {
    const o = await oportunidad("ZQ-314g2 práctica, duplicado");
    expect((await postular(o, SID_UNACH, { applicantName: "Tomás Rivas" })).status).toBe(201);
    const repetida = await errorDe(await postular(o, SID_UNACH, { applicantName: "  tomás   RIVAS " }));
    expect(repetida, repetida.texto).toMatchObject({ estado: 409, code: "VT_CONFLICT", message: MENSAJE_YA_POSTULADA });
    const otra = await postular(o, SID_UBB, { applicantName: "Tomás Rivas" });
    expect(otra.status, await otra.clone().text()).toBe(201);
    expect((await filasDe(o)).map((f) => f.applicant_organization_id).sort()).toEqual([ORG_UNACH, ORG_UBB].sort());
  });

  it("a una oportunidad de la propia universidad no se postula: 409", async () => {
    const propia = await oportunidad("ZQ-314g2 práctica de UnACh", { sid: SID_UNACH, org: ORG_UNACH });
    const r = await errorDe(await postular(propia, SID_UNACH, { applicantName: "Persona de prueba" }));
    expect(r, r.texto).toMatchObject({ estado: 409, code: "VT_CONFLICT", message: MENSAJE_OPORTUNIDAD_PROPIA });
    expect(await filasDe(propia, ORG_UNACH)).toEqual([]);
  });

  it("#364 sigue: applicantPersonId en el cuerpo es 400 sin mirar a quién nombra; sin nombre, 400 que dice qué escribir", async () => {
    const o = await oportunidad("ZQ-314g2 práctica, cuerpo");
    const carla = (
      await migrador.sinTenant<{ persona: string; nombre: string }>(
        `SELECT p.id AS persona, p.full_name AS nombre FROM vt_identity vi JOIN person p ON p.id = vi.person_id WHERE vi.id = $1`,
        [CARLA_VT_IDENTITY],
      )
    ).rows[0]!;
    const nombrada = await errorDe(
      await postular(o, SID_UNACH, { applicantName: "Persona de prueba", applicantPersonId: carla.persona }),
    );
    expect(nombrada, nombrada.texto).toMatchObject({
      estado: 400,
      code: "VT_VALIDATION_FAILED",
      message: MENSAJE_POSTULANTE_EN_EL_CUERPO,
    });
    expect(nombrada.texto).not.toContain(carla.nombre);
    for (const cuerpo of [{}, { applicantName: " a " }, { applicantName: "x".repeat(121) }, { applicantName: 7 }]) {
      const r = await errorDe(await postular(o, SID_UNACH, cuerpo));
      expect(r, `${JSON.stringify(cuerpo)}: ${r.texto}`).toMatchObject({
        estado: 400,
        message: MENSAJE_NOMBRE_DE_ESTUDIANTE,
        details: [{ field: "applicantName" }],
      });
    }
    expect(await filasDe(o)).toEqual([]);
  });

  it("RF-009 e I-30: la empresa no recibe nombre ni motivación antes de seleccionar y sí después; cada universidad ve sólo la suya; la postulante no se selecciona", async () => {
    const o = await oportunidad("ZQ-314g2 práctica, quién ve el nombre");
    expect((await postular(o, SID_UNACH, { applicantName: "Valentina Pérez", motivation: MOTIVACION })).status).toBe(201);
    expect((await postular(o, SID_UBB, { applicantName: "Diego Fuentes" })).status).toBe(201);

    expect((await listar(o, SID_UNACH)).map((p) => p.applicantName)).toEqual(["Valentina Pérez"]);
    expect((await listar(o, SID_UBB)).map((p) => p.applicantName)).toEqual(["Diego Fuentes"]);
    const antes = await listar(o, SID_AGRICOLA);
    expect(antes.map((p) => [p.applicantName, p.motivation]), "la empresa recibe PII antes de seleccionar").toEqual([
      [null, null],
      [null, null],
    ]);
    expect(antes.map((p) => p.applicantOrganizationName).every(Boolean), "la universidad que postula sí se ve").toBe(true);

    const deUnach = (await filasDe(o)).find((f) => f.applicant_organization_id === ORG_UNACH)!;
    // La postulante intenta seleccionarse: no es quien publica → 404, y no cambia nada.
    const sola = await pedir(`/internships/applications/${deUnach.id}/actions/select`, SID_UNACH, { method: "POST", body: "{}" });
    expect(sola.status, await sola.clone().text()).toBe(404);
    expect((await filasDe(o)).find((f) => f.id === deUnach.id)!.status).toBe("postulada");

    const elige = await pedir(`/internships/applications/${deUnach.id}/actions/select`, SID_AGRICOLA, { method: "POST", body: "{}" });
    expect(elige.status, await elige.clone().text()).toBe(200);
    const despues = await listar(o, SID_AGRICOLA);
    expect(despues.map((p) => p.applicantName).sort()).toEqual(["Valentina Pérez", null].sort());
    expect(JSON.stringify(despues), "viaja el nombre de la no seleccionada").not.toContain("Diego Fuentes");
  });

  it("retirarse: sólo la postulante, anonimiza en la misma escritura, y no se repite", async () => {
    const o = await oportunidad("ZQ-314g2 práctica, retiro");
    expect((await postular(o, SID_UNACH, { applicantName: "Camila Rojas", motivation: MOTIVACION })).status).toBe(201);
    const [fila] = await filasDe(o);
    const retirar = (sid: string) =>
      pedir(`/internships/applications/${fila!.id}/actions/withdraw`, sid, { method: "POST", body: "{}" });

    const empresa = await errorDe(await retirar(SID_AGRICOLA));
    expect(empresa, empresa.texto).toMatchObject({ estado: 403, message: mensajeDeNoPostular("tipo_de_organizacion") });
    const otra = await retirar(SID_UBB);
    expect(otra.status, "otra universidad retira una ajena").toBe(404);
    expect((await filasDe(o))[0]!.status).toBe("postulada");

    const res = await retirar(SID_UNACH);
    expect(res.status, await res.clone().text()).toBe(200);
    expect(await res.json()).toMatchObject({ status: "retirada", applicantName: null, motivation: null });
    expect((await filasDe(o))[0]).toMatchObject({
      status: "retirada",
      applicant_label: null,
      applicant_person_id: null,
      motivation: null,
    });
    expect((await listar(o, SID_UNACH)).map((p) => [p.status, p.applicantName])).toEqual([["retirada", null]]);

    const otraVez = await errorDe(await retirar(SID_UNACH));
    expect(otraVez.estado, otraVez.texto).toBe(409);
  });
});
