/**
 * Servicio de dominio Formación continua — M08 (RF-001 a RF-008).
 * DDL: db/migrations/0021_formacion_continua.sql.
 *
 * -------------------------------------------------- AGRUPAR NO ES REVELAR (RF-003)
 *
 * «Agregar brechas compatibles de varias organizaciones» choca con el
 * aislamiento por organización: agrupar la brecha de una empresa con la de otra
 * revela que ambas tienen ese hueco, y eso no lo decide quien agrupa. La dueña
 * marca su brecha como `ecosistema` o no la marca, y la base lo impone con una
 * clave foránea compuesta contra una columna generada.
 *
 * Aquí, además, se comprueba la VISIBILIDAD antes de intentarlo. No es
 * redundante: la comprobación de claves foráneas se salta RLS, así que sin este
 * paso la base respondería con el nombre de una restricción —que no puede salir
 * hacia afuera (B3 §32)— en vez de con un no-encontrado. Y no-encontrado es lo
 * correcto: decir «prohibido» confirmaría que esa brecha existe.
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

export const AMBITOS = ["empresa", "sector", "territorio"] as const;
export const VISIBILIDADES = ["institucional", "ecosistema"] as const;
export const MODALIDADES = ["presencial", "online", "mixta"] as const;
export const RESULTADOS = ["aprobada", "reprobada", "sin_evaluacion"] as const;

export interface BrechaInput {
  title?: string;
  description?: string;
  scopeType?: string;
  scopeOrganizationId?: string;
  scopeLabel?: string;
  headcount?: number;
  priority?: string;
  visibility?: string;
}

export interface OfertaInput {
  title?: string;
  description?: string;
  modality?: string;
  hours?: number;
  level?: string;
  startsOn?: string;
  endsOn?: string;
  visibility?: string;
}

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

const noEncontrado = (que: string): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, `${que} no existe o no está disponible.`);
};

/** RF-001 + RF-002. */
export const crearBrecha = async (
  tx: Tx,
  ctx: RequestContext,
  input: BrechaInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (title.length < 3) validacion("La brecha necesita un título.");

    const scopeType = input.scopeType ?? "empresa";
    if (!(AMBITOS as readonly string[]).includes(scopeType)) {
      validacion(`Ámbito inválido. Válidos: ${AMBITOS.join(", ")}.`);
    }

    const visibility = input.visibility ?? "institucional";
    if (!(VISIBILIDADES as readonly string[]).includes(visibility)) {
      validacion(`Visibilidad inválida. Válidas: ${VISIBILIDADES.join(", ")}.`);
    }

    // El CHECK de la base ya lo impide, pero reventaría con el nombre de la
    // restricción dentro. Aquí se dice qué falta y por qué importa.
    const org = input.scopeOrganizationId ?? null;
    const etiqueta = String(input.scopeLabel ?? "").trim() || null;
    if (scopeType === "empresa") {
      if (!org || etiqueta) {
        validacion(
          "Una brecha de empresa se identifica con la organización, y sólo con ella: " +
            "sin saber de quién es, no se puede agrupar con ninguna otra.",
        );
      }
    } else if (!etiqueta || org) {
      validacion(
        `Una brecha de ${scopeType} se identifica con una etiqueta —el sector o el ` +
          `territorio—, y sólo con ella.`,
      );
    }

    const headcount = Number(input.headcount ?? 1);
    if (!Number.isInteger(headcount) || headcount < 1) {
      validacion("Cuántas personas: un entero de 1 en adelante.");
    }

    const fila = rows(
      await t.query(
        `INSERT INTO training_gap
           (organization_id, created_by, title, description, scope_type,
            scope_organization_id, scope_label, headcount, priority, visibility)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [
          ctx.organizationId, // de ctx, nunca del input (ADR-026)
          ctx.identityId,
          title,
          input.description ?? null,
          scopeType,
          org,
          etiqueta,
          headcount,
          input.priority ?? "media",
          visibility,
        ],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "TrainingGapRegistered",
      subjectType: "training_gap",
      subjectId: String(fila?.id ?? ""),
    });
    return fila!;
  });

/** Las propias y las que otras compartieron: lo que la política deja ver. */
export const listarBrechas = async (tx: Tx, ctx: RequestContext): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT g.*, o.legal_name
           FROM training_gap g
           JOIN organization o ON o.id = g.organization_id
          ORDER BY g.created_at DESC
          LIMIT 200`,
      ),
    ),
  );

export const crearGrupo = async (
  tx: Tx,
  ctx: RequestContext,
  input: { title?: string; rationale?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (title.length < 3) validacion("El grupo necesita un título.");
    return rows(
      await t.query(
        `INSERT INTO training_gap_cluster (organization_id, created_by, title, rationale)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [ctx.organizationId, ctx.identityId, title, input.rationale ?? null],
      ),
    )[0]!;
  });

/**
 * RF-003. Comprueba primero que la brecha se VE —RLS ya decidió eso— y deja que
 * la clave foránea compuesta imponga que además esté compartida. Las dos cosas:
 * la primera da un mensaje decente, la segunda es la que no se puede olvidar.
 */
export const agruparBrecha = async (
  tx: Tx,
  ctx: RequestContext,
  clusterId: string,
  gapId: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const grupo = rows(
      await t.query(`SELECT * FROM training_gap_cluster WHERE id = $1`, [clusterId]),
    )[0];
    if (!grupo || String(grupo.organization_id) !== ctx.organizationId) {
      noEncontrado("Ese grupo");
    }

    const brecha = rows(
      await t.query(
        `SELECT id, clusterable, organization_id FROM training_gap WHERE id = $1`,
        [gapId],
      ),
    )[0];

    // Dos casos distintos, y confundirlos le miente a alguien:
    //
    //  - No se ve: no-encontrado, sin más. Decir «existe pero no la
    //    compartieron» ya es contar algo de otra organización.
    //  - Se ve y es MÍA, pero no la compartí: aquí un 404 mentiría sobre una
    //    fila que quien pregunta tiene delante en su propia lista. Lo que
    //    corresponde es decirle qué le falta hacer.
    //
    // El tercer caso —ajena, visible y no agrupable— no existe: la política
    // sólo muestra de las demás las que están en `ecosistema`.
    if (!brecha) noEncontrado("Esa brecha");
    if (brecha!.clusterable !== true) {
      validacion(
        "Esa brecha no está compartida con el ecosistema, así que no se puede agrupar. " +
          "Agrupar es decir en voz alta que existe: la decisión es de quien la registró.",
      );
    }

    return rows(
      await t.query(
        `INSERT INTO training_gap_cluster_member (cluster_id, gap_id)
         VALUES ($1, $2)
         ON CONFLICT (cluster_id, gap_id) DO NOTHING
         RETURNING *`,
        [clusterId, gapId],
      ),
    )[0] ?? { cluster_id: clusterId, gap_id: gapId };
  });

export const listarGrupos = async (tx: Tx, ctx: RequestContext): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT c.*, count(m.gap_id)::int AS miembros
           FROM training_gap_cluster c
           LEFT JOIN training_gap_cluster_member m ON m.cluster_id = c.id
          GROUP BY c.id
          ORDER BY c.created_at DESC`,
      ),
    ),
  );

/** RF-006. Nace en borrador: publicarla es decidir que ya se puede inscribir. */
export const crearOferta = async (
  tx: Tx,
  ctx: RequestContext,
  input: OfertaInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (title.length < 3) validacion("La oferta necesita un título.");

    const modality = input.modality ?? "presencial";
    if (!(MODALIDADES as readonly string[]).includes(modality)) {
      validacion(`Modalidad inválida. Válidas: ${MODALIDADES.join(", ")}.`);
    }

    const hours = input.hours == null ? null : Number(input.hours);
    if (hours !== null && (!Number.isInteger(hours) || hours < 1)) {
      validacion("Las horas son un entero de 1 en adelante.");
    }
    if (input.startsOn && input.endsOn && input.endsOn < input.startsOn) {
      validacion("La fecha de término no puede ser anterior a la de inicio.");
    }

    return rows(
      await t.query(
        `INSERT INTO training_offer
           (organization_id, created_by, title, description, modality, hours, level,
            starts_on, ends_on, visibility)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [
          ctx.organizationId,
          ctx.identityId,
          title,
          input.description ?? null,
          modality,
          hours,
          input.level ?? null,
          input.startsOn ?? null,
          input.endsOn ?? null,
          input.visibility ?? "ecosistema",
        ],
      ),
    )[0]!;
  });

export const publicarOferta = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = rows(await t.query(`SELECT * FROM training_offer WHERE id = $1`, [id]))[0];
    if (!actual || String(actual.organization_id) !== ctx.organizationId) {
      noEncontrado("Esa oferta");
    }
    if (actual!.status === "cerrada") {
      throw new DomainError(ErrorCodes.CONFLICT, "Esa oferta está cerrada.");
    }
    return rows(
      await t.query(
        `UPDATE training_offer SET status = 'vigente', updated_at = now()
          WHERE id = $1 RETURNING *`,
        [id],
      ),
    )[0]!;
  });

/** RF-004. Lo que la política deja ver: las propias y las vigentes ajenas. */
export const buscarOfertas = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: { q?: string | undefined },
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const valores: unknown[] = [];
    let donde = "";
    if (filtros.q) {
      valores.push(String(filtros.q).trim());
      donde = `WHERE to_tsvector('spanish', f.title || ' ' || coalesce(f.description, ''))
                 @@ plainto_tsquery('spanish', $1)`;
    }
    return rows(
      await t.query(
        `SELECT f.*, o.legal_name
           FROM training_offer f
           JOIN organization o ON o.id = f.organization_id
           ${donde}
          ORDER BY f.updated_at DESC
          LIMIT 200`,
        valores,
      ),
    );
  });

/** RF-005. */
export const vincularOfertaConBrecha = async (
  tx: Tx,
  ctx: RequestContext,
  offerId: string,
  gapId: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const oferta = rows(
      await t.query(`SELECT * FROM training_offer WHERE id = $1`, [offerId]),
    )[0];
    if (!oferta || String(oferta.organization_id) !== ctx.organizationId) {
      noEncontrado("Esa oferta");
    }
    const brecha = rows(await t.query(`SELECT id FROM training_gap WHERE id = $1`, [gapId]))[0];
    if (!brecha) noEncontrado("Esa brecha");

    return rows(
      await t.query(
        `INSERT INTO training_offer_gap (offer_id, gap_id) VALUES ($1, $2)
         ON CONFLICT (offer_id, gap_id) DO NOTHING RETURNING *`,
        [offerId, gapId],
      ),
    )[0] ?? { offer_id: offerId, gap_id: gapId };
  });

/**
 * RF-007. `personLabel` y no una identidad: hoy no existe el rol de estudiante
 * —lo mismo que bloqueó RF-005 de M07—, así que se registra a quién inscribió la
 * institución sin inventar una cuenta que la plataforma no puede autenticar.
 */
export const inscribir = async (
  tx: Tx,
  ctx: RequestContext,
  offerId: string,
  input: { personLabel?: string; personId?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const oferta = rows(
      await t.query(`SELECT * FROM training_offer WHERE id = $1`, [offerId]),
    )[0];
    if (!oferta) noEncontrado("Esa oferta");

    const label = String(input.personLabel ?? "").trim();
    if (label.length < 2) validacion("Hace falta a nombre de quién va la inscripción.");

    return rows(
      await t.query(
        `INSERT INTO training_enrollment
           (offer_id, organization_id, created_by, person_label, person_id)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [offerId, ctx.organizationId, ctx.identityId, label, input.personId ?? null],
      ),
    )[0]!;
  });

/** RF-008. Finalizar EQUIVALE a decir cómo terminó: la base no admite lo otro. */
export const finalizarParticipacion = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: { result?: string; note?: string; completedOn?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = rows(
      await t.query(`SELECT * FROM training_enrollment WHERE id = $1`, [id]),
    )[0];
    if (!actual || String(actual.organization_id) !== ctx.organizationId) {
      noEncontrado("Esa participación");
    }

    const result = String(input.result ?? "");
    if (!(RESULTADOS as readonly string[]).includes(result)) {
      validacion(
        `Finalizar exige decir cómo terminó. Válidos: ${RESULTADOS.join(", ")}. ` +
          `Una participación marcada como terminada sin resultado ocupa el lugar de un dato ` +
          `y no es uno.`,
      );
    }

    return rows(
      await t.query(
        `UPDATE training_enrollment
            SET status = 'finalizada', completed_on = COALESCE($2::date, current_date),
                result = $3, result_note = $4, updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [id, input.completedOn ?? null, result, input.note ?? null],
      ),
    )[0]!;
  });

export const listarParticipaciones = async (
  tx: Tx,
  ctx: RequestContext,
  offerId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT * FROM training_enrollment WHERE offer_id = $1 ORDER BY created_at DESC`,
        [offerId],
      ),
    ),
  );
