/**
 * #005, US3 — la carga por archivo del canal: por HTTP, con PostgreSQL real y
 * con el contexto REAL de cada ruta (specs/005-canal-territorial/contracts/carga.md).
 *
 * QUÉ SE MIDE
 *
 *  A · El caso de las tres filas en ENSAYO (T020): una válida, una con comuna
 *      fuera de catálogo, una con la misma comuna y sector que un borrador del
 *      canal ya existente. El informe CUADRA 1+1+1=3 (SC-004), la rechazada
 *      lleva motivo y no aborta las demás (FR-009), la repetida queda
 *      `candidata` con `candidataDe` (Q3=A, sin crear el segundo borrador) y
 *      el ensayo NO escribe nada: la base queda igual antes y después.
 *  B · El mismo caso APLICADO (`?aplicar=1`): el borrador nace dueño de la
 *      territorial de la comuna de la fila, `origin = 'canal_archivo'`, draft
 *      y privado, con el texto verbatim (FR-002/SC-002); el lote persiste con
 *      `ensayo = false` y el GET /imports/:id devuelve el informe fila a
 *      fila, con `resolucion` pendiente en la candidata.
 *  C · Reglas fila a fila: comuna sin organización territorial → rechazada con
 *      motivo (regla 2, R7); fila sin consentimiento → rechazada (FR-020);
 *      comuna que no pertenece a la región declarada → rechazada; dos filas
 *      de la misma comuna y sector DENTRO del mismo archivo → la segunda es
 *      candidata de la primera; título vacío rechaza la fila; beneficiaryKind
 *      y urgency se exigen (FR-016) y el resto de la enmienda se guarda cuando
 *      viene.
 *  D · Los errores del ARCHIVO informan, no cortan en silencio: tope de filas
 *      excedido → 400 que dice el tope y cuántas trajo; archivo vacío,
 *      cabecera con columnas desconocidas, cabecera sin una columna exigida y
 *      cuerpo sin el campo `csv` → 400 con el motivo.
 *  E · La autoridad es la MISMA que en la validación (T016): sin mandato —el
 *      gestor territorial, la empresa, una universidad sin mandato— la carga
 *      y el informe responden el MISMO 404 indistinguible; sin sesión, 401.
 *
 * El corpus es el de db/seed-dev.sql: María (…031) es gestora institucional de
 * UNACH (…001), la organización con mandato sembrado en `canal_validador`
 * (0122); Carla (…033) es gestora regional de la Corporación Territorial de
 * Chillán (…006, comuna 16101). Bulnes (16102) está en el catálogo CUT pero
 * NO tiene organización territorial: es el caso de la regla 2. La base que lo
 * hace posible es la 0125 (canal_carga, canal_carga_fila, políticas del
 * nacimiento cruzado) sobre la 0124 (alcance canal_validacion).
 *
 * Las rutas del canal no se validan contra el OpenAPI congelado (T029): el
 * contrato VS-01 no las declara y no se toca; la forma se mide aquí,
 * afirmación a afirmación.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { enOrganizacion } from "./pruebas/en-organizacion";
import {
  CARLA_VT_IDENTITY,
  MARIA_VT_IDENTITY,
  MEMBERSHIP_CARLA_CHILLAN,
  MEMBERSHIP_CARLA_UBB,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_TERRITORIAL_CHILLAN,
  ORG_UBB,
  ORG_UNACH,
  RODRIGO_VT_IDENTITY,
} from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const RUN = `r005c-${Date.now().toString(36)}`;
const CUT_CHILLAN = "16101";
const CUT_BULNES = "16102";
/** La cabecera mínima: las ocho columnas sin las que el archivo es 400. */
const CABECERA = "communeCut;sectorCode;title;description;contactEmail;consent;beneficiaryKind;urgency";
const SEGMENTO = "personas;media";
const CORREO = "gestion@corporacionchillan.cl";
const UUID_INEXISTENTE = "00500000-0000-4000-8000-00000000f00f";

const SID_VALIDADOR = "00500000-0000-4000-8000-00000000e005";
const SID_TERRITORIAL = "00500000-0000-4000-8000-00000000e006";
const SID_EMPRESA = "00500000-0000-4000-8000-00000000e007";
const SID_UNIVERSIDAD_SIN_MANDATO = "00500000-0000-4000-8000-00000000e008";

interface Sobre {
  error?: { code?: string; message?: string; details?: Array<Record<string, string>> };
}

interface ItemDelInforme {
  nroFila: number;
  resultado: "creada" | "rechazada" | "candidata";
  motivo: string | null;
  needId: string | null;
  candidataDe: string | null;
  resolucion: "pendiente" | "fusionada" | "descartada" | null;
}

interface ResumenDeLaCarga {
  importId: string;
  ensayo: boolean;
  filas: number;
  creadas: number;
  rechazadas: number;
  candidatas: number;
}

/** Una sentencia como la organización del mandato, CON el alcance del canal
 *  puesto (la RLS de canal_carga lo exige para limpiar los lotes de prueba). */
async function enElCanal<T extends Record<string, unknown> = Record<string, unknown>>(
  pool: Pool,
  organizationId: string,
  identityId: string,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const cliente = await pool.connect();
  try {
    await cliente.query("BEGIN");
    await cliente.query("SELECT set_config('vt.organization_id', $1, true)", [organizationId]);
    await cliente.query("SELECT set_config('vt.alcance', 'canal_validacion', true)");
    await cliente.query("SELECT set_config('vt.identity_id', $1, true)", [identityId]);
    const resultado = await cliente.query<T>(sql, params);
    await cliente.query("COMMIT");
    return resultado.rows;
  } catch (error) {
    await cliente.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    cliente.release();
  }
}

describe("#005: carga por archivo del canal territorial (HTTP real, PG real)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;

  /** Los ids que la corrida crea en `need` (org dueña: la territorial). */
  const creadas: string[] = [];
  /** Los importId que la corrida crea (para limpiar lote y filas). */
  const lotes: string[] = [];

  /** El borrador de Carla contra el que choca la fila repetida (la deduplicación). */
  let borradorExistente: string;

  const pedir = (ruta: string, sid: string | null, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        ...(sid ? { cookie: `vt_sid=${sid}` } : {}),
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  const postImports = (sid: string, csv: string, aplicar?: boolean) =>
    pedir(`/canal-territorial/imports${aplicar ? "?aplicar=1" : ""}`, sid, {
      method: "POST",
      body: JSON.stringify({ csv }),
    });

  const getInforme = (sid: string, importId: string) =>
    pedir(`/canal-territorial/imports/${importId}`, sid);

  /** Las tres filas del contrato: válida / comuna fuera de catálogo / repetida. */
  const csvDeLasTresFilas = () =>
    [
      CABECERA,
      `16101;educacion;${RUN} Talleres de oficio;Falta de capacitación técnica en la comuna;${CORREO};true;${SEGMENTO}`,
      `99999;salud;${RUN} Comuna inventada;Una fila con comuna que no existe;${CORREO};true;${SEGMENTO}`,
      `16101;salud;${RUN} Atención rural;La misma comuna y sector que el borrador existente;${CORREO};true;${SEGMENTO}`,
    ].join("\n");

  const filaDeNeed = async (id: string): Promise<Record<string, unknown> | undefined> =>
    (
      await enOrganizacion(
        migrador,
        ORG_TERRITORIAL_CHILLAN,
        `SELECT id, organization_id, status, visibility, origin, title, description, original_text,
                commune_cut, sector_code, contact_email, desired_visibility, estimated_beneficiaries,
                area_kind, locality_label, geo_lat, geo_lng, beneficiary_kind, urgency,
                collection_program, context_note, counterpart_offer
           FROM need WHERE id = $1`,
        [id],
      )
    ).rows[0];

  const contarNecesidadesDeChillan = async (): Promise<number> =>
    Number(
      (
        await enOrganizacion<{ n: string }>(
          migrador,
          ORG_TERRITORIAL_CHILLAN,
          `SELECT count(*)::text AS n FROM need`,
        )
      ).rows[0]!.n,
    );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 2 });
    await migrador.query(`DELETE FROM vt_session WHERE id = ANY($1::uuid[])`, [
      [SID_VALIDADOR, SID_TERRITORIAL, SID_EMPRESA, SID_UNIVERSIDAD_SIN_MANDATO],
    ]);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_VALIDADOR, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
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
    await svc.registerFixture(SID_UNIVERSIDAD_SIN_MANDATO, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });

    // El borrador del canal contra el que choca la fila repetida: lo deja Carla
    // por el formulario (origin canal_formulario), comuna 16101 + sector salud.
    const res = await pedir("/needs", SID_TERRITORIAL, {
      method: "POST",
      body: JSON.stringify({
        title: `${RUN} borrador previo de la cola`,
        description: "El borrador que ya está antes de la carga.",
        communeCut: CUT_CHILLAN,
        sectorCode: "salud",
        contactEmail: CORREO,
        beneficiaryKind: "personas",
        urgency: "media",
        consent: true,
      }),
    });
    expect(res.status, "crear el borrador previo").toBe(201);
    borradorExistente = ((await res.json()) as { id: string }).id;
    creadas.push(borradorExistente);
  });

  afterAll(async () => {
    try {
      // PRIMERO los lotes: canal_carga_fila referencia need (candidata_de) y
      // canal_carga referencia vt_identity/organization.
      for (const importId of lotes) {
        await enElCanal(migrador, ORG_UNACH, MARIA_VT_IDENTITY, `DELETE FROM canal_carga_fila WHERE carga_id = $1`, [
          importId,
        ]);
        await enElCanal(migrador, ORG_UNACH, MARIA_VT_IDENTITY, `DELETE FROM canal_carga WHERE id = $1`, [importId]);
      }
      // Los eventos del canal caen en la bitácora de la DUEÑA (0125) y los de
      // creación del formulario también. Append-only para el runtime, no para
      // el migrador: la limpieza de la prueba borra lo que la prueba escribió.
      for (const id of creadas) {
        await enOrganizacion(migrador, ORG_TERRITORIAL_CHILLAN, `DELETE FROM audit_event WHERE subject_id = $1`, [id]);
        await enOrganizacion(migrador, ORG_UNACH, `DELETE FROM audit_event WHERE subject_id = $1`, [id]);
        await enOrganizacion(migrador, ORG_TERRITORIAL_CHILLAN, `DELETE FROM field_origin WHERE subject_id = $1`, [id]);
        await enOrganizacion(migrador, ORG_TERRITORIAL_CHILLAN, `DELETE FROM need_idempotencia WHERE need_id = $1`, [id]);
        await enOrganizacion(migrador, ORG_TERRITORIAL_CHILLAN, `DELETE FROM need WHERE id = $1`, [id]);
      }
      await migrador.query(`DELETE FROM vt_session WHERE id = ANY($1::uuid[])`, [
        [SID_VALIDADOR, SID_TERRITORIAL, SID_EMPRESA, SID_UNIVERSIDAD_SIN_MANDATO],
      ]);
    } finally {
      await migrador.end();
      await app.close();
      await closePool();
    }
  });

  // ─────────────────────────────────────────── A · el caso de las tres filas, ENSAYO
  describe("A · ensayo: valida y reporta sin escribir (FR-008, FR-009, SC-004)", () => {
    let importId: string;

    it("A1 · el informe cuadra 1+1+1=3 y la respuesta es el resumen del contrato", async () => {
      const res = await postImports(SID_VALIDADOR, csvDeLasTresFilas());
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as ResumenDeLaCarga;
      importId = cuerpo.importId;
      lotes.push(importId);
      expect(cuerpo.ensayo).toBe(true);
      expect(cuerpo.filas).toBe(3);
      expect(cuerpo.creadas).toBe(1);
      expect(cuerpo.rechazadas).toBe(1);
      expect(cuerpo.candidatas).toBe(1);
      expect(cuerpo.creadas + cuerpo.rechazadas + cuerpo.candidatas).toBe(cuerpo.filas);
      // El resumen del contrato no lleva el detalle: eso es del GET.
      expect(cuerpo).not.toHaveProperty("items");
    });

    it("A2 · el ensayo no escribe borradores: la base queda igual antes y después", async () => {
      const antes = await contarNecesidadesDeChillan();
      const res = await postImports(SID_VALIDADOR, csvDeLasTresFilas());
      expect(res.status).toBe(200);
      lotes.push(((await res.json()) as ResumenDeLaCarga).importId);
      const despues = await contarNecesidadesDeChillan();
      expect(despues, "el ensayo no crea necesidades").toBe(antes);
    });

    it("A3 · el lote del ensayo SÍ persiste: el informe fila a fila lo cuenta todo", async () => {
      const res = await getInforme(SID_VALIDADOR, importId);
      expect(res.status).toBe(200);
      const informe = (await res.json()) as ResumenDeLaCarga & { items: ItemDelInforme[] };
      expect(informe.ensayo).toBe(true);
      expect(informe.filas).toBe(3);
      expect(informe.items.map((i) => i.nroFila)).toEqual([1, 2, 3]);

      const valida = informe.items[0]!;
      expect(valida.resultado).toBe("creada");
      expect(valida.needId, "en ensayo no se escribe: reporta qué se crearía").toBeNull();
      expect(valida.candidataDe).toBeNull();

      const rechazada = informe.items[1]!;
      expect(rechazada.resultado).toBe("rechazada");
      expect(rechazada.motivo).toContain("99999");
      expect(rechazada.motivo).toContain("catálogo");
      expect(rechazada.needId).toBeNull();

      const candidata = informe.items[2]!;
      expect(candidata.resultado).toBe("candidata");
      expect(candidata.candidataDe).toBe(borradorExistente);
      // Desde #470 la candidata de un ensayo no se resuelve (su fila no se
      // cargó): el informe no la llama «pendiente». La del lote aplicado, sí (C9).
      expect(candidata.resolucion).toBeNull();
      expect(candidata.needId).toBeNull();
    });
  });

  // ─────────────────────────────────────────── B · el mismo caso, APLICADO
  describe("B · aplicado: cada fila válida nace borrador a nombre de la territorial de la comuna", () => {
    let importId: string;
    let needId: string;

    it("B1 · ?aplicar=1 cuadra el informe y persiste el lote como aplicado", async () => {
      const res = await postImports(SID_VALIDADOR, csvDeLasTresFilas(), true);
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as ResumenDeLaCarga;
      importId = cuerpo.importId;
      lotes.push(importId);
      expect(cuerpo.ensayo).toBe(false);
      expect(cuerpo.filas).toBe(3);
      expect(cuerpo.creadas).toBe(1);
      expect(cuerpo.rechazadas).toBe(1);
      expect(cuerpo.candidatas).toBe(1);

      const informe = (await (await getInforme(SID_VALIDADOR, importId)).json()) as {
        items: ItemDelInforme[];
      };
      needId = informe.items[0]!.needId!;
      expect(needId).toBeTruthy();
    });

    it("B2 · el borrador nace dueño de la territorial de la comuna, canal_archivo, con el texto verbatim (SC-002)", async () => {
      const fila = await filaDeNeed(needId);
      expect(fila).toBeDefined();
      expect(fila!.organization_id).toBe(ORG_TERRITORIAL_CHILLAN);
      expect(fila!.origin).toBe("canal_archivo");
      expect(fila!.status).toBe("draft");
      expect(fila!.visibility).toBe("private");
      expect(fila!.commune_cut).toBe(CUT_CHILLAN);
      expect(fila!.sector_code).toBe("educacion");
      expect(fila!.contact_email).toBe(CORREO);
      // El texto de la fila se conserva tal cual, en description y original_text.
      expect(fila!.description).toBe("Falta de capacitación técnica en la comuna");
      expect(fila!.original_text).toBe("Falta de capacitación técnica en la comuna");
      expect(fila!.beneficiary_kind).toBe("personas");
      expect(fila!.urgency).toBe("media");

      // Y quien valida lo ve en su cola: cruza inquilinos por el alcance (0124).
      const ficha = await pedir(`/canal-territorial/borradores/${needId}`, SID_VALIDADOR);
      expect(ficha.status).toBe(200);
      expect(((await ficha.json()) as { organizationName: string }).organizationName).toBe(
        "Corporación Territorial de Chillán",
      );
      creadas.push(needId);
    });

    it("B2b · la bitácora del alta guarda sólo el sujeto: ni el correo, ni el texto de la fila, ni el título", async () => {
      // Mismo criterio que validacion-del-canal-http D1: nada de PII ni de texto
      // libre en audit_event.detail (data/privacidad.md §2.2).
      const bitacora = (
        await enOrganizacion<{ detail: Record<string, unknown> }>(
          migrador,
          ORG_TERRITORIAL_CHILLAN,
          `SELECT detail FROM audit_event WHERE subject_id = $1 AND event_type = 'NeedCreated'`,
          [needId],
        )
      ).rows;
      expect(bitacora.length, "el alta deja constancia").toBe(1);
      expect(bitacora[0]!.detail).toEqual({ subjectId: needId });
      const plano = JSON.stringify(bitacora[0]!.detail);
      expect(plano).not.toContain(CORREO);
      expect(plano).not.toContain("Falta de capacitación técnica en la comuna");
      expect(plano).not.toContain(`${RUN} Talleres de oficio`);
    });

    it("B3 · la candidata NO creó el segundo borrador: la carga dejó un solo borrador, el de la fila válida", async () => {
      // El seed trae más necesidades de Chillán: la cuenta va sobre lo que esta
      // corrida creó (título con su prefijo), no sobre la tabla entera.
      const n = (
        await enOrganizacion<{ n: string }>(
          migrador,
          ORG_TERRITORIAL_CHILLAN,
          `SELECT count(*)::text AS n FROM need WHERE origin = 'canal_archivo' AND title LIKE $1`,
          [`${RUN}%`],
        )
      ).rows[0]!.n;
      expect(Number(n), "la carga aplicada creó exactamente un borrador (la fila válida)").toBe(1);
      const salud = (
        await enOrganizacion<{ n: string }>(
          migrador,
          ORG_TERRITORIAL_CHILLAN,
          `SELECT count(*)::text AS n FROM need WHERE commune_cut = $1 AND sector_code = 'salud'
             AND origin = 'canal_archivo' AND title LIKE $2`,
          [CUT_CHILLAN, `${RUN}%`],
        )
      ).rows[0]!.n;
      expect(Number(salud), "la deduplicación no duplica (Q3=A)").toBe(0);
    });

    it("B4 · la rechazada lleva motivo y no abortó las demás (FR-009)", async () => {
      const informe = (await (await getInforme(SID_VALIDADOR, importId)).json()) as {
        items: ItemDelInforme[];
      };
      const rechazada = informe.items.find((i) => i.nroFila === 2)!;
      expect(rechazada.resultado).toBe("rechazada");
      expect(rechazada.motivo).toContain("99999");
      expect(informe.items.find((i) => i.nroFila === 1)!.resultado).toBe("creada");
      expect(informe.items.find((i) => i.nroFila === 3)!.resultado).toBe("candidata");
    });
  });

  // ─────────────────────────────────────────── C · reglas fila a fila
  describe("C · las reglas fila a fila del contrato", () => {
    it("C1 · comuna sin organización territorial → rechazada con motivo y sin crear nada (regla 2)", async () => {
      const antes = await contarNecesidadesDeChillan();
      const res = await postImports(
        SID_VALIDADOR,
        [
          CABECERA,
          `16102;vivienda;${RUN} Bulnes;Una fila de comuna sin territorial;${CORREO};true;${SEGMENTO}`,
        ].join("\n"),
        true,
      );
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as ResumenDeLaCarga;
      lotes.push(cuerpo.importId);
      expect(cuerpo.creadas).toBe(0);
      expect(cuerpo.rechazadas).toBe(1);

      const informe = (await (await getInforme(SID_VALIDADOR, cuerpo.importId)).json()) as {
        items: ItemDelInforme[];
      };
      expect(informe.items[0]!.motivo).toContain("organización territorial");
      expect(informe.items[0]!.motivo).toContain(CUT_BULNES);
      expect(await contarNecesidadesDeChillan(), "no se creó nada").toBe(antes);
    });

    it("C2 · fila sin consentimiento → rechazada con el motivo de la declaración (FR-020)", async () => {
      const res = await postImports(
        SID_VALIDADOR,
        [
          CABECERA,
          `16101;vivienda;${RUN} Sin consentir;Una fila que no declara;${CORREO};false;${SEGMENTO}`,
        ].join("\n"),
        true,
      );
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as ResumenDeLaCarga;
      lotes.push(cuerpo.importId);
      expect(cuerpo.creadas).toBe(0);
      const informe = (await (await getInforme(SID_VALIDADOR, cuerpo.importId)).json()) as {
        items: ItemDelInforme[];
      };
      expect(informe.items[0]!.motivo).toContain("consentimiento");
    });

    it("C3 · la comuna no pertenece a la región declarada → rechazada", async () => {
      const res = await postImports(
        SID_VALIDADOR,
        [
          "regionCode;communeCut;sectorCode;title;description;contactEmail;consent;beneficiaryKind;urgency",
          `15;16101;medioambiente;${RUN} Región mala;La región no casa con la comuna;${CORREO};true;${SEGMENTO}`,
        ].join("\n"),
        true,
      );
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as ResumenDeLaCarga;
      lotes.push(cuerpo.importId);
      expect(cuerpo.creadas).toBe(0);
      const informe = (await (await getInforme(SID_VALIDADOR, cuerpo.importId)).json()) as {
        items: ItemDelInforme[];
      };
      expect(informe.items[0]!.motivo).toContain("región");
    });

    it("C4 · dos filas de la misma comuna y sector en el mismo archivo: la segunda es candidata de la primera", async () => {
      const res = await postImports(
        SID_VALIDADOR,
        [
          CABECERA,
          `16101;juventud;${RUN} Primera;La primera fila de juventud;${CORREO};true;${SEGMENTO}`,
          `16101;juventud;${RUN} Segunda;La segunda fila de juventud;${CORREO};1;${SEGMENTO}`,
        ].join("\n"),
        true,
      );
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as ResumenDeLaCarga;
      lotes.push(cuerpo.importId);
      expect(cuerpo.creadas).toBe(1);
      expect(cuerpo.candidatas).toBe(1);

      const informe = (await (await getInforme(SID_VALIDADOR, cuerpo.importId)).json()) as {
        items: ItemDelInforme[];
      };
      const primera = informe.items[0]!;
      const segunda = informe.items[1]!;
      expect(primera.resultado).toBe("creada");
      expect(segunda.resultado).toBe("candidata");
      expect(segunda.candidataDe).toBe(primera.needId);
      creadas.push(primera.needId!);
    });

    it("C5 · FR-016: beneficiario y urgencia vacíos rechazan sólo su fila; la completa se crea y guarda la enmienda", async () => {
      const res = await postImports(
        SID_VALIDADOR,
        [
          "communeCut;sectorCode;title;description;contactEmail;consent;beneficiaryKind;urgency;areaKind;localityLabel;geoLat;geoLng;collectionProgram;contextNote;counterpartOffer;estimatedBeneficiaries;desiredVisibility",
          `16101;salud;${RUN} Sin beneficiario;Una fila sin tipo de beneficiario;${CORREO};true;;media;;;;;;;;;`,
          `16101;salud;${RUN} Sin urgencia;Una fila sin urgencia;${CORREO};true;personas;;;;;;;;;;`,
          `16101;personas_mayores;${RUN} Columnas nuevas;Una fila con toda la enmienda;${CORREO};true;familias;media;rural;Santa Fe;-36.6;-72.1;diagnostico_21_comunas;Desde 2024;Aula de innovación;120;ecosystem`,
        ].join("\n"),
        true,
      );
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as ResumenDeLaCarga;
      lotes.push(cuerpo.importId);
      expect(cuerpo.filas).toBe(3);
      expect(cuerpo.rechazadas).toBe(2);
      expect(cuerpo.creadas).toBe(1);

      const informe = (await (await getInforme(SID_VALIDADOR, cuerpo.importId)).json()) as {
        items: ItemDelInforme[];
      };
      expect(informe.items[0]!.resultado).toBe("rechazada");
      expect(informe.items[0]!.motivo).toContain("beneficiario");
      expect(informe.items[1]!.resultado).toBe("rechazada");
      expect(informe.items[1]!.motivo).toContain("urgencia");
      expect(informe.items[2]!.resultado).toBe("creada");
      const fila = await filaDeNeed(informe.items[2]!.needId!);
      expect(fila).toBeDefined();
      expect(fila!.beneficiary_kind).toBe("familias");
      expect(fila!.urgency).toBe("media");
      expect(fila!.area_kind).toBe("rural");
      expect(fila!.locality_label).toBe("Santa Fe");
      expect(String(fila!.geo_lat)).toBe("-36.6");
      expect(String(fila!.geo_lng)).toBe("-72.1");
      expect(fila!.collection_program).toBe("diagnostico_21_comunas");
      expect(fila!.context_note).toBe("Desde 2024");
      expect(fila!.counterpart_offer).toBe("Aula de innovación");
      expect(fila!.estimated_beneficiaries).toBe(120);
      // El deseo del gestor se guarda como nota; la visibilidad vigente sigue privada.
      expect(fila!.desired_visibility).toBe("ecosystem");
      expect(fila!.visibility).toBe("private");
      creadas.push(informe.items[2]!.needId!);
    });

    it("C6 · una fila con datos de la enmienda malos se rechaza con el motivo, sin exigirlas a las demás", async () => {
      const res = await postImports(
        SID_VALIDADOR,
        [
          "communeCut;sectorCode;title;description;contactEmail;consent;beneficiaryKind;urgency",
          `16101;educacion;${RUN} Urgencia mala;Una urgencia fuera de catálogo;${CORREO};true;personas;suprema`,
        ].join("\n"),
        true,
      );
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as ResumenDeLaCarga;
      lotes.push(cuerpo.importId);
      expect(cuerpo.creadas).toBe(0);
      expect(cuerpo.rechazadas).toBe(1);
      const informe = (await (await getInforme(SID_VALIDADOR, cuerpo.importId)).json()) as {
        items: ItemDelInforme[];
      };
      expect(informe.items[0]!.motivo).toContain("urgencia");
      expect(informe.items[0]!.motivo).toContain("baja, media, alta");
    });

    it("C7 · título vacío rechaza esa fila y la siguiente, completa, se crea", async () => {
      const res = await postImports(
        SID_VALIDADOR,
        [
          CABECERA,
          `16101;vivienda;;${RUN} sin título en la celda;${CORREO};true;${SEGMENTO}`,
          `16101;medioambiente;${RUN} Con título;Una fila completa;${CORREO};true;${SEGMENTO}`,
        ].join("\n"),
        true,
      );
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as ResumenDeLaCarga;
      lotes.push(cuerpo.importId);
      expect(cuerpo.rechazadas).toBe(1);
      expect(cuerpo.creadas).toBe(1);
      const informe = (await (await getInforme(SID_VALIDADOR, cuerpo.importId)).json()) as {
        items: ItemDelInforme[];
      };
      expect(informe.items[0]!.motivo).toContain("título");
      expect(informe.items[1]!.resultado).toBe("creada");
      creadas.push(informe.items[1]!.needId!);
    });

    /*
     * #470: la regla 3 dentro del MISMO archivo, en ensayo. La consulta a la
     * base sólo veía borradores ya escritos, así que en ensayo la segunda fila
     * de la misma comuna y sector salía `creada` y el informe prometía más
     * borradores de los que la carga crea. 16101 + vivienda no tiene borrador
     * en ninguna prueba anterior de este archivo (sus filas de vivienda se
     * rechazan antes de la regla 3).
     */
    it("C8 · #470: en ensayo, la segunda fila de la misma comuna y sector del archivo es candidata, como aplicando", async () => {
      const antes = await contarNecesidadesDeChillan();
      const res = await postImports(
        SID_VALIDADOR,
        [
          CABECERA,
          `16101;vivienda;${RUN} Vivienda uno;La primera fila de vivienda;${CORREO};true;${SEGMENTO}`,
          `16101;vivienda;${RUN} Vivienda dos;La segunda fila de vivienda;${CORREO};true;${SEGMENTO}`,
        ].join("\n"),
      );
      expect(res.status).toBe(200);
      const cuerpo = (await res.json()) as ResumenDeLaCarga;
      lotes.push(cuerpo.importId);
      expect(cuerpo.ensayo).toBe(true);
      expect(cuerpo.creadas).toBe(1);
      expect(cuerpo.candidatas).toBe(1);

      const informe = (await (await getInforme(SID_VALIDADOR, cuerpo.importId)).json()) as {
        items: ItemDelInforme[];
      };
      expect(informe.items[0]!.resultado).toBe("creada");
      const segunda = informe.items[1]!;
      expect(segunda.resultado).toBe("candidata");
      // En ensayo no hay borrador que nombrar: el motivo dice de qué fila.
      expect(segunda.candidataDe).toBeNull();
      expect(segunda.motivo).toBe("Misma comuna y sector que la fila 1 de este archivo.");
      expect(await contarNecesidadesDeChillan(), "el ensayo sigue sin escribir").toBe(antes);
    });

    it("C9 · #470: el mismo archivo da el mismo veredicto fila a fila en ensayo y aplicado", async () => {
      const csv = [
        CABECERA,
        `16101;vivienda;${RUN} Mismo uno;Primera de vivienda;${CORREO};true;${SEGMENTO}`,
        `99999;vivienda;${RUN} Inventada;Una comuna que no existe;${CORREO};true;${SEGMENTO}`,
        `16101;vivienda;${RUN} Mismo dos;Segunda de vivienda;${CORREO};true;${SEGMENTO}`,
        `16101;salud;${RUN} Contra el previo;Choca con el borrador existente;${CORREO};true;${SEGMENTO}`,
        `16101;vivienda;${RUN} Mismo tres;Tercera de vivienda;${CORREO};true;${SEGMENTO}`,
      ].join("\n");

      const ensayo = (await (await postImports(SID_VALIDADOR, csv)).json()) as ResumenDeLaCarga;
      lotes.push(ensayo.importId);
      const aplicado = (await (await postImports(SID_VALIDADOR, csv, true)).json()) as ResumenDeLaCarga;
      lotes.push(aplicado.importId);

      const deEnsayo = ((await (await getInforme(SID_VALIDADOR, ensayo.importId)).json()) as { items: ItemDelInforme[] })
        .items;
      const deAplicado = (
        (await (await getInforme(SID_VALIDADOR, aplicado.importId)).json()) as { items: ItemDelInforme[] }
      ).items;
      const creada = deAplicado.find((i) => i.resultado === "creada");
      if (creada?.needId) creadas.push(creada.needId);

      expect(deEnsayo.map((i) => i.resultado)).toEqual(["creada", "rechazada", "candidata", "candidata", "candidata"]);
      expect(deEnsayo.map((i) => i.resultado), "el ensayo dice lo que hará la carga").toEqual(
        deAplicado.map((i) => i.resultado),
      );
      expect(deEnsayo.map((i) => i.motivo), "y por el mismo motivo").toEqual(deAplicado.map((i) => i.motivo));
      expect(deAplicado[4]!.motivo).toBe("Misma comuna y sector que la fila 1 de este archivo.");
      expect([ensayo.creadas, ensayo.rechazadas, ensayo.candidatas]).toEqual([
        aplicado.creadas,
        aplicado.rechazadas,
        aplicado.candidatas,
      ]);
      // Aplicando, las repetidas apuntan al borrador que creó la primera fila,
      // y la de salud al borrador previo.
      expect(deAplicado[2]!.candidataDe).toBe(creada!.needId);
      expect(deAplicado[4]!.candidataDe).toBe(creada!.needId);
      expect(deAplicado[3]!.candidataDe).toBe(borradorExistente);

      // El informe sólo dice «pendiente» de lo que se puede resolver: una
      // candidata de un lote aplicado. La columna nace 'pendiente' en todas
      // las filas (0125); una creada, una rechazada o la candidata de un
      // ensayo no tienen nada que resolver.
      expect(deEnsayo.map((i) => i.resolucion)).toEqual([null, null, null, null, null]);
      expect(deAplicado.map((i) => i.resolucion)).toEqual([null, null, "pendiente", "pendiente", "pendiente"]);
    });

    /*
     * #470, criterio 2, por otra puerta: `need.estimated_beneficiaries` es
     * `integer`. Una cifra que la regla de la fila aceptaba y la columna no
     * guarda salía `creada` en el ensayo y, aplicada, tumbaba la carga entera
     * con un 500. El tope es el de la columna, medido por los dos lados.
     */
    it("C10 · una cantidad de personas afectadas que no cabe en la columna se rechaza igual en ensayo y aplicado; la del tope justo pasa", async () => {
      const csv = [
        `${CABECERA};estimatedBeneficiaries`,
        `16101;juventud;${RUN} Pasado del tope;Una cifra que la columna no guarda;${CORREO};true;${SEGMENTO};2147483648`,
        `16101;juventud;${RUN} Tope justo;La mayor cifra que la columna guarda;${CORREO};true;${SEGMENTO};2147483647`,
      ].join("\n");

      const ensayo = await postImports(SID_VALIDADOR, csv);
      expect(ensayo.status).toBe(200);
      const deEnsayo = (await ensayo.json()) as ResumenDeLaCarga;
      lotes.push(deEnsayo.importId);
      const aplicado = await postImports(SID_VALIDADOR, csv, true);
      expect(aplicado.status, "aplicar no tumba la carga").toBe(200);
      const deAplicado = (await aplicado.json()) as ResumenDeLaCarga;
      lotes.push(deAplicado.importId);

      const filasDe = async (id: string) =>
        ((await (await getInforme(SID_VALIDADOR, id)).json()) as { items: ItemDelInforme[] }).items;
      const filasDelEnsayo = await filasDe(deEnsayo.importId);
      const filasAplicadas = await filasDe(deAplicado.importId);
      const justa = filasAplicadas[1]!;
      if (justa.needId) creadas.push(justa.needId);

      for (const filas of [filasDelEnsayo, filasAplicadas]) {
        expect(filas[0]!.resultado).toBe("rechazada");
        expect(filas[0]!.motivo).toContain("personas afectadas");
        expect(filas[1]!.resultado, "el tope justo no se rechaza").not.toBe("rechazada");
      }
      expect(filasDelEnsayo.map((i) => [i.resultado, i.motivo])).toEqual(filasAplicadas.map((i) => [i.resultado, i.motivo]));
    });
  });

  // ─────────────────────────────────────────── D · los errores del archivo
  describe("D · el archivo que no parsea informa con 400: no corta en silencio", () => {
    it("D1 · tope de filas excedido → 400 que dice el tope y cuántas trajo", async () => {
      const cuerpo = [
        CABECERA,
        ...Array.from(
          { length: 401 },
          (_, i) => `16101;educacion;${RUN} Fila ${i};Un texto de fila;${CORREO};true`,
        ),
      ].join("\n");
      const res = await postImports(SID_VALIDADOR, cuerpo);
      expect(res.status).toBe(400);
      const sobre = (await res.json()) as Sobre;
      expect(sobre.error?.code).toBe("VT_VALIDATION_FAILED");
      expect(sobre.error?.message).toContain("401");
      expect(sobre.error?.message).toContain("400");
    });

    it("D2 · archivo vacío → 400 que lo dice", async () => {
      const res = await postImports(SID_VALIDADOR, "   \n  ");
      expect(res.status).toBe(400);
      expect(((await res.json()) as Sobre).error?.message).toContain("vacío");
    });

    it("D3 · cabecera con columnas desconocidas → 400 que las nombra", async () => {
      const res = await postImports(
        SID_VALIDADOR,
        ["communeCut;sectorCode;description;contactEmail;consent;nombre", "16101;salud;x;y@z.cl;true;Juan"].join("\n"),
      );
      expect(res.status).toBe(400);
      const sobre = (await res.json()) as Sobre;
      expect(sobre.error?.message).toContain("nombre");
    });

    it("D4 · cabecera sin consent → 400 que dice cuál falta", async () => {
      const res = await postImports(
        SID_VALIDADOR,
        ["communeCut;sectorCode;description;contactEmail", "16101;salud;x;y@z.cl"].join("\n"),
      );
      expect(res.status).toBe(400);
      expect(((await res.json()) as Sobre).error?.message).toContain("consent");
    });

    it("D4b · sin title, beneficiaryKind o urgency la cabecera es 400 y nombra la columna", async () => {
      const base = ["communeCut", "sectorCode", "title", "description", "contactEmail", "consent", "beneficiaryKind", "urgency"];
      for (const falta of ["title", "beneficiaryKind", "urgency"]) {
        const columnas = base.filter((c) => c !== falta);
        const res = await postImports(SID_VALIDADOR, [columnas.join(";"), "16101;salud;x;y;z@z.cl;true;personas;media"].join("\n"));
        expect(res.status, falta).toBe(400);
        expect(((await res.json()) as Sobre).error?.message, falta).toContain(falta);
      }
    });

    it("D5 · cuerpo sin el campo `csv` → 400", async () => {
      const res = await pedir("/canal-territorial/imports", SID_VALIDADOR, {
        method: "POST",
        body: JSON.stringify({ archivo: "no-es-csv" }),
      });
      expect(res.status).toBe(400);
      expect(((await res.json()) as Sobre).error?.code).toBe("VT_VALIDATION_FAILED");
    });
  });

  // ─────────────────────────────────────────── E · la autoridad es la del mandato
  describe("E · sin mandato la carga y el informe son el MISMO 404 indistinguible", () => {
    let importId: string;

    beforeAll(async () => {
      const res = await postImports(SID_VALIDADOR, csvDeLasTresFilas());
      importId = ((await res.json()) as ResumenDeLaCarga).importId;
      lotes.push(importId);
    });

    it("E1 · el gestor territorial no puede cargar: la misma negación que en validación (404)", async () => {
      const res = await postImports(SID_TERRITORIAL, csvDeLasTresFilas());
      expect(res.status).toBe(404);
      const cuerpo = await res.json();
      const acto = await pedir(`/needs/${borradorExistente}/validacion`, SID_TERRITORIAL, {
        method: "POST",
        body: JSON.stringify({ accion: "admitir" }),
      });
      expect(acto.status).toBe(404);
      // La misma negación, byte a byte (salvo la correlación, que varía).
      const sinCorrelacion = (x: unknown) => JSON.stringify(x).replace(/"correlationId":"[^"]*"/, '"correlationId":"<id>"');
      expect(sinCorrelacion(cuerpo)).toBe(sinCorrelacion(await acto.json()));
    });

    it("E2 · la empresa y la universidad sin mandato tampoco cargan", async () => {
      for (const sid of [SID_EMPRESA, SID_UNIVERSIDAD_SIN_MANDATO]) {
        const res = await postImports(sid, csvDeLasTresFilas());
        expect(res.status, sid).toBe(404);
        expect(((await res.json()) as Sobre).error?.code).toBe("VT_NOT_FOUND");
      }
    });

    it("E3 · el informe sólo lo lee el mandato: 404 indistinguible para los demás", async () => {
      for (const sid of [SID_TERRITORIAL, SID_EMPRESA, SID_UNIVERSIDAD_SIN_MANDATO]) {
        const res = await getInforme(sid, importId);
        expect(res.status, sid).toBe(404);
        const cuerpo = await res.json();
        const inexistente = await getInforme(sid, UUID_INEXISTENTE);
        expect(inexistente.status).toBe(404);
        const sinCorrelacion = (x: unknown) => JSON.stringify(x).replace(/"correlationId":"[^"]*"/, '"correlationId":"<id>"');
        expect(sinCorrelacion(cuerpo)).toBe(sinCorrelacion(await inexistente.json()));
      }
      // Y para el mandato, un id inexistente o malformado es el mismo 404.
      const malformado = await getInforme(SID_VALIDADOR, "no-es-un-uuid");
      expect(malformado.status).toBe(404);
      const inexistente = await getInforme(SID_VALIDADOR, UUID_INEXISTENTE);
      expect(inexistente.status).toBe(404);
      expect(((await inexistente.json()) as Sobre).error?.code).toBe("VT_NOT_FOUND");
    });

    it("E4 · sin sesión no hay carga ni informe (401)", async () => {
      const res = await pedir("/canal-territorial/imports", null as unknown as string, {
        method: "POST",
        body: JSON.stringify({ csv: csvDeLasTresFilas() }),
      });
      expect(res.status).toBe(401);
      const informe = await getInforme(null as unknown as string, importId);
      expect(informe.status).toBe(401);
    });
  });
});
