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
/** Carla: SEGUNDA persona de la universidad A (idempotencia, H-1 del CONTRA). */
const SID_CARLA_A = "c3640000-0000-4000-8000-00000000a004";
/** Mónica: UNA persona con membresías en A y en B (H-2 del CONTRA). */
const SID_MONICA_A = "c3640000-0000-4000-8000-00000000a005";
const SID_MONICA_B = "c3640000-0000-4000-8000-00000000a006";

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

  const CARLA = { persona: randomUUID(), identidad: randomUUID(), membresia: randomUUID(), nombre: `${MARCA} Carla de A` };
  const MONICA = {
    persona: randomUUID(),
    identidad: randomUUID(),
    enA: randomUUID(),
    enB: randomUUID(),
    nombre: `${MARCA} Mónica de A y B`,
  };

  /** Una persona que NO tiene identidad: no es nadie de la sesión. */
  const PERSONA_SUELTA = randomUUID();
  const NOMBRE_SUELTA = `${MARCA} Persona Suelta`;

  /**
   * O1: donde se prueba casi todo. O2: el `applicantPersonId` propio y explícito.
   * O3: idempotencia entre dos personas. O4: una persona con dos membresías.
   * O5: la forma de `applicantPersonId`.
   */
  let o1 = "";
  let o2 = "";
  let o3 = "";
  let o4 = "";
  let o5 = "";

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
    for (const x of [CARLA, MONICA]) {
      await migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [x.persona, x.nombre]);
      await migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [x.identidad, x.persona]);
    }
    const membresia = (id: string, identidad: string, org: string) =>
      migrador.comoOrg(
        org,
        `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
         VALUES ($1, $2, $3, 'gestor_institucional', 'active')`,
        [id, identidad, org],
      );
    await membresia(CARLA.membresia, CARLA.identidad, UNI_A.org);
    await membresia(MONICA.enA, MONICA.identidad, UNI_A.org);
    await membresia(MONICA.enB, MONICA.identidad, UNI_B.org);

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
    await svc.registerFixture(SID_CARLA_A, {
      identityId: CARLA.identidad,
      organizationId: UNI_A.org,
      membershipId: CARLA.membresia,
    });
    await svc.registerFixture(SID_MONICA_A, { identityId: MONICA.identidad, organizationId: UNI_A.org, membershipId: MONICA.enA });
    await svc.registerFixture(SID_MONICA_B, { identityId: MONICA.identidad, organizationId: UNI_B.org, membershipId: MONICA.enB });

    o1 = await oportunidadPublicada("Práctica en cadena de frío");
    o2 = await oportunidadPublicada("Tesis de poscosecha");
    o3 = await oportunidadPublicada("Práctica con clave repetida");
    o4 = await oportunidadPublicada("Práctica para quien está en dos organizaciones");
    o5 = await oportunidadPublicada("Práctica para la forma del campo");
  });

  afterAll(async () => {
    const oportunidades = [o1, o2, o3, o4, o5].filter(Boolean);
    await migrador.comoOrg(EMPRESA.org, `DELETE FROM internship_opportunity WHERE id = ANY ($1::uuid[])`, [oportunidades]);
    const identidades = [...propias.map((o) => o.identidad), CARLA.identidad, MONICA.identidad];
    const personas = [...propias.map((o) => o.persona), CARLA.persona, MONICA.persona, PERSONA_SUELTA];
    // Las sesiones antes que las membresías: `vt_session` las referencia.
    await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = ANY ($1::uuid[])`, [identidades]);
    for (const o of propias) {
      await migrador.comoOrg(o.org, `DELETE FROM audit_event WHERE organization_id = $1`, [o.org]);
      await migrador.comoOrg(o.org, `DELETE FROM idempotency_record WHERE organization_id = $1`, [o.org]);
      await migrador.comoOrg(o.org, `DELETE FROM membership WHERE organization_id = $1`, [o.org]);
    }
    await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = ANY ($1::uuid[])`, [identidades]);
    await migrador.sinTenant(`DELETE FROM person WHERE id = ANY ($1::uuid[])`, [personas]);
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
    expect(((await res.json()) as { error: { message: string } }).error.message).toMatch(/Ya postulaste/);
    expect((await filas(o1)).length).toBe(2);
  });

  // ------------------------------------------------------ CONTRA de #364

  it("H-1: dos personas de la misma organización con la misma clave de idempotencia no comparten respuesta", async () => {
    const clave = `zq364-${randomUUID()}`;
    const conClave = (sid: string) =>
      pedir(`/internships/opportunities/${o3}/applications`, sid, {
        method: "POST",
        body: JSON.stringify({ motivation: "m" }),
        headers: { "idempotency-key": clave },
      });

    const ana = await conClave(SID_UNI_A);
    expect(ana.status, await ana.clone().text()).toBe(201);

    // El reintento de Ana sí recibe lo guardado: la idempotencia sigue viva.
    const reintento = await conClave(SID_UNI_A);
    expect(reintento.status).toBe(201);
    expect(await reintento.json()).toEqual(await ana.json());

    // Carla, con la misma clave y el mismo cuerpo, NO recibe la respuesta de Ana.
    const carla = await conClave(SID_CARLA_A);
    const { status, cuerpo, texto } = await comparable(carla);
    expect(status, texto).toBe(409);
    expect(cuerpo.error).toMatchObject({ code: "VT_CONFLICT" });
    expect(String(cuerpo.error.message)).toMatch(/clave de idempotencia ya se usó/i);
    expect(texto, "nada de la postulación de Ana").not.toContain(UNI_A.nombre);
    expect(await filas(o3), "una fila, la de Ana; la de Carla no se dio por hecha").toEqual([
      { applicant_person_id: UNI_A.persona, applicant_organization_id: UNI_A.org, registered_by: UNI_A.identidad },
    ]);

    // Con una clave suya, Carla postula.
    const propia = await pedir(`/internships/opportunities/${o3}/applications`, SID_CARLA_A, {
      method: "POST",
      body: JSON.stringify({ motivation: "m" }),
      headers: { "idempotency-key": `zq364-${randomUUID()}` },
    });
    expect(propia.status, await propia.clone().text()).toBe(201);
    expect((await filas(o3)).map((f) => f.applicant_person_id).sort()).toEqual([UNI_A.persona, CARLA.persona].sort());
  });

  it("H-2: la misma persona desde su OTRA organización es 409 con frase, no 500, y no nombra a la primera", async () => {
    const desdeA = await postular(o4, SID_MONICA_A, {});
    expect(desdeA.status, await desdeA.clone().text()).toBe(201);

    const desdeB = await postular(o4, SID_MONICA_B, {});
    const { status, cuerpo, texto } = await comparable(desdeB);
    expect(status, texto).toBe(409);
    expect(cuerpo.error).toMatchObject({ code: "VT_CONFLICT" });
    expect(String(cuerpo.error.message)).toMatch(/Ya postulaste a esta oportunidad.*más de una organización/);
    expect(texto, "sin nombres internos").not.toMatch(/internship_|applicant_|23505/);
    expect(texto, "sin la otra organización").not.toContain(UNI_A.org);
    expect(texto).not.toContain(`${MARCA} universidad`);
    expect(await filas(o4)).toEqual([
      { applicant_person_id: MONICA.persona, applicant_organization_id: UNI_A.org, registered_by: MONICA.identidad },
    ]);
  });

  it("H-3: la forma de applicantPersonId es la del contrato (texto uuid)", async () => {
    const rechazo = async (valor: unknown, nombre: string) => {
      const r = await comparable(await postular(o5, SID_UNI_B, { applicantPersonId: valor }));
      expect(r.status, `${nombre}: ${r.texto}`).toBe(400);
      expect(r.cuerpo.error, nombre).toMatchObject({
        code: "VT_VALIDATION_FAILED",
        details: [{ field: "applicantPersonId" }],
      });
      return r.cuerpo;
    };
    const ajena = await rechazo(UNI_A.persona, "persona ajena");
    // Una lista con la persona propia, anidada, un número, un booleano, un
    // objeto: rechazados con EXACTAMENTE la respuesta de la persona ajena.
    for (const [valor, nombre] of [
      [[UNI_B.persona], "lista con la propia"],
      [[[UNI_B.persona]], "lista anidada con la propia"],
      [364, "número"],
      [true, "booleano"],
      [{ id: UNI_B.persona }, "objeto"],
    ] as const) {
      expect(await rechazo(valor, nombre), nombre).toEqual(ajena);
    }
    expect(await filas(o5), "nada escrito").toEqual([]);

    // Sólo espacios cuenta como omitido: postula la persona de la sesión.
    const vacio = await postular(o5, SID_UNI_B, { applicantPersonId: "   " });
    expect(vacio.status, await vacio.clone().text()).toBe(201);
    // Y su propio uuid en MAYÚSCULAS y con espacios es ella misma (ya postuló: 409, no 400).
    const mayusculas = await postular(o5, SID_UNI_B, { applicantPersonId: `  ${UNI_B.persona.toUpperCase()} ` });
    expect(mayusculas.status, await mayusculas.clone().text()).toBe(409);
    // "" también es omitido, desde otra persona: postula Ana.
    const cadenaVacia = await postular(o5, SID_UNI_A, { applicantPersonId: "" });
    expect(cadenaVacia.status, await cadenaVacia.clone().text()).toBe(201);
    expect((await filas(o5)).map((f) => f.applicant_person_id).sort()).toEqual([UNI_A.persona, UNI_B.persona].sort());
  });
});
