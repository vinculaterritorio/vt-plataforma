/**
 * Servicio de dominio Project — M05 (VT-M05-RF-001 a RF-010).
 * DDL: db/migrations/0012_proyectos.sql.
 *
 * Reglas inviolables materializadas aquí, cada una porque algo salió mal sin ella
 * en este mismo repositorio:
 *
 *  - `organization_id` sale SIEMPRE de `ctx`, jamás del input (ADR-026).
 *  - Toda consulta corre dentro de `withTenantContext` (ADR-042). Sin eso, RLS no
 *    ve tenant y la política no deja pasar nada — o peor, un INSERT en una tabla
 *    sin política escribe donde no debe.
 *  - Un valor de filtro que no existe es **400**, no una lista vacía. Una lista
 *    vacía es indistinguible de «no hay ninguno» y esconde la errata de quien
 *    llama. Costó cuatro pruebas en `/needs` antes de aprenderse.
 *  - El texto de búsqueda viaja como parámetro. Interpolarlo daría a cualquiera
 *    con sesión un SELECT arbitrario dentro de su tenant, y RLS no repara
 *    consultas: filtra filas.
 *  - Un miembro es de la organización dueña o de una co-ejecutora. **La base NO
 *    lo impone** —su FK sólo exige que la membresía exista— porque el conjunto
 *    permitido es variable. Vive aquí, con prueba propia por los dos lados.
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

/**
 * Los ocho del documento institucional §26, literales, y los mismos que el CHECK
 * de la migración 0012. Están en los dos sitios a propósito: el motor impide el
 * dato malo, y esta lista permite responder 400 con un mensaje útil en vez de
 * dejar que reviente el driver.
 */
export const ESTADOS_DE_PROYECTO = [
  "revision",
  "formulacion",
  "aprobacion",
  "ejecucion",
  "observacion",
  "suspendido",
  "cierre",
  "evaluacion",
] as const;

export const PAPELES_DE_MIEMBRO = ["responsable", "participante", "tutor", "contraparte"] as const;

const MIN_NOTA_CIERRE = 10;

export interface ProyectoInput {
  title?: string;
  summary?: string;
  challengeId?: string;
}

export interface FiltrosDeProyecto {
  status?: string | undefined;
  q?: string | undefined;
}

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

/** Inexistente y no autorizado son indistinguibles: RLS ya filtró (B3 §33). */
const noEncontrado = (): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, "El proyecto no existe o no está disponible.");
};

const exigirEstado = (estado: string): string => {
  if (!(ESTADOS_DE_PROYECTO as readonly string[]).includes(estado)) {
    validacion(
      `El estado "${estado}" no existe. Estados válidos: ${ESTADOS_DE_PROYECTO.join(", ")}.`,
    );
  }
  return estado;
};

/** SELECT del proyecto dentro del tenant. `null` si RLS no lo deja ver. */
const leerProyecto = async (t: Tx, id: string): Promise<Row | null> =>
  rows(await t.query(`SELECT * FROM project WHERE id = $1`, [id]))[0] ?? null;

/**
 * RF-001 y RF-002: nace de un desafío o por otra ruta autorizada.
 * El desafío se comprueba ANTES de insertar para responder 404 en vez de dejar
 * que la clave foránea reviente con un 500 y el nombre de la tabla dentro.
 */
export const crearProyecto = async (
  tx: Tx,
  ctx: RequestContext,
  input: ProyectoInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (!title) validacion("El proyecto necesita un título.");

    if (input.challengeId) {
      const visible = rows(
        await t.query(`SELECT 1 FROM challenge WHERE id = $1`, [input.challengeId]),
      );
      if (visible.length === 0) {
        throw new DomainError(
          ErrorCodes.NOT_FOUND,
          "El desafío no existe o no está disponible.",
        );
      }
    }

    const fila = rows(
      await t.query(
        `INSERT INTO project (organization_id, created_by, title, summary, challenge_id)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [
          ctx.organizationId, // de ctx, nunca del input
          ctx.identityId,
          title,
          input.summary ?? null,
          input.challengeId ?? null,
        ],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "ProjectCreated",
      subjectType: "project",
      subjectId: String(fila?.id ?? ""),
      ...(input.challengeId ? { detail: { challengeId: input.challengeId } } : {}),
    });

    return fila!;
  });

/** Listado del tenant con filtros opcionales, validados. */
export const listarProyectos = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: FiltrosDeProyecto = {},
): Promise<Row[]> => {
  const condiciones: string[] = [];
  const params: unknown[] = [];

  if (filtros.status !== undefined && filtros.status !== "") {
    params.push(exigirEstado(filtros.status));
    condiciones.push(`status = $${params.length}`);
  }
  if (filtros.q !== undefined && filtros.q !== "") {
    params.push(`%${filtros.q}%`);
    condiciones.push(`(title ILIKE $${params.length} OR summary ILIKE $${params.length})`);
  }
  const donde = condiciones.length > 0 ? ` WHERE ${condiciones.join(" AND ")}` : "";

  return withTenantContext(tx, ctx, async (t) =>
    rows(await t.query(`SELECT * FROM project${donde} ORDER BY updated_at DESC`, params)),
  );
};

export const obtenerProyecto = async (tx: Tx, ctx: RequestContext, id: string): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => (await leerProyecto(t, id)) ?? noEncontrado());

/**
 * RF-008 y RF-009. Pausar y reactivar no son operaciones aparte: son este mismo
 * cambio con `suspendido` y con el estado al que se vuelve.
 *
 * La única transición que se restringe es la que el documento sí fija: la
 * evaluación es POSTERIOR al cierre. Cualquier otra desde un proyecto cerrado
 * lo reabriría sin dejar constancia, y el flujo aprobado no contempla
 * reapertura. No se inventa un grafo completo de transiciones: el spec congelado
 * no lo trae, y ponerlo aquí sería decidir producto desde el servicio.
 */
export const cambiarEstado = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  estado: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirEstado(estado);
    const actual = (await leerProyecto(t, id)) ?? noEncontrado();

    if (actual.closed_at != null && estado !== "evaluacion") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Un proyecto cerrado sólo puede pasar a evaluación.",
      );
    }

    const fila = rows(
      await t.query(
        `UPDATE project SET status = $2, updated_at = now() WHERE id = $1 RETURNING *`,
        [id, estado],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "ProjectStatusChanged",
      subjectType: "project",
      subjectId: id,
      detail: { disposition: estado },
    });

    return fila!;
  });

/** RF-010: el cierre es formal o no es. */
export const cerrarProyecto = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  nota: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const limpia = String(nota ?? "").trim();
    if (limpia.length < MIN_NOTA_CIERRE) {
      validacion(
        `El cierre necesita una nota de al menos ${MIN_NOTA_CIERRE} caracteres que explique cómo terminó.`,
      );
    }

    const actual = (await leerProyecto(t, id)) ?? noEncontrado();
    if (actual.closed_at != null) {
      throw new DomainError(ErrorCodes.CONFLICT, "Ese proyecto ya está cerrado.");
    }

    const fila = rows(
      await t.query(
        `UPDATE project
            SET status = $2, closed_at = now(), closure_note = $3, updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [id, "cierre", limpia],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "ProjectClosed",
      subjectType: "project",
      subjectId: id,
    });

    return fila!;
  });

/**
 * RF-004. La regla de pertenencia vive aquí porque no cabe en una clave foránea:
 * el conjunto permitido es la organización dueña MÁS las co-ejecutoras, que
 * cambian con el proyecto. La FK de `project_member` sólo exige que la membresía
 * exista, y aceptaría a cualquiera de cualquier tenant.
 */
export const agregarMiembro = async (
  tx: Tx,
  ctx: RequestContext,
  projectId: string,
  membershipId: string,
  papel: string,
): Promise<void> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!(PAPELES_DE_MIEMBRO as readonly string[]).includes(papel)) {
      validacion(`El papel "${papel}" no existe. Válidos: ${PAPELES_DE_MIEMBRO.join(", ")}.`);
    }

    const proyecto = (await leerProyecto(t, projectId)) ?? noEncontrado();

    // La membresía se lee SIN el filtro del tenant activo: puede ser de una
    // co-ejecutora, que por definición es otra organización.
    const membresia = rows(
      await t.query(`SELECT organization_id FROM membership WHERE id = $1`, [membershipId]),
    )[0];
    if (!membresia) {
      throw new DomainError(ErrorCodes.NOT_FOUND, "Esa membresía no existe.");
    }

    const coejecutoras = rows(
      await t.query(`SELECT organization_id FROM project_organization WHERE project_id = $1`, [
        projectId,
      ]),
    ).map((f) => String(f.organization_id));

    const permitidas = new Set([String(proyecto.organization_id), ...coejecutoras]);
    if (!permitidas.has(String(membresia.organization_id))) {
      validacion(
        "Esa persona no pertenece a la organización del proyecto ni a una co-ejecutora. " +
          "Súmala primero como organización participante.",
      );
    }

    await t.query(
      `INSERT INTO project_member (project_id, membership_id, role)
       VALUES ($1, $2, $3)
       ON CONFLICT (project_id, membership_id) DO UPDATE SET role = EXCLUDED.role`,
      [projectId, membershipId, papel],
    );

    await registrarEvento(t, ctx, {
      eventType: "ProjectMemberAdded",
      subjectType: "project",
      subjectId: projectId,
      detail: { membershipId },
    });
  });

// ═══════════════════════════════════════════ hitos, entregables y riesgos ═══
//
// Los tres cuelgan de un proyecto y comparten la misma comprobación: el padre
// tiene que ser visible en el tenant. RLS lo escondería al leer, pero un INSERT
// con un `project_id` ajeno fallaría por la política con un error del driver, y
// el contrato pide 404 indistinguible, no un 500 con SQL dentro.
//
// NO se impide añadir hijos a un proyecto cerrado. Podría parecer razonable,
// pero el spec congelado no lo dice, y ya se decidió no inventar reglas de
// producto desde el servicio. Queda escrito para que su ausencia no se lea como
// un descuido.

export const PROBABILIDADES = ["baja", "media", "alta"] as const;
export const IMPACTOS = ["bajo", "medio", "alto"] as const;
export const ESTADOS_DE_RIESGO = ["abierto", "mitigado", "materializado", "cerrado"] as const;

export interface HitoInput {
  title?: string;
  plannedOn?: string;
}
export interface EntregableInput {
  title?: string;
  description?: string;
}
export interface RiesgoInput {
  description?: string;
  likelihood?: string;
  impact?: string;
  mitigation?: string;
}

/** Proyecto visible o 404. Se usa antes de crear cualquier hijo. */
const exigirProyecto = async (t: Tx, projectId: string): Promise<Row> =>
  (await leerProyecto(t, projectId)) ?? noEncontrado();

/** RF-005. `planned_on` es lo comprometido; `met_on`, lo ocurrido. */
export const crearHito = async (
  tx: Tx,
  ctx: RequestContext,
  projectId: string,
  input: HitoInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (!title) validacion("El hito necesita un título.");
    if (!input.plannedOn) {
      validacion("El hito necesita la fecha en la que se compromete.");
    }
    await exigirProyecto(t, projectId);

    const fila = rows(
      await t.query(
        `INSERT INTO milestone (project_id, organization_id, title, planned_on)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [projectId, ctx.organizationId, title, input.plannedOn],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "MilestoneCreated",
      subjectType: "project",
      subjectId: projectId,
    });
    return fila!;
  });

/**
 * Cumplir NO pisa `planned_on`. Si lo hiciera, el indicador «proyectos con hitos
 * al día» (§34 del documento) diría que todo se cumplió a tiempo, siempre.
 */
export const cumplirHito = async (
  tx: Tx,
  ctx: RequestContext,
  hitoId: string,
  metOn?: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = rows(await t.query(`SELECT * FROM milestone WHERE id = $1`, [hitoId]))[0];
    if (!actual) {
      throw new DomainError(ErrorCodes.NOT_FOUND, "Ese hito no existe o no está disponible.");
    }
    if (actual.met_on != null) {
      throw new DomainError(ErrorCodes.CONFLICT, "Ese hito ya está cumplido.");
    }

    const fila = rows(
      await t.query(
        `UPDATE milestone SET met_on = COALESCE($2::date, CURRENT_DATE) WHERE id = $1 RETURNING *`,
        [hitoId, metOn ?? null],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "MilestoneMet",
      subjectType: "project",
      subjectId: String(actual.project_id ?? ""),
    });
    return fila!;
  });

export const listarHitos = async (
  tx: Tx,
  ctx: RequestContext,
  projectId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    await exigirProyecto(t, projectId);
    return rows(
      await t.query(`SELECT * FROM milestone WHERE project_id = $1 ORDER BY planned_on`, [
        projectId,
      ]),
    );
  });

/** RF-006. Nacen pendientes: la fecha de entrega la pone entregar, no crear. */
export const crearEntregable = async (
  tx: Tx,
  ctx: RequestContext,
  projectId: string,
  input: EntregableInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (!title) validacion("El entregable necesita un título.");
    await exigirProyecto(t, projectId);

    const fila = rows(
      await t.query(
        `INSERT INTO deliverable (project_id, organization_id, title, description)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [projectId, ctx.organizationId, title, input.description ?? null],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "DeliverableCreated",
      subjectType: "project",
      subjectId: projectId,
    });
    return fila!;
  });

/**
 * La evidencia se comprueba VISIBLE en el tenant, y esto no es redundante con la
 * clave foránea: medido el 05-09-2026, un `file_asset` de otra organización es
 * invisible al leer -0 filas bajo RLS- y aun así el INSERT que lo enlaza pasa,
 * porque las comprobaciones de integridad referencial de PostgreSQL no atraviesan
 * RLS. Sin esta consulta quedaría una referencia cruzada entre tenants.
 */
export const entregarEntregable = async (
  tx: Tx,
  ctx: RequestContext,
  entregableId: string,
  evidenceFileId?: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = rows(await t.query(`SELECT * FROM deliverable WHERE id = $1`, [entregableId]))[0];
    if (!actual) {
      throw new DomainError(
        ErrorCodes.NOT_FOUND,
        "Ese entregable no existe o no está disponible.",
      );
    }
    if (actual.status === "entregado") {
      throw new DomainError(ErrorCodes.CONFLICT, "Ese entregable ya fue entregado.");
    }

    if (evidenceFileId) {
      const visible = rows(
        await t.query(`SELECT 1 FROM file_asset WHERE id = $1`, [evidenceFileId]),
      );
      if (visible.length === 0) {
        throw new DomainError(
          ErrorCodes.NOT_FOUND,
          "Esa evidencia no existe o no está disponible.",
        );
      }
    }

    const fila = rows(
      await t.query(
        `UPDATE deliverable
            SET status = $2, delivered_at = now(),
                evidence_file_id = COALESCE($3, evidence_file_id)
          WHERE id = $1
        RETURNING *`,
        [entregableId, "entregado", evidenceFileId ?? null],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "DeliverableDelivered",
      subjectType: "project",
      subjectId: String(actual.project_id ?? ""),
    });
    return fila!;
  });

export const listarEntregables = async (
  tx: Tx,
  ctx: RequestContext,
  projectId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    await exigirProyecto(t, projectId);
    return rows(
      await t.query(`SELECT * FROM deliverable WHERE project_id = $1 ORDER BY created_at`, [
        projectId,
      ]),
    );
  });

/** RF-007. Sin enunciado no hay riesgo: uno que no se escribe no se mitiga. */
export const registrarRiesgo = async (
  tx: Tx,
  ctx: RequestContext,
  projectId: string,
  input: RiesgoInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const description = String(input.description ?? "").trim();
    if (!description) validacion("El riesgo necesita una descripción.");
    if (!(PROBABILIDADES as readonly string[]).includes(String(input.likelihood))) {
      validacion(`Probabilidad inválida. Válidas: ${PROBABILIDADES.join(", ")}.`);
    }
    if (!(IMPACTOS as readonly string[]).includes(String(input.impact))) {
      validacion(`Impacto inválido. Válidos: ${IMPACTOS.join(", ")}.`);
    }
    await exigirProyecto(t, projectId);

    const fila = rows(
      await t.query(
        `INSERT INTO project_risk
           (project_id, organization_id, description, likelihood, impact, mitigation)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [
          projectId,
          ctx.organizationId,
          description,
          input.likelihood,
          input.impact,
          input.mitigation ?? null,
        ],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "RiskRegistered",
      subjectType: "project",
      subjectId: projectId,
    });
    return fila!;
  });

export const cambiarEstadoRiesgo = async (
  tx: Tx,
  ctx: RequestContext,
  riesgoId: string,
  estado: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!(ESTADOS_DE_RIESGO as readonly string[]).includes(estado)) {
      validacion(`Estado de riesgo inválido. Válidos: ${ESTADOS_DE_RIESGO.join(", ")}.`);
    }
    const actual = rows(await t.query(`SELECT * FROM project_risk WHERE id = $1`, [riesgoId]))[0];
    if (!actual) {
      throw new DomainError(ErrorCodes.NOT_FOUND, "Ese riesgo no existe o no está disponible.");
    }

    const fila = rows(
      await t.query(`UPDATE project_risk SET status = $2 WHERE id = $1 RETURNING *`, [
        riesgoId,
        estado,
      ]),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "RiskStatusChanged",
      subjectType: "project",
      subjectId: String(actual.project_id ?? ""),
      detail: { disposition: estado },
    });
    return fila!;
  });

export const listarRiesgos = async (
  tx: Tx,
  ctx: RequestContext,
  projectId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    await exigirProyecto(t, projectId);
    return rows(
      await t.query(`SELECT * FROM project_risk WHERE project_id = $1 ORDER BY created_at`, [
        projectId,
      ]),
    );
  });
