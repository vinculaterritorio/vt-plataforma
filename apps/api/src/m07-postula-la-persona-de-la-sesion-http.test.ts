/**
 * M07 — postular a una práctica la hace LA PERSONA DE LA SESIÓN (#364), por HTTP
 * y con PostgreSQL real.
 *
 * El hueco, medido antes del arreglo: `POST /internships/opportunities/{id}/
 * applications` tomaba `applicantPersonId` del cuerpo y el servicio sólo
 * comprobaba que esa persona existiera en `person` (tabla sin RLS). Quien
 * tuviera `internship.apply` postulaba en nombre de CUALQUIER persona, también
 * de otra organización, y el 404 «Esa persona no existe» delataba qué ids de
 * persona existen en toda la plataforma.
 *
 * Decisión del concilio del 14-10-2026 (ADR-026: nada de identidad viaja del
 * cliente como autoridad): la postulante es la persona de la sesión. Un
 * `applicantPersonId` distinto se rechaza con 400 sin escribir nada; el mismo se
 * acepta por compatibilidad. QUIÉN postula en el producto (#314, grupo 2) sigue
 * sin decidir: esto sólo cierra la suplantación.
 *
 * Las organizaciones, personas y sesiones son PROPIAS de la prueba y se retiran
 * al terminar. Las pruebas van EN ORDEN.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const SID_EMPRESA = "c3640000-0000-4000-8000-00000000a001";
const SID_UNI_A = "c3640000-0000-4000-8000-00000000a002";
const SID_UNI_B = "c3640000-0000-4000-8000-00000000a003";

const MARCA = `pos-${Date.now().toString(36)}`;
const enDias = (n: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

interface Postulacion {
  id: string;
  applicantName: string | null;
  applicantOrganizationName: string | null;
}

describe("M07: la postulación la hace la persona de la sesión (#364)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  const alguien = (kind: string, rol: string, sid: string, nombre: string) => ({
    org: randomUUID(),
    persona: randomUUID(),
    identidad: randomUUID(),
    membresia: randomUUID(),
    kind,
    rol,
    sid,
    nombre: `${MARCA} ${nombre}`,
  });
  const EMPRESA = alguien("empresa", "representante_empresarial", SID_EMPRESA, "Empresa Publica");
  const UNI_A = alguien("universidad", "gestor_institucional", SID_UNI_A, "Ana de A");
  const UNI_B = alguien("universidad", "gestor_institucional", SID_UNI_B, "Berta de B");
  const propias = [EMPRESA, UNI_A, UNI_B];

  /** Una persona que NO tiene identidad: no es nadie de la sesión. */
  const PERSONA_SUELTA = randomUUID();
  const NOMBRE_SUELTA = `${MARCA} Persona Suelta`;

  /** O1: donde se prueba casi todo. O2: el `applicantPersonId` propio y explícito. */
  let o1 = "";
  let o2 = "";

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

  /** Las filas de una oportunidad tal como las guarda la base (leídas como quien publicó). */
  const filas = async (oportunidad: string) =>
    (
      await migrador.comoOrg<{
        applicant_person_id: string;
        applicant_organization_id: string;
        registered_by: string;
      }>(
        EMPRESA.org,
        `SELECT applicant_person_id, applicant_organization_id, registered_by
           FROM internship_application WHERE opportunity_id = $1 ORDER BY created_at`,
        [oportunidad],
      )
    ).rows;

  /** El cuerpo de error comparable: todo menos `correlationId`. */
  const comparable = async (res: Response) => {
    const texto = await res.text();
    const cuerpo = JSON.parse(texto) as { error?: Record<string, unknown> };
    const error = { ...(cuerpo.error ?? {}) };
    delete error.correlationId;
    return { status: res.status, cuerpo: { ...cuerpo, error }, texto };
  };

  const oportunidadPublicada = async (titulo: string) => {
    const creada = await pedir("/internships/opportunities", SID_EMPRESA, {
      method: "POST",
      body: JSON.stringify({ kind: "practica", title: `${MARCA} ${titulo}` }),
    });
    expect(creada.status, await creada.clone().text()).toBe(201);
    const id = ((await creada.json()) as { id: string }).id;
    const publicada = await pedir(`/internships/opportunities/${id}/actions/publish`, SID_EMPRESA, {
      method: "POST",
      body: JSON.stringify({ applicationsCloseOn: enDias(30) }),
    });
    expect(publicada.status, await publicada.clone().text()).toBe(200);
    return id;
  };

  beforeAll(async () => {
    migrador = migradorConTenant(EMPRESA.org, URL_MIGRADOR);
    for (const o of propias) {
      await migrador.sinTenant(`INSERT INTO organization (id, legal_name, kind) VALUES ($1, $2, $3)`, [
        o.org,
        `${MARCA} ${o.kind} ${o.org.slice(0, 6)}`,
        o.kind,
      ]);
      await migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [o.persona, o.nombre]);
      await migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [o.identidad, o.persona]);
      await migrador.comoOrg(
        o.org,
        `INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES ($1, $2, $3, $4, 'active')`,
        [o.membresia, o.identidad, o.org, o.rol],
      );
    }
    await migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [PERSONA_SUELTA, NOMBRE_SUELTA]);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    for (const o of propias) {
      await svc.registerFixture(o.sid, { identityId: o.identidad, organizationId: o.org, membershipId: o.membresia });
    }

    o1 = await oportunidadPublicada("Práctica en cadena de frío");
    o2 = await oportunidadPublicada("Tesis de poscosecha");
  });

  afterAll(async () => {
    const oportunidades = [o1, o2].filter(Boolean);
    await migrador.comoOrg(EMPRESA.org, `DELETE FROM internship_opportunity WHERE id = ANY ($1::uuid[])`, [oportunidades]);
    for (const o of propias) {
      await migrador.comoOrg(o.org, `DELETE FROM audit_event WHERE organization_id = $1`, [o.org]);
    }
    for (const o of propias) {
      await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [o.identidad]);
      await migrador.comoOrg(o.org, `DELETE FROM membership WHERE id = $1`, [o.membresia]);
      await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [o.identidad]);
      await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [o.persona]);
    }
    await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [PERSONA_SUELTA]);
    await migrador.sinTenant(`DELETE FROM organization WHERE id = ANY ($1::uuid[])`, [propias.map((o) => o.org)]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  // ---------------------------------------------------------------- el hueco

  it("A no postula a la persona de B: 400 que nombra el campo, y no se escribe nada", async () => {
    const res = await postular(o1, SID_UNI_A, { applicantPersonId: UNI_B.persona, motivation: "suplantación" });
    const { status, cuerpo, texto } = await comparable(res);
    expect(status, texto).toBe(400);
    expect(cuerpo.error).toMatchObject({
      code: "VT_VALIDATION_FAILED",
      details: [expect.objectContaining({ field: "applicantPersonId" })],
    });
    expect(String(cuerpo.error.message)).toMatch(/persona de la sesión/i);
    expect(texto, "el rechazo no nombra a nadie").not.toContain(UNI_B.nombre);
    expect(await filas(o1), "nada escrito").toEqual([]);
  });

  it("por el otro lado: B no postula a la persona de A", async () => {
    const res = await postular(o1, SID_UNI_B, { applicantPersonId: UNI_A.persona });
    const { status, cuerpo, texto } = await comparable(res);
    expect(status, texto).toBe(400);
    expect(cuerpo.error).toMatchObject({ code: "VT_VALIDATION_FAILED", details: [{ field: "applicantPersonId" }] });
    expect(texto).not.toContain(UNI_A.nombre);
    expect(await filas(o1)).toEqual([]);
  });

  it("una persona sin identidad, una inexistente y una de otra organización reciben la MISMA respuesta: `person` no se sondea", async () => {
    const ajena = await comparable(await postular(o1, SID_UNI_A, { applicantPersonId: UNI_B.persona }));
    const suelta = await comparable(await postular(o1, SID_UNI_A, { applicantPersonId: PERSONA_SUELTA }));
    const inexistente = await comparable(await postular(o1, SID_UNI_A, { applicantPersonId: randomUUID() }));
    expect(suelta.cuerpo).toEqual(ajena.cuerpo);
    expect(inexistente.cuerpo).toEqual(ajena.cuerpo);
    expect([ajena.status, suelta.status, inexistente.status]).toEqual([400, 400, 400]);
    expect(suelta.texto).not.toContain(NOMBRE_SUELTA);
    expect(await filas(o1)).toEqual([]);
  });

  // ------------------------------------------------------- lo que sí se hace

  it("sin applicantPersonId postula la persona de la sesión, a nombre de su organización", async () => {
    const res = await postular(o1, SID_UNI_A, { motivation: "Quiere trabajar en cadena de frío." });
    expect(res.status, await res.clone().text()).toBe(201);
    const lista = (await res.json()) as Postulacion[];
    expect(lista.map((p) => p.applicantName)).toEqual([UNI_A.nombre]);
    expect(await filas(o1)).toEqual([
      { applicant_person_id: UNI_A.persona, applicant_organization_id: UNI_A.org, registered_by: UNI_A.identidad },
    ]);
  });

  it("con su PROPIO applicantPersonId se acepta (compatibilidad)", async () => {
    const res = await postular(o2, SID_UNI_B, { applicantPersonId: UNI_B.persona });
    expect(res.status, await res.clone().text()).toBe(201);
    expect(await filas(o2)).toEqual([
      { applicant_person_id: UNI_B.persona, applicant_organization_id: UNI_B.org, registered_by: UNI_B.identidad },
    ]);
  });

  it("B postula por sí misma a O1, y cada universidad ve sólo la suya; la empresa ve las dos (RF-009)", async () => {
    const res = await postular(o1, SID_UNI_B, {});
    expect(res.status, await res.clone().text()).toBe(201);
    const respuestaB = (await res.json()) as Postulacion[];
    expect(respuestaB.map((p) => p.applicantName), "la respuesta del alta no trae a la persona de A").toEqual([
      UNI_B.nombre,
    ]);

    const ve = async (sid: string) =>
      ((await (await pedir(`/internships/opportunities/${o1}/applications`, sid)).json()) as Postulacion[])
        .map((p) => p.applicantName)
        .sort();
    expect(await ve(SID_UNI_A)).toEqual([UNI_A.nombre]);
    expect(await ve(SID_UNI_B)).toEqual([UNI_B.nombre]);
    expect(await ve(SID_EMPRESA)).toEqual([UNI_A.nombre, UNI_B.nombre].sort());
  });

  it("postular dos veces la misma persona sigue siendo 409", async () => {
    const res = await postular(o1, SID_UNI_A, {});
    expect(res.status, await res.clone().text()).toBe(409);
    expect((await filas(o1)).length).toBe(2);
  });
});
