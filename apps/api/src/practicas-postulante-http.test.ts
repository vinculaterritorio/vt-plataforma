/**
 * #364 y #314 grupo 2 — quién postula a una práctica.
 *
 * #364 (CONTRA del concilio del 14-10-2026): el alta tomaba `applicantPersonId`
 * del cuerpo y sólo miraba que esa persona existiera en `person`. Cualquiera
 * con una membresía activa podía postular a nombre de una persona de OTRA
 * organización, y el 201 le devolvía su nombre completo. Se arregló haciendo
 * que la postulante sea la persona de la sesión y que un cuerpo que nombra a
 * alguien sea 400.
 *
 * #314 grupo 2, interina I-30 (acta `gobernanza/gates/CONCILIO_2026-10-15_ACTA_355_314.md`,
 * §2): mientras el dueño no decida quién postula —la estudiante con cuenta
 * propia o la institución en su nombre—, la ruta responde **403** «La
 * postulación todavía no está disponible en la plataforma» ANTES de cualquier
 * otra validación salvo la sesión, y no escribe nada. El 400 de #364 ya no es
 * alcanzable por HTTP: sigue en `registrarPostulacion` y lo miden las pruebas
 * del servicio (internship.service.test.ts), para que valga el día que se
 * quite la guarda. Aquí se mide que el 403 no deja de ser un oráculo: la
 * respuesta es la misma nombre el cuerpo a quien nombre.
 *
 * Tres organizaciones del corpus: la que publica (Agrícola Las Vegas) y DOS que
 * postulan (UnACh y la UBB). Las postulaciones que hacen falta para medir la
 * lectura se siembran en la base con el inquilino de cada postulante, como lo
 * haría el servicio (la 0111 sólo deja dar de alta a la organización
 * postulante).
 *
 * Datos: las oportunidades de este fichero se borran por id en `afterAll`, y
 * con ellas, en cascada, sus postulaciones.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { SessionService, closePool } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  CARLA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MEMBERSHIP_CARLA_UBB,
  ORG_UNACH,
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { MENSAJE_POSTULACION_CERRADA } from "./modules/internships/internship.service";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_AGRICOLA = "36400000-0000-4000-8000-000000000001"; // publica
const SID_UNACH = "36400000-0000-4000-8000-000000000002"; // María, gestora de UnACh
const SID_UBB = "36400000-0000-4000-8000-000000000003"; // Carla, gestora de la UBB
const SID_MARIA_ST = "36400000-0000-4000-8000-000000000004"; // María otra vez, desde la Secretaría Técnica

interface Persona {
  identidad: string;
  persona: string;
  nombre: string;
}
interface Postulacion {
  id: string;
  applicantName: string | null;
  applicantOrganizationName: string | null;
}
interface Fila {
  applicant_person_id: string;
  applicant_organization_id: string;
  registered_by: string;
}

describe("#364 y #314 g2: postular está cerrado (403) y la empresa no recibe el nombre antes de seleccionar", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let maria: Persona;
  let carla: Persona;
  const oportunidades: string[] = [];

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
  /** Las filas que la base guarda para esta oportunidad, leídas como quien la publicó. */
  const filasDe = async (oportunidad: string) =>
    (
      await migrador.query<Fila>(
        `SELECT applicant_person_id, applicant_organization_id, registered_by
           FROM internship_application WHERE opportunity_id = $1 ORDER BY created_at`,
        [oportunidad],
      )
    ).rows;

  /** Una oportunidad publicada de Agrícola, abierta a postular. */
  const publicada = async (titulo: string): Promise<string> => {
    const creada = await pedir("/internships/opportunities", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ kind: "practica", title: titulo }),
    });
    expect(creada.status, await creada.clone().text()).toBe(201);
    const { id } = (await creada.json()) as { id: string };
    oportunidades.push(id);
    const publicar = await pedir(`/internships/opportunities/${id}/actions/publish`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ applicationsCloseOn: "2099-12-31" }),
    });
    expect(publicar.status, await publicar.clone().text()).toBe(200);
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
    await svc.registerFixture(SID_UBB, {
      identityId: CARLA_VT_IDENTITY,
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
    });
    await svc.registerFixture(SID_MARIA_ST, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
    });

    // `vt_identity` y `person` no llevan RLS: se leen sin inquilino.
    const personas = (
      await migrador.sinTenant<{ identidad: string; persona: string; nombre: string }>(
        `SELECT vi.id AS identidad, p.id AS persona, p.full_name AS nombre
           FROM vt_identity vi JOIN person p ON p.id = vi.person_id
          WHERE vi.id = ANY($1::uuid[])`,
        [[MARIA_VT_IDENTITY, CARLA_VT_IDENTITY]],
      )
    ).rows;
    maria = personas.find((p) => p.identidad === MARIA_VT_IDENTITY)!;
    carla = personas.find((p) => p.identidad === CARLA_VT_IDENTITY)!;
    expect(maria, "falta María en el corpus").toBeTruthy();
    expect(carla, "falta Carla en el corpus").toBeTruthy();
    expect(maria.persona).not.toBe(carla.persona);
  });

  afterAll(async () => {
    if (oportunidades.length > 0) {
      // Cascada a internship_application. Ninguna llega a asignación.
      await migrador.query(`DELETE FROM internship_opportunity WHERE id = ANY($1::uuid[])`, [oportunidades]);
    }
    await migrador?.end();
    await app?.close();
    await closePool();
  });

  /** La respuesta de la ruta cerrada, sin el identificador de correlación (es de cada petición). */
  const sinCorrelacion = async (res: Response) => {
    const texto = await res.text();
    const { correlationId: _cadaPeticion, ...resto } =
      ((JSON.parse(texto) as { error?: Record<string, unknown> }).error ?? {});
    return { estado: res.status, ...resto, texto };
  };
  const CERRADA = { estado: 403, code: "VT_AUTH_FORBIDDEN", message: MENSAJE_POSTULACION_CERRADA, details: [] };
  const esperaCerrada = async (res: Response, que: string, nombreQueNoSale?: string) => {
    const { texto, ...r } = await sinCorrelacion(res);
    expect(r, `${que}: ${texto}`).toEqual(CERRADA);
    if (nombreQueNoSale) expect(texto, `${que}: la respuesta trae un nombre`).not.toContain(nombreQueNoSale);
  };

  it("lado UnACh: nombrar a una persona de la UBB en el cuerpo es el mismo 403, sin fila", async () => {
    const oportunidad = await publicada("ZQ-364 práctica, lado UnACh");
    await esperaCerrada(
      await postular(oportunidad, SID_UNACH, { applicantPersonId: carla.persona, motivation: "A nombre de otra." }),
      "UnACh nombra a Carla",
      carla.nombre,
    );
    expect(await filasDe(oportunidad), "la base guardó una postulación").toEqual([]);
  });

  it("lado UBB: nombrar a una persona de UnACh en el cuerpo es el mismo 403, sin fila", async () => {
    const oportunidad = await publicada("ZQ-364 práctica, lado UBB");
    await esperaCerrada(await postular(oportunidad, SID_UBB, { applicantPersonId: maria.persona }), "UBB nombra a María", maria.nombre);
    expect(await filasDe(oportunidad), "la base guardó una postulación").toEqual([]);
  });

  it("no es un oráculo: persona ajena, inexistente, la propia, ninguna o un array dan la MISMA respuesta", async () => {
    const oportunidad = await publicada("ZQ-364 práctica, oráculo");
    const cuerpos: [string, unknown][] = [
      ["ajena", { applicantPersonId: carla.persona }],
      ["inexistente", { applicantPersonId: randomUUID() }],
      ["la propia", { applicantPersonId: maria.persona }],
      ["sin persona", { motivation: "Quiero hacer la práctica." }],
      ["vacío", {}],
      ["array", [{ applicantPersonId: carla.persona }]],
    ];
    const respuestas = [];
    for (const [que, cuerpo] of cuerpos) {
      const { texto, ...r } = await sinCorrelacion(await postular(oportunidad, SID_UNACH, cuerpo));
      expect(texto, `${que}: la respuesta trae el nombre de una persona de otra organización`).not.toContain(carla.nombre);
      respuestas.push(r);
    }
    expect(new Set(respuestas.map((r) => JSON.stringify(r))).size, JSON.stringify(respuestas)).toBe(1);
    expect(respuestas[0]).toEqual(CERRADA);
    expect(await filasDe(oportunidad)).toEqual([]);
  });

  it("con Idempotency-Key tampoco escribe: ni postulación ni reserva de la clave", async () => {
    const oportunidad = await publicada("ZQ-314 práctica, idempotencia");
    const clave = `zq-314-${randomUUID()}`;
    const res = await pedir(`/internships/opportunities/${oportunidad}/applications`, SID_UNACH, {
      method: "POST",
      body: "{}",
      headers: { "Idempotency-Key": clave },
    });
    await esperaCerrada(res, "con Idempotency-Key");
    expect(await filasDe(oportunidad)).toEqual([]);
    const reservas = await migrador.comoOrg<{ n: string }>(
      ORG_UNACH,
      `SELECT count(*) AS n FROM idempotency_record WHERE key = $1`,
      [clave],
    );
    expect(Number(reservas.rows[0]!.n), "la guarda corre después del interceptor de idempotencia").toBe(0);
  });

  it("la misma persona desde OTRA de sus organizaciones: el mismo 403, sin fila", async () => {
    const oportunidad = await publicada("ZQ-364 práctica, dos organizaciones");
    await esperaCerrada(await postular(oportunidad, SID_UNACH, {}), "desde UnACh");
    await esperaCerrada(await postular(oportunidad, SID_MARIA_ST, {}), "desde la Secretaría Técnica");
    expect(await filasDe(oportunidad)).toEqual([]);
  });

  it("RF-009 por los dos lados, con dos postulantes: cada una ve la suya con nombre; quien publica, las dos sin nombre hasta seleccionar (I-30)", async () => {
    const oportunidad = await publicada("ZQ-314 práctica, cada una la suya");
    const sembrar = async (org: string, persona: Persona) =>
      (
        await migrador.comoOrgEIdentidad<{ id: string }>(
          org,
          persona.identidad,
          `INSERT INTO internship_application
             (opportunity_id, applicant_person_id, applicant_organization_id, registered_by)
           VALUES ($1, $2, $3, $4) RETURNING id`,
          [oportunidad, persona.persona, org, persona.identidad],
        )
      ).rows[0]!.id;
    const deMaria = await sembrar(ORG_UNACH, maria);
    await sembrar(ORG_UBB, carla);

    const lista = async (sid: string) =>
      (await (await pedir(`/internships/opportunities/${oportunidad}/applications`, sid)).json()) as Postulacion[];
    expect((await lista(SID_UNACH)).map((p) => p.applicantName)).toEqual([maria.nombre]);
    expect((await lista(SID_UBB)).map((p) => p.applicantName)).toEqual([carla.nombre]);
    const antes = await lista(SID_AGRICOLA);
    expect(antes.map((p) => p.applicantName), "la empresa recibe nombres antes de seleccionar").toEqual([null, null]);
    expect(antes.every((p) => p.applicantOrganizationName), "la institución que acompaña sí se ve").toBe(true);

    const elige = await pedir(`/internships/applications/${deMaria}/actions/select`, SID_AGRICOLA, {
      method: "POST",
      body: "{}",
    });
    expect(elige.status, await elige.clone().text()).toBe(200);
    // Seleccionada, recibe ese nombre y sólo ése.
    const despues = await lista(SID_AGRICOLA);
    expect(despues.map((p) => p.applicantName).sort()).toEqual([maria.nombre, null].sort());
    expect(JSON.stringify(despues), "el nombre de la no seleccionada viaja").not.toContain(carla.nombre);
  });
});
