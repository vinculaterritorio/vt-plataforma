/**
 * #005 — el formulario del canal territorial: por HTTP, con PostgreSQL real y
 * con el contexto REAL de cada ruta: la sesión es una fila de `vt_session`, el
 * tipo de la organización lo lee el servidor por el mismo JOIN que el nombre, y
 * la atribución la fija la sesión, jamás el cliente (FR-006, ADR-026).
 *
 * QUÉ SE MIDE
 *
 *  A · El alta completa (FR-001): 201, atribuida a la organización territorial
 *      de la sesión con `origin = 'canal_formulario'`, comuna/sector/correo/
 *      deseo guardados, `visibility` privada pese al deseo (FR-003, FR-021) y
 *      texto original verbatim (SC-002). Lo que el cuerpo mande sobre la
 *      organización no mueve la atribución.
 *  B · La completitud del envío: sin comuna, sin sector o sin correo —y comuna
 *      o sector fuera de catálogo— es un 400 que nombra el campo, y la base no
 *      gana ninguna fila. El formulario se envía completo o no se envía.
 *  C · Quien no es: una universidad recibe 403 y no queda nada; una empresa
 *      crea, pero su alta nace `plataforma` y los campos del canal que mande
 *      se ignoran — el origen lo fija la sesión.
 *  D · FR-010: para una organización ajena el borrador del canal responde el
 *      MISMO 404 que una necesidad inexistente, indistinguible byte a byte.
 *  E · Idempotencia (#005, T009): dos POST con la misma `Idempotency-Key`
 *      devuelven el mismo borrador con 201 y una sola fila existe; sin
 *      cabecera, cada POST crea.
 *  F · El deseo de visibilidad se guarda tal cual y la vigente sigue privada;
 *      sin deseo, `desired_visibility` queda vacío y la vigente, privada.
 *
 * El corpus es el de db/seed-dev.sql: Carla Muñoz (…033) es gestora regional
 * de la Corporación Territorial de Chillán (…006, territorial, CUT 16101),
 * sembrada por T001; los sectores los sembró la 0121 (T005); la idempotencia
 * la 0123 (T009); el disparador de la 0120 (T004) es la segunda llave.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { validarContraContrato } from "./pruebas/contrato";
import { enOrganizacion } from "./pruebas/en-organizacion";
import {
  CARLA_VT_IDENTITY,
  MARIA_VT_IDENTITY,
  MEMBERSHIP_CARLA_CHILLAN,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_TERRITORIAL_CHILLAN,
  ORG_UNACH,
  RODRIGO_VT_IDENTITY,
} from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const RUN = `r005-${Date.now().toString(36)}`;
const CUT_CHILLAN = "16101";
const SECTOR_DEL_CASO = "salud";
const CORREO_DEL_CASO = "gestion@corporacionchillan.cl";
/** Una comuna con forma de CUT que no está en el catálogo de Chile. */
const CUT_INEXISTENTE = "99999";
/** Un sector que no sembró la 0121. */
const SECTOR_AJENO = "mineria";
const UUID_INEXISTENTE = "00500000-0000-4000-8000-00000000f00f";

const SID_TERRITORIAL = "00500000-0000-4000-8000-00000000d001";
const SID_EMPRESA = "00500000-0000-4000-8000-00000000d002";
const SID_UNIVERSIDAD = "00500000-0000-4000-8000-00000000d003";

interface Sobre {
  error?: { code?: string; message?: string; details?: Array<Record<string, string>> };
}

/** El texto del problema del caso A: tildes, ñ, saltos, comillas latinas, signos. */
const TEXTO_DEL_CASO =
  "Problema de salud en Chillán.\n\n«El centro de salud del sector» atiende a 30 familias afectadas (est. 2026). ¡Urge una solución!";

interface FilaDeNeed {
  id: string;
  organization_id: string;
  created_by: string;
  title: string;
  description: string;
  original_text: string | null;
  commune_cut: string | null;
  origin: string;
  desired_visibility: string | null;
  sector_code: string | null;
  contact_email: string | null;
  beneficiary_kind: string | null;
  urgency: string | null;
  visibility: string;
  status: string;
}

describe("#005: formulario del canal territorial (HTTP real, PG real)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;

  /** Las necesidades creadas por la corrida, por organización dueña. */
  const creadas: Array<{ org: string; id: string }> = [];

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  const postNeeds = (sid: string, cuerpo: unknown, cabeceras: Record<string, string> = {}) =>
    pedir("/needs", sid, { method: "POST", body: JSON.stringify(cuerpo ?? {}), headers: cabeceras });

  const filaEnBase = async (org: string, id: string): Promise<FilaDeNeed | undefined> =>
    (
      await enOrganizacion<FilaDeNeed>(
        migrador,
        org,
        `SELECT id, organization_id, created_by, title, description, original_text,
                commune_cut, origin, desired_visibility, sector_code, contact_email,
                beneficiary_kind, urgency, visibility, status
           FROM need WHERE id = $1`,
        [id],
      )
    ).rows[0];

  const cuantasConEsteRun = async (org: string) =>
    (
      await enOrganizacion<{ n: number }>(
        migrador,
        org,
        `SELECT count(*)::int AS n FROM need WHERE organization_id = $1 AND title LIKE $2`,
        [org, `${RUN}%`],
      )
    ).rows[0]!.n;

  /** La misma comparación que `gobierno-regional-observa`: cuerpo ya leído, sin ids ni correlación. */
  const sinCorrelacion = (cuerpo: unknown) =>
    JSON.stringify(cuerpo).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>");

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 2 });
    await migrador.query(`DELETE FROM vt_session WHERE id = ANY($1::uuid[])`, [
      [SID_TERRITORIAL, SID_EMPRESA, SID_UNIVERSIDAD],
    ]);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_TERRITORIAL, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
      organizationId: ORG_TERRITORIAL_CHILLAN,
      membershipId: MEMBERSHIP_CARLA_CHILLAN,
      role: "gestor_regional",
    });
    await svc.registerFixture(SID_EMPRESA, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await svc.registerFixture(SID_UNIVERSIDAD, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
  });

  afterAll(async () => {
    try {
      // `need_idempotencia.need_id` referencia a `need` sin CASCADE (0123):
      // la clave se borra ANTES que el borrador.
      for (const { org, id } of creadas) {
        await enOrganizacion(migrador, org, `DELETE FROM need_idempotencia WHERE need_id = $1`, [id]);
        await enOrganizacion(migrador, org, `DELETE FROM field_origin WHERE subject_id = $1`, [id]);
        await enOrganizacion(migrador, org, `DELETE FROM need WHERE id = $1`, [id]);
      }
      await migrador.query(`DELETE FROM vt_session WHERE id = ANY($1::uuid[])`, [
        [SID_TERRITORIAL, SID_EMPRESA, SID_UNIVERSIDAD],
      ]);
      expect(await cuantasConEsteRun(ORG_TERRITORIAL_CHILLAN)).toBe(0);
      expect(await cuantasConEsteRun(ORG_AGRICOLA_LAS_VEGAS)).toBe(0);
    } finally {
      await migrador.end();
      await app.close();
      await closePool();
    }
  });

  // ─────────────────────────────────────────── A · el alta completa
  describe("A · el gestor territorial envía el formulario completo", () => {
    it("A1 · 201 atribuido a su organización, origin del canal, deseo guardado y visibilidad privada (FR-001, FR-003, FR-021)", async () => {
      const res = await postNeeds(SID_TERRITORIAL, {
        title: `${RUN} acceso a salud`,
        description: TEXTO_DEL_CASO,
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
        desiredVisibility: "public",
      });
      expect(res.status).toBe(201);
      const cuerpo = (await res.json()) as { id: string; status: string; visibility: string; communeCut: string | null };
      validarContraContrato("post", "/needs", 201, cuerpo);
      expect(cuerpo.status).toBe("draft");
      expect(cuerpo.communeCut).toBe(CUT_CHILLAN);
      creadas.push({ org: ORG_TERRITORIAL_CHILLAN, id: cuerpo.id });

      const fila = await filaEnBase(ORG_TERRITORIAL_CHILLAN, cuerpo.id);
      expect(fila, "la fila existe y es de la organización de la sesión").toBeDefined();
      expect(fila!.organization_id).toBe(ORG_TERRITORIAL_CHILLAN);
      expect(fila!.created_by).toBe(CARLA_VT_IDENTITY);
      expect(fila!.origin).toBe("canal_formulario");
      expect(fila!.commune_cut).toBe(CUT_CHILLAN);
      expect(fila!.sector_code).toBe(SECTOR_DEL_CASO);
      expect(fila!.contact_email).toBe(CORREO_DEL_CASO);
      expect(fila!.beneficiary_kind).toBe("personas");
      expect(fila!.urgency).toBe("media");
      expect(fila!.desired_visibility).toBe("public");
      expect(fila!.visibility, "el deseo no es la visibilidad vigente").toBe("private");
      expect(fila!.status).toBe("draft");
    });

    it("A2 · lo que el cuerpo mande sobre la organización no mueve la atribución (FR-006, ADR-026)", async () => {
      const res = await postNeeds(SID_TERRITORIAL, {
        title: `${RUN} atribución de sesión`,
        description: "texto de origen",
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
        organizationId: ORG_AGRICOLA_LAS_VEGAS,
        organizationKind: "empresa",
        membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      });
      expect(res.status).toBe(201);
      const { id } = (await res.json()) as { id: string };
      creadas.push({ org: ORG_TERRITORIAL_CHILLAN, id });
      const fila = await filaEnBase(ORG_TERRITORIAL_CHILLAN, id);
      expect(fila!.organization_id).toBe(ORG_TERRITORIAL_CHILLAN);
      expect(fila!.origin).toBe("canal_formulario");
    });

    it("A2b · el cuerpo no fija la procedencia ni la visibilidad vigente; el deseo sí viaja y queda como nota (FR-003, FR-006)", async () => {
      // Territorial que pide pasar por plataforma y nacer pública.
      const delCanal = await postNeeds(SID_TERRITORIAL, {
        title: `${RUN} cuerpo que manda procedencia`,
        description: "texto",
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
        origin: "plataforma",
        visibility: "public",
        desiredVisibility: "ecosystem",
      });
      expect(delCanal.status, await delCanal.clone().text()).toBe(201);
      const idCanal = ((await delCanal.json()) as { id: string }).id;
      creadas.push({ org: ORG_TERRITORIAL_CHILLAN, id: idCanal });
      const filaCanal = await filaEnBase(ORG_TERRITORIAL_CHILLAN, idCanal);
      expect(filaCanal!.origin, "la procedencia la fija la sesión").toBe("canal_formulario");
      expect(filaCanal!.visibility, "la vigente no la fija el cuerpo").toBe("private");
      expect(filaCanal!.desired_visibility, "el deseo sí viaja, como nota").toBe("ecosystem");

      // Empresa que pide pasar por el canal y nacer pública.
      const deEmpresa = await postNeeds(SID_EMPRESA, {
        title: `${RUN} empresa que manda procedencia`,
        description: "texto",
        communeCut: CUT_CHILLAN,
        origin: "canal_formulario",
        visibility: "public",
      });
      expect(deEmpresa.status, await deEmpresa.clone().text()).toBe(201);
      const idEmpresa = ((await deEmpresa.json()) as { id: string }).id;
      creadas.push({ org: ORG_AGRICOLA_LAS_VEGAS, id: idEmpresa });
      const filaEmpresa = await filaEnBase(ORG_AGRICOLA_LAS_VEGAS, idEmpresa);
      expect(filaEmpresa!.origin).toBe("plataforma");
      expect(filaEmpresa!.visibility).toBe("private");
    });

    it("A3 · el texto original se conserva verbatim, byte a byte (SC-002)", async () => {
      const res = await postNeeds(SID_TERRITORIAL, {
        title: `${RUN} verbatim`,
        description: TEXTO_DEL_CASO,
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
      });
      expect(res.status).toBe(201);
      const { id } = (await res.json()) as { id: string };
      creadas.push({ org: ORG_TERRITORIAL_CHILLAN, id });
      const fila = await filaEnBase(ORG_TERRITORIAL_CHILLAN, id);
      expect(fila!.original_text, "ni una tilde ni un salto se reescribe").toBe(TEXTO_DEL_CASO);
      expect(fila!.description).toBe(TEXTO_DEL_CASO);
    });
  });

  // ─────────────────────────────────────────── B · la completitud del envío
  describe("B · comuna, sector y correo: ausentes o fuera de catálogo son 400 y no dejan fila", () => {
    const casos400 = [
      [
        "sin comuna",
        { sectorCode: SECTOR_DEL_CASO, contactEmail: CORREO_DEL_CASO },
        "communeCut",
      ],
      [
        "comuna fuera del catálogo",
        { communeCut: CUT_INEXISTENTE, sectorCode: SECTOR_DEL_CASO, contactEmail: CORREO_DEL_CASO },
        "communeCut",
      ],
      [
        "comuna sin forma de CUT",
        { communeCut: "chillan", sectorCode: SECTOR_DEL_CASO, contactEmail: CORREO_DEL_CASO },
        "communeCut",
      ],
      [
        "sin sector",
        { communeCut: CUT_CHILLAN, contactEmail: CORREO_DEL_CASO },
        "sectorCode",
      ],
      [
        "sector fuera del catálogo",
        { communeCut: CUT_CHILLAN, sectorCode: SECTOR_AJENO, contactEmail: CORREO_DEL_CASO },
        "sectorCode",
      ],
      [
        "sin correo",
        { communeCut: CUT_CHILLAN, sectorCode: SECTOR_DEL_CASO },
        "contactEmail",
      ],
      [
        "correo sin forma de correo",
        { communeCut: CUT_CHILLAN, sectorCode: SECTOR_DEL_CASO, contactEmail: "correo-malo" },
        "contactEmail",
      ],
    ] as const;

    for (const [nombre, cuerpo, campo] of casos400) {
      it(`B · ${nombre}: 400 con el campo, y la organización no gana ninguna necesidad`, async () => {
        const antes = await cuantasConEsteRun(ORG_TERRITORIAL_CHILLAN);
        const res = await postNeeds(SID_TERRITORIAL, {
          title: `${RUN} ${nombre}`,
          description: "texto",
          beneficiaryKind: "personas",
          urgency: "media",
          consent: true,
          ...cuerpo,
        });
        expect(res.status, nombre).toBe(400);
        const cuerpoError = (await res.json()) as Sobre;
        validarContraContrato("post", "/needs", 400, cuerpoError);
        expect(cuerpoError.error?.code).toBe("VT_VALIDATION_FAILED");
        expect(cuerpoError.error?.details?.[0]?.field, nombre).toBe(campo);
        expect(cuerpoError.error?.message).toMatch(/no se guardó nada/);
        expect(await cuantasConEsteRun(ORG_TERRITORIAL_CHILLAN)).toBe(antes);
      });
    }

    it("B · título vacío: 400 y no deja fila (el alta de plataforma sí puede nacer sin título)", async () => {
      const antes = await cuantasConEsteRun(ORG_TERRITORIAL_CHILLAN);
      const res = await postNeeds(SID_TERRITORIAL, {
        title: "   ",
        description: "texto",
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
      });
      expect(res.status).toBe(400);
      const cuerpo = (await res.json()) as Sobre;
      expect(cuerpo.error?.details?.[0]?.field).toBe("title");
      expect(cuerpo.error?.message).toMatch(/no se guardó nada/);
      expect(await cuantasConEsteRun(ORG_TERRITORIAL_CHILLAN)).toBe(antes);

      const empresa = await postNeeds(SID_EMPRESA, {
        title: "",
        description: `${RUN} empresa sin título`,
        communeCut: CUT_CHILLAN,
      });
      expect(empresa.status).toBe(201);
      const id = ((await empresa.json()) as { id: string }).id;
      creadas.push({ org: ORG_AGRICOLA_LAS_VEGAS, id });
      const fila = await filaEnBase(ORG_AGRICOLA_LAS_VEGAS, id);
      expect(fila!.origin).toBe("plataforma");
      expect(fila!.title).toBe("");
    });

    it("B · sin tipo de beneficiario o con uno fuera de lista: 400 en beneficiaryKind", async () => {
      const base = {
        title: `${RUN} sin beneficiario`,
        description: "texto",
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        urgency: "media",
        consent: true,
      };
      const falta = await postNeeds(SID_TERRITORIAL, base);
      expect(falta.status).toBe(400);
      expect(((await falta.json()) as Sobre).error?.details?.[0]?.field).toBe("beneficiaryKind");
      const ajeno = await postNeeds(SID_TERRITORIAL, { ...base, beneficiaryKind: "vecinos" });
      expect(ajeno.status).toBe(400);
      expect(((await ajeno.json()) as Sobre).error?.details?.[0]?.field).toBe("beneficiaryKind");
    });

    it("B · sin urgencia o con una fuera de lista: 400 en urgency", async () => {
      const base = {
        title: `${RUN} sin urgencia`,
        description: "texto",
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        beneficiaryKind: "personas",
        consent: true,
      };
      const falta = await postNeeds(SID_TERRITORIAL, base);
      expect(falta.status).toBe(400);
      expect(((await falta.json()) as Sobre).error?.details?.[0]?.field).toBe("urgency");
      const ajena = await postNeeds(SID_TERRITORIAL, { ...base, urgency: "suprema" });
      expect(ajena.status).toBe(400);
      expect(((await ajena.json()) as Sobre).error?.details?.[0]?.field).toBe("urgency");
    });

    it("B · FR-020: sin la declaración, o con una que no es `true`, es 400 en consent y no hay borrador", async () => {
      const base = {
        title: `${RUN} sin declaración`,
        description: "texto",
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        beneficiaryKind: "personas",
        urgency: "media",
      };
      const antes = await cuantasConEsteRun(ORG_TERRITORIAL_CHILLAN);
      // Ausente, falsa y las grafías que una planilla llamaría «verdadero»: en
      // el JSON del formulario sólo el booleano declara.
      for (const consent of [undefined, false, "true", 1]) {
        const cuerpo = consent === undefined ? base : { ...base, consent };
        const res = await postNeeds(SID_TERRITORIAL, cuerpo);
        expect(res.status, `consent=${String(consent)}`).toBe(400);
        const sobre = (await res.json()) as Sobre;
        validarContraContrato("post", "/needs", 400, sobre);
        expect(sobre.error?.details?.[0]?.field, `consent=${String(consent)}`).toBe("consent");
        expect(sobre.error?.message).toMatch(/no se guardó nada/);
      }
      expect(await cuantasConEsteRun(ORG_TERRITORIAL_CHILLAN), "ninguna dejó borrador").toBe(antes);
    });

    /*
     * `need.estimated_beneficiaries` es `integer`: una cifra que el JSON
     * acepta y la columna no guarda llegaba a la base y volvía 500. El tope
     * es el de la columna, medido por los dos lados; la carga por archivo
     * aplica la misma regla (#470, C10).
     */
    it("B · una cantidad de personas afectadas que no cabe en la columna es 400 en estimatedBeneficiaries; la del tope justo se guarda", async () => {
      const base = {
        title: `${RUN} cifra grande`,
        description: "texto",
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
      };
      const antes = await cuantasConEsteRun(ORG_TERRITORIAL_CHILLAN);
      const pasada = await postNeeds(SID_TERRITORIAL, { ...base, estimatedBeneficiaries: 2_147_483_648 });
      expect(pasada.status).toBe(400);
      const sobre = (await pasada.json()) as Sobre;
      validarContraContrato("post", "/needs", 400, sobre);
      expect(sobre.error?.details?.[0]?.field).toBe("estimatedBeneficiaries");
      expect(await cuantasConEsteRun(ORG_TERRITORIAL_CHILLAN), "no deja borrador").toBe(antes);

      const justa = await postNeeds(SID_TERRITORIAL, { ...base, estimatedBeneficiaries: 2_147_483_647 });
      expect(justa.status).toBe(201);
      const id = ((await justa.json()) as { id: string }).id;
      creadas.push({ org: ORG_TERRITORIAL_CHILLAN, id });
      const guardada = (
        await enOrganizacion<{ n: number }>(
          migrador,
          ORG_TERRITORIAL_CHILLAN,
          `SELECT estimated_beneficiaries AS n FROM need WHERE id = $1`,
          [id],
        )
      ).rows[0];
      expect(guardada!.n).toBe(2_147_483_647);
    });
  });

  // ─────────────────────────────────────────── C · quien no es
  describe("C · una universidad no registra; una empresa registra pero no por el canal", () => {
    it("C1 · la gestora institucional recibe 403 y no queda ninguna fila", async () => {
      const antes = await cuantasConEsteRun(ORG_UNACH);
      const res = await postNeeds(SID_UNIVERSIDAD, {
        title: `${RUN} de la universidad`,
        description: "no debe existir",
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
      });
      expect(res.status).toBe(403);
      const cuerpo = (await res.json()) as Sobre;
      validarContraContrato("post", "/needs", 403, cuerpo);
      expect(cuerpo.error?.code).toBe("VT_AUTH_FORBIDDEN");
      expect(await cuantasConEsteRun(ORG_UNACH)).toBe(antes);
    });

    it("C2 · la empresa crea, pero su alta nace plataforma y los campos del canal se ignoran", async () => {
      const res = await postNeeds(SID_EMPRESA, {
        title: `${RUN} de la empresa`,
        description: "texto de origen empresarial",
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
        desiredVisibility: "public",
      });
      expect(res.status).toBe(201);
      const { id } = (await res.json()) as { id: string };
      creadas.push({ org: ORG_AGRICOLA_LAS_VEGAS, id });
      const fila = await filaEnBase(ORG_AGRICOLA_LAS_VEGAS, id);
      expect(fila!.organization_id).toBe(ORG_AGRICOLA_LAS_VEGAS);
      expect(fila!.origin, "el canal es sólo de las territoriales").toBe("plataforma");
      expect(fila!.sector_code).toBeNull();
      expect(fila!.contact_email).toBeNull();
      expect(fila!.beneficiary_kind).toBeNull();
      expect(fila!.urgency).toBeNull();
      expect(fila!.desired_visibility).toBeNull();
      expect(fila!.commune_cut).toBe(CUT_CHILLAN);
    });
  });

  // ─────────────────────────────────────────── D · FR-010, el 404 indistinguible
  describe("D · para la ajena el borrador del canal no existe", () => {
    let ajena: string;

    beforeAll(async () => {
      const res = await postNeeds(SID_TERRITORIAL, {
        title: `${RUN} privada del canal`,
        description: "texto de origen",
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
      });
      expect(res.status).toBe(201);
      ajena = ((await res.json()) as { id: string }).id;
      creadas.push({ org: ORG_TERRITORIAL_CHILLAN, id: ajena });
    });

    it("D1 · la empresa recibe el MISMO 404 que por una inexistente (FR-010)", async () => {
      const res = await pedir(`/needs/${ajena}`, SID_EMPRESA);
      expect(res.status).toBe(404);
      const cuerpo = (await res.json()) as Sobre;
      validarContraContrato("get", "/needs/{id}", 404, cuerpo);
      expect(cuerpo.error?.code).toBe("VT_NOT_FOUND");
      const inexistente = await pedir(`/needs/${UUID_INEXISTENTE}`, SID_EMPRESA);
      expect(inexistente.status).toBe(404);
      expect(sinCorrelacion(cuerpo)).toBe(sinCorrelacion(await inexistente.json()));
    });

    it("D2 · la universidad, aun de la misma región, recibe el mismo 404 (FR-010)", async () => {
      const res = await pedir(`/needs/${ajena}`, SID_UNIVERSIDAD);
      expect(res.status).toBe(404);
      const cuerpo = await res.json();
      const inexistente = await pedir(`/needs/${UUID_INEXISTENTE}`, SID_UNIVERSIDAD);
      expect(inexistente.status).toBe(404);
      expect(sinCorrelacion(cuerpo)).toBe(sinCorrelacion(await inexistente.json()));
    });

    it("D3 · la dueña sí la lee: 200 con el texto original", async () => {
      const res = await pedir(`/needs/${ajena}`, SID_TERRITORIAL);
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as { originalText: string };
      validarContraContrato("get", "/needs/{id}", 200, cuerpo);
      expect(cuerpo.originalText).toBe("texto de origen");
    });
  });

  // ─────────────────────────────────────────── E · idempotencia del alta
  describe("E · la misma Idempotency-Key no crea dos borradores (T009)", () => {
    it("E1 · dos POST con la misma clave: mismo 201, mismo id, una sola fila", async () => {
      const clave = `${RUN}-idem`;
      const cuerpo = {
        title: `${RUN} idempotente`,
        description: "texto de origen",
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
      };
      const primero = await postNeeds(SID_TERRITORIAL, cuerpo, { "idempotency-key": clave });
      expect(primero.status).toBe(201);
      const idPrimero = ((await primero.json()) as { id: string }).id;

      const segundo = await postNeeds(SID_TERRITORIAL, cuerpo, { "idempotency-key": clave });
      expect(segundo.status).toBe(201);
      const idSegundo = ((await segundo.json()) as { id: string }).id;
      expect(idSegundo).toBe(idPrimero);
      creadas.push({ org: ORG_TERRITORIAL_CHILLAN, id: idPrimero });

      const filas = await enOrganizacion<{ n: number }>(
        migrador,
        ORG_TERRITORIAL_CHILLAN,
        `SELECT count(*)::int AS n FROM need WHERE organization_id = $1 AND title = $2`,
        [ORG_TERRITORIAL_CHILLAN, `${RUN} idempotente`],
      );
      expect(filas.rows[0]!.n, "un solo borrador, no una ráfaga").toBe(1);
    });

    it("E2 · sin cabecera, cada POST crea su borrador", async () => {
      const cuerpo = {
        title: `${RUN} sin clave`,
        description: "texto de origen",
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
      };
      const uno = await postNeeds(SID_TERRITORIAL, cuerpo);
      const dos = await postNeeds(SID_TERRITORIAL, cuerpo);
      expect(uno.status).toBe(201);
      expect(dos.status).toBe(201);
      const idUno = ((await uno.json()) as { id: string }).id;
      const idDos = ((await dos.json()) as { id: string }).id;
      expect(idUno).not.toBe(idDos);
      creadas.push(
        { org: ORG_TERRITORIAL_CHILLAN, id: idUno },
        { org: ORG_TERRITORIAL_CHILLAN, id: idDos },
      );
    });
  });

  // ─────────────────────────────────────────── F · el deseo de visibilidad
  describe("F · el deseo se guarda y la vigente sigue privada (FR-003, FR-021)", () => {
    it("F1 · ecosystem como deseo: se guarda y la vigente sigue private", async () => {
      const res = await postNeeds(SID_TERRITORIAL, {
        title: `${RUN} deseo de ecosistema`,
        description: "texto de origen",
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
        desiredVisibility: "ecosystem",
      });
      expect(res.status).toBe(201);
      const { id } = (await res.json()) as { id: string };
      creadas.push({ org: ORG_TERRITORIAL_CHILLAN, id });
      const fila = await filaEnBase(ORG_TERRITORIAL_CHILLAN, id);
      expect(fila!.desired_visibility).toBe("ecosystem");
      expect(fila!.visibility).toBe("private");
    });

    it("F2 · sin deseo: el deseo queda vacío y la vigente sigue private", async () => {
      const res = await postNeeds(SID_TERRITORIAL, {
        title: `${RUN} sin deseo`,
        description: "texto de origen",
        communeCut: CUT_CHILLAN,
        sectorCode: SECTOR_DEL_CASO,
        contactEmail: CORREO_DEL_CASO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
      });
      expect(res.status).toBe(201);
      const { id } = (await res.json()) as { id: string };
      creadas.push({ org: ORG_TERRITORIAL_CHILLAN, id });
      const fila = await filaEnBase(ORG_TERRITORIAL_CHILLAN, id);
      expect(fila!.desired_visibility).toBeNull();
      expect(fila!.visibility).toBe("private");
    });
  });
});
