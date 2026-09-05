/**
 * Servicio de dominio Financiamiento — M13 (VT-M13-RF-001 a RF-013).
 * DDL: db/migrations/0018_financiamiento.sql.
 *
 * ------------------------------------------------------------------ LOS DOS P0
 *
 * RF-006 y RF-012 dicen casi lo mismo: una pre-evaluación —la haga una persona o
 * la IA— **no es una decisión**. La base ya lo impone con dos vocabularios
 * disjuntos que no se pueden cruzar. Lo que añade este archivo es **decir por
 * qué**: un 400 mudo haría pensar en una errata, cuando lo que hay es una regla,
 * y quien la topa tiene que entenderla a la primera.
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

/** Lo que una pre-evaluación puede concluir. Son estimaciones, no veredictos. */
export const RESULTADOS_DE_PREEVALUACION = [
  "probable",
  "improbable",
  "requiere_revision",
] as const;

/** Lo que un resultado OFICIAL puede ser. Disjunto del anterior a propósito. */
export const RESULTADOS_OFICIALES = ["adjudicado", "no_adjudicado", "desistido"] as const;

export const ORIGENES = ["manual", "ia"] as const;
export const TIPOS_DE_SUJETO = ["project", "challenge", "organization"] as const;

/** «Dudoso» es el que hace honesta la lista: sin él todo inseguro sería «cumplido». */
export const ESTADOS_DE_CRITERIO = ["cumplido", "faltante", "dudoso"] as const;

export const PAPELES_DE_PARTE = [
  "beneficiario",
  "asesor",
  "operador",
  "financiador",
] as const;

/** El nombre de tabla sale de aquí, jamás de la petición. */
const TABLA_DE_SUJETO: Record<string, string> = {
  project: "project",
  challenge: "challenge",
  organization: "organization",
};

const MIN_FUNDAMENTO = 20;
const URL_VALIDA = /^https?:\/\/\S+$/;

export interface PreEvaluacionInput {
  subjectType?: string;
  subjectId?: string;
  origin?: string;
  outcome?: string;
  rationale?: string;
  criteria?: { label: string; status: string; note?: string }[];
}

export interface ResultadoInput {
  result?: string;
  sourceUrl?: string;
  verifiedOn?: string;
}

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

const noEncontrado = (que: string): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, `${que} no existe o no está disponible.`);
};

/** RF-004. El catálogo es común: se busca sin filtro de tenant. */
export const buscarConvocatorias = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: { q?: string | undefined; abiertas?: boolean | undefined } = {},
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const params: unknown[] = [];
    const condiciones: string[] = [];
    if (filtros.q) {
      params.push(`%${filtros.q}%`);
      condiciones.push(`(c.name ILIKE $${params.length} OR i.name ILIKE $${params.length})`);
    }
    if (filtros.abiertas) {
      // Abierta = hoy cae dentro de la ventana. Se compara en la base, no con el
      // reloj del proceso.
      condiciones.push(
        `(c.opens_on IS NULL OR c.opens_on <= CURRENT_DATE)
         AND (c.closes_on IS NULL OR c.closes_on >= CURRENT_DATE)`,
      );
    }
    const donde = condiciones.length > 0 ? ` WHERE ${condiciones.join(" AND ")}` : "";
    return rows(
      await t.query(
        `SELECT c.*, i.name AS instrument_name, s.name AS source_name, s.kind AS source_kind
           FROM funding_call c
           JOIN funding_instrument i ON i.id = c.instrument_id
           JOIN funding_source s     ON s.id = i.source_id
         ${donde}
          ORDER BY c.closes_on NULLS LAST, c.name`,
        params,
      ),
    );
  });

const exigirConvocatoria = async (t: Tx, callId: string): Promise<void> => {
  const existe = rows(await t.query(`SELECT 1 FROM funding_call WHERE id = $1`, [callId]));
  if (existe.length === 0) noEncontrado("Esa convocatoria");
};

/**
 * RF-005, RF-006, RF-007 y RF-012. El P0 vive en el CHECK de la base; aquí se
 * explica, que es lo que hace que la regla se entienda en vez de parecer un
 * fallo.
 */
export const crearPreEvaluacion = async (
  tx: Tx,
  ctx: RequestContext,
  callId: string,
  input: PreEvaluacionInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const outcome = String(input.outcome ?? "");
    if (!(RESULTADOS_DE_PREEVALUACION as readonly string[]).includes(outcome)) {
      // El mensaje NO dice sólo «valor inválido». Dice qué es esto y qué no es.
      validacion(
        `«${outcome}» no vale aquí: una pre-evaluación no es una decisión y no ` +
          "vincula a nadie. Puede concluir " +
          `${RESULTADOS_DE_PREEVALUACION.join(", ")}. El resultado oficial se ` +
          "registra aparte, con la fuente en la que se publicó.",
      );
    }

    if (!(ORIGENES as readonly string[]).includes(String(input.origin))) {
      validacion(`Origen inválido. Válidos: ${ORIGENES.join(", ")}.`);
    }

    const rationale = String(input.rationale ?? "").trim();
    if (rationale.length < MIN_FUNDAMENTO) {
      validacion(
        `El fundamento necesita al menos ${MIN_FUNDAMENTO} caracteres. Una ` +
          "estimación sin fundamento no se puede discutir, y lo que no se puede " +
          "discutir no se puede corregir.",
      );
    }

    const tabla = TABLA_DE_SUJETO[String(input.subjectType)];
    if (!tabla) {
      validacion(`Tipo de objeto inválido. Válidos: ${TIPOS_DE_SUJETO.join(", ")}.`);
    }
    await exigirConvocatoria(t, callId);

    // Las comprobaciones de integridad de PostgreSQL no atraviesan RLS —medido
    // el 05-09-2026—, así que el sujeto se comprueba visible aquí.
    const visible = rows(
      await t.query(`SELECT 1 FROM ${tabla} WHERE id = $1`, [input.subjectId]),
    );
    if (visible.length === 0) noEncontrado("Ese objeto");

    const fila = rows(
      await t.query(
        `INSERT INTO funding_prescreen
           (organization_id, call_id, subject_type, subject_id, origin, outcome,
            rationale, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          ctx.organizationId,
          callId,
          input.subjectType,
          input.subjectId,
          input.origin,
          outcome,
          rationale,
          ctx.identityId,
        ],
      ),
    )[0];

    for (const c of input.criteria ?? []) {
      if (!(ESTADOS_DE_CRITERIO as readonly string[]).includes(c.status)) {
        validacion(`Estado de criterio inválido. Válidos: ${ESTADOS_DE_CRITERIO.join(", ")}.`);
      }
      await t.query(
        `INSERT INTO funding_prescreen_criterion (prescreen_id, label, status, note)
         VALUES ($1, $2, $3, $4)`,
        [fila?.id, c.label, c.status, c.note ?? null],
      );
    }

    await registrarEvento(t, ctx, {
      eventType: "FundingPrescreenRecorded",
      subjectType: String(input.subjectType),
      subjectId: String(input.subjectId),
      detail: { disposition: outcome },
    });
    return fila!;
  });

export const listarPreEvaluaciones = async (
  tx: Tx,
  ctx: RequestContext,
  subjectType?: string,
  subjectId?: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const params: unknown[] = [];
    let donde = "";
    if (subjectType && subjectId) {
      if (!TABLA_DE_SUJETO[subjectType]) {
        validacion(`Tipo de objeto inválido. Válidos: ${TIPOS_DE_SUJETO.join(", ")}.`);
      }
      params.push(subjectType, subjectId);
      donde = ` WHERE p.subject_type = $1 AND p.subject_id = $2`;
    }
    return rows(
      await t.query(
        `SELECT p.*, c.name AS call_name, c.closes_on
           FROM funding_prescreen p
           JOIN funding_call c ON c.id = p.call_id
         ${donde}
          ORDER BY p.created_at DESC`,
        params,
      ),
    );
  });

export const listarCriterios = async (
  tx: Tx,
  ctx: RequestContext,
  prescreenId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT * FROM funding_prescreen_criterion WHERE prescreen_id = $1 ORDER BY status, label`,
        [prescreenId],
      ),
    ),
  );

/** RF-008, y RF-011 de M05: la postulación puede colgar de un proyecto. */
export const crearPostulacion = async (
  tx: Tx,
  ctx: RequestContext,
  callId: string,
  input: { title?: string; projectId?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (!title) validacion("La postulación necesita un título.");
    await exigirConvocatoria(t, callId);

    if (input.projectId) {
      const proyecto = rows(
        await t.query(`SELECT 1 FROM project WHERE id = $1`, [input.projectId]),
      );
      if (proyecto.length === 0) noEncontrado("Ese proyecto");
    }

    const fila = rows(
      await t.query(
        `INSERT INTO funding_application (organization_id, call_id, project_id, title, created_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [ctx.organizationId, callId, input.projectId ?? null, title, ctx.identityId],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "FundingApplicationOpened",
      subjectType: input.projectId ? "project" : "organization",
      subjectId: String(input.projectId ?? ctx.organizationId),
    });
    return fila!;
  });

const leerPostulacion = async (t: Tx, ctx: RequestContext, id: string): Promise<Row> => {
  const fila = rows(await t.query(`SELECT * FROM funding_application WHERE id = $1`, [id]))[0];
  if (!fila || String(fila.organization_id) !== ctx.organizationId) {
    noEncontrado("Esa postulación");
  }
  return fila!;
};

/** RF-010. La presentación ocurre FUERA; esto registra que ocurrió. */
export const presentarPostulacion = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: { submittedOn?: string; reference?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!input.submittedOn) {
      validacion(
        "Hace falta la fecha en que se presentó: es lo que permite contrastarla " +
          "con el cierre de la convocatoria.",
      );
    }
    const actual = await leerPostulacion(t, ctx, id);
    if (actual.status !== "preparacion") {
      throw new DomainError(ErrorCodes.CONFLICT, "Esa postulación ya fue presentada.");
    }

    const fila = rows(
      await t.query(
        `UPDATE funding_application
            SET status = 'presentada', submitted_on = $2, submission_ref = $3,
                updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [id, input.submittedOn, input.reference ?? null],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "FundingApplicationSubmitted",
      subjectType: "organization",
      subjectId: String(ctx.organizationId),
    });
    return fila!;
  });

/**
 * RF-011 y la otra mitad del P0. Un resultado oficial exige de dónde salió y
 * cuándo se verificó: una recomendación no puede rellenar eso, porque habla de
 * un documento externo que alguien fue a mirar.
 */
export const registrarResultadoOficial = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: ResultadoInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const result = String(input.result ?? "");
    if (!(RESULTADOS_OFICIALES as readonly string[]).includes(result)) {
      validacion(
        `«${result}» no es un resultado oficial. Los oficiales son ` +
          `${RESULTADOS_OFICIALES.join(", ")}. Si lo que tienes es una estimación, ` +
          "va como pre-evaluación, que no vincula a nadie.",
      );
    }
    if (!input.sourceUrl || !URL_VALIDA.test(input.sourceUrl)) {
      validacion(
        "Un resultado oficial necesita la dirección donde se publicó. «Lo dijo un " +
          "correo» no es una fuente que otra persona pueda comprobar.",
      );
    }
    if (!input.verifiedOn) {
      validacion("Falta la fecha en la que se verificó esa publicación.");
    }

    const actual = await leerPostulacion(t, ctx, id);
    if (actual.status === "preparacion") {
      // Un resultado antes de presentar diría que hubo un fallo sobre algo que
      // nadie entregó.
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Esa postulación todavía no se ha presentado: no puede tener resultado.",
      );
    }

    const fila = rows(
      await t.query(
        `UPDATE funding_application
            SET official_result = $2, result_source_url = $3, result_verified_on = $4,
                status = 'cerrada', updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [id, result, input.sourceUrl, input.verifiedOn],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "FundingResultRecorded",
      subjectType: "organization",
      subjectId: String(ctx.organizationId),
      detail: { disposition: result },
    });
    return fila!;
  });

export const listarPostulaciones = async (
  tx: Tx,
  ctx: RequestContext,
  projectId?: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const params: unknown[] = [];
    let donde = "";
    if (projectId) {
      params.push(projectId);
      donde = ` WHERE a.project_id = $1`;
    }
    return rows(
      await t.query(
        `SELECT a.*, c.name AS call_name, c.closes_on, i.name AS instrument_name
           FROM funding_application a
           JOIN funding_call c       ON c.id = a.call_id
           JOIN funding_instrument i ON i.id = c.instrument_id
         ${donde}
          ORDER BY a.created_at DESC`,
        params,
      ),
    );
  });

/** RF-009. */
export const agregarItem = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: { label?: string; required?: boolean },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const label = String(input.label ?? "").trim();
    if (label.length < 3) validacion("El ítem necesita un nombre.");
    await leerPostulacion(t, ctx, id);
    return rows(
      await t.query(
        `INSERT INTO funding_application_item (application_id, label, required)
         VALUES ($1, $2, $3) RETURNING *`,
        [id, label, input.required ?? true],
      ),
    )[0]!;
  });

export const marcarItem = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  itemId: string,
  done: boolean,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    await leerPostulacion(t, ctx, id);
    return rows(
      await t.query(
        `UPDATE funding_application_item SET done = $3, updated_at = now()
          WHERE id = $2 AND application_id = $1 RETURNING *`,
        [id, itemId, done],
      ),
    )[0]!;
  });

export const listarItems = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    await leerPostulacion(t, ctx, id);
    return rows(
      await t.query(
        `SELECT * FROM funding_application_item WHERE application_id = $1
          ORDER BY required DESC, label`,
        [id],
      ),
    );
  });

/** RF-013. */
export const sumarParte = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  organizationId: string,
  papel: string,
): Promise<void> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!(PAPELES_DE_PARTE as readonly string[]).includes(papel)) {
      validacion(`Papel inválido. Válidos: ${PAPELES_DE_PARTE.join(", ")}.`);
    }
    await leerPostulacion(t, ctx, id);
    const existe = rows(
      await t.query(`SELECT 1 FROM organization WHERE id = $1`, [organizationId]),
    );
    if (existe.length === 0) noEncontrado("Esa organización");

    await t.query(
      `INSERT INTO funding_application_party (application_id, organization_id, role)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [id, organizationId, papel],
    );
  });
