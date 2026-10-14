/**
 * #364 — quién postula a una práctica lo dice la SESIÓN, nunca el cuerpo.
 *
 * Lo encontró el CONTRA del concilio del 14-10-2026 (acta
 * `gobernanza/gates/CONCILIO_2026-10-14_ACTA.md`, #314 grupo 2): el alta de una
 * postulación tomaba `applicantPersonId` del cuerpo y sólo miraba que esa
 * persona existiera en `person`. Cualquiera con una membresía activa podía
 * postular a nombre de una persona de OTRA organización, sin que ella lo
 * supiera, y el 201 le devolvía su nombre completo: `person` no lleva RLS, así
 * que el servicio era la única barrera y no ponía ninguna.
 *
 * Mientras el dueño no decida quién postula —la estudiante con cuenta propia o
 * la institución en su nombre (#314, grupo 2)— la postulante es la persona de
 * la sesión, en la organización del contexto (ADR-026). Un cuerpo que nombra a
 * alguien es 400 y no se mira a quién nombra.
 *
 * Tres organizaciones del corpus, como en `practicas-http.test.ts`: la que
 * publica (Agrícola Las Vegas) y DOS que postulan (UnACh y la UBB), para probar
 * el hueco por los dos lados.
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
interface ErrorDelApi {
  error: { code: string; message: string; details?: Record<string, string>[] };
}

describe("#364: la persona que postula sale de la sesión, no del cuerpo", () => {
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

  it("lado UnACh: la gestora de UnACh no postula a una persona de la UBB", async () => {
    const oportunidad = await publicada("ZQ-364 práctica, lado UnACh");
    const res = await postular(oportunidad, SID_UNACH, {
      applicantPersonId: carla.persona,
      motivation: "Postulación a nombre de otra persona.",
    });
    const texto = await res.clone().text();
    expect(res.status, `respuesta: ${texto}`).toBe(400);
    const { error } = (await res.json()) as ErrorDelApi;
    expect(error.code).toBe("VT_VALIDATION_FAILED");
    expect(error.details).toEqual([{ field: "applicantPersonId" }]);
    expect(await filasDe(oportunidad), "la base guardó una postulación a nombre de otra persona").toEqual([]);
  });

  it("lado UBB: la gestora de la UBB tampoco postula a una persona de UnACh", async () => {
    const oportunidad = await publicada("ZQ-364 práctica, lado UBB");
    const res = await postular(oportunidad, SID_UBB, { applicantPersonId: maria.persona });
    const texto = await res.clone().text();
    expect(res.status, `respuesta: ${texto}`).toBe(400);
    expect(((await res.json()) as ErrorDelApi).error.code).toBe("VT_VALIDATION_FAILED");
    expect(await filasDe(oportunidad), "la base guardó una postulación a nombre de otra persona").toEqual([]);
  });

  it("`person` no se lee fuera de su alcance: una persona ajena y una inexistente reciben la misma respuesta, sin nombre", async () => {
    /*
     * Antes del arreglo esto era un oráculo: la persona ajena daba 201 con su
     * nombre completo en `applicantName` y la inexistente, 404. Cualquiera con
     * una membresía podía comprobar qué identificadores son personas de la
     * plataforma y leer cómo se llaman.
     */
    const oportunidad = await publicada("ZQ-364 práctica, oráculo");
    const ajena = await postular(oportunidad, SID_UNACH, { applicantPersonId: carla.persona });
    const inexistente = await postular(oportunidad, SID_UNACH, { applicantPersonId: randomUUID() });
    const textoAjena = await ajena.text();
    const textoInexistente = await inexistente.text();

    const ambas = `ajena: ${textoAjena}\ninexistente: ${textoInexistente}`;

    expect(textoAjena, "la respuesta trae el nombre de una persona de otra organización").not.toContain(carla.nombre);
    expect(ajena.status, ambas).toBe(inexistente.status);
    expect(ajena.status, ambas).toBe(400);
    // El identificador de correlación es de cada petición; lo demás, idéntico.
    const sinCorrelacion = (texto: string) => {
      const { correlationId: _cadaPeticion, ...resto } =
        ((JSON.parse(texto) as { error?: Record<string, unknown> }).error ?? {});
      return resto;
    };
    expect(sinCorrelacion(textoAjena), ambas).toEqual(sinCorrelacion(textoInexistente));
    expect(await filasDe(oportunidad)).toEqual([]);
  });

  it("cada sesión postula a SU persona, en SU organización, y la otra parte no la ve", async () => {
    const oportunidad = await publicada("ZQ-364 práctica, cada una la suya");

    const deMaria = await postular(oportunidad, SID_UNACH, { motivation: "Quiero hacer la práctica." });
    expect(deMaria.status, await deMaria.clone().text()).toBe(201);
    const deCarla = await postular(oportunidad, SID_UBB, {});
    expect(deCarla.status, await deCarla.clone().text()).toBe(201);

    // La base: la persona y la organización salen de cada sesión.
    expect(await filasDe(oportunidad)).toEqual([
      { applicant_person_id: maria.persona, applicant_organization_id: ORG_UNACH, registered_by: MARIA_VT_IDENTITY },
      { applicant_person_id: carla.persona, applicant_organization_id: ORG_UBB, registered_by: CARLA_VT_IDENTITY },
    ]);

    // RF-009 por los dos lados: cada postulante ve la suya y no la de la otra.
    const veUnach = (await (await pedir(`/internships/opportunities/${oportunidad}/applications`, SID_UNACH)).json()) as Postulacion[];
    expect(veUnach.map((p) => p.applicantName)).toEqual([maria.nombre]);
    const veUbb = (await (await pedir(`/internships/opportunities/${oportunidad}/applications`, SID_UBB)).json()) as Postulacion[];
    expect(veUbb.map((p) => p.applicantName)).toEqual([carla.nombre]);
    // Y quien publicó ve las dos, para poder seleccionar.
    const veAgricola = (await (await pedir(`/internships/opportunities/${oportunidad}/applications`, SID_AGRICOLA)).json()) as Postulacion[];
    expect(veAgricola.map((p) => p.applicantName).sort()).toEqual([maria.nombre, carla.nombre].sort());

    // El 201 de Carla tampoco le enseñó la de María.
    const respuestaCarla = (await deCarla.json()) as Postulacion[];
    expect(respuestaCarla.map((p) => p.applicantName)).toEqual([carla.nombre]);

    // Postular dos veces la misma persona sigue siendo 409.
    const otraVez = await postular(oportunidad, SID_UNACH, {});
    expect(otraVez.status, await otraVez.clone().text()).toBe(409);
  });

  it("la misma persona desde OTRA de sus organizaciones no postula dos veces: 409 con mensaje, no 500", async () => {
    // Desde la Secretaría Técnica la RLS no deja ver la postulación que María
    // registró desde UnACh; la que lo impide es la UNIQUE de 0019.
    const oportunidad = await publicada("ZQ-364 práctica, dos organizaciones");
    const desdeUnach = await postular(oportunidad, SID_UNACH, {});
    expect(desdeUnach.status, await desdeUnach.clone().text()).toBe(201);
    const desdeSt = await postular(oportunidad, SID_MARIA_ST, {});
    const texto = await desdeSt.clone().text();
    expect(desdeSt.status, texto).toBe(409);
    expect(((await desdeSt.json()) as ErrorDelApi).error.message).toMatch(/Ya postulaste/);
    expect(texto, "el error deja ver el nombre de una restricción").not.toMatch(/internship_application/);
    expect(await filasDe(oportunidad)).toEqual([
      { applicant_person_id: maria.persona, applicant_organization_id: ORG_UNACH, registered_by: MARIA_VT_IDENTITY },
    ]);
  });

  it("nombrar a la PROPIA persona en el cuerpo también es 400: el campo no existe", async () => {
    // Si se aceptara cuando coincide con la sesión, el campo volvería a ser una
    // entrada que el servidor compara, y la diferencia de respuesta entre
    // «soy yo» y «no soy yo» diría de quién es cada identificador.
    const oportunidad = await publicada("ZQ-364 práctica, la propia en el cuerpo");
    const res = await postular(oportunidad, SID_UNACH, { applicantPersonId: maria.persona });
    expect(res.status, await res.clone().text()).toBe(400);
    expect(await filasDe(oportunidad)).toEqual([]);
  });

  it("un cuerpo que es un array (con el campo dentro) es 400 y no crea fila (CONTRA de #364)", async () => {
    const oportunidad = await publicada("ZQ-364 práctica, cuerpo array");
    const res = await postular(oportunidad, SID_UNACH, [{ applicantPersonId: carla.persona }]);
    expect(res.status, await res.clone().text()).toBe(400);
    expect(await filasDe(oportunidad)).toEqual([]);
  });
});
