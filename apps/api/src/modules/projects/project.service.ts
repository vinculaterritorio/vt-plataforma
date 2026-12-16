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
import { comoDia } from "../../bandeja/pendiente";
import { aConsulta } from "../../busqueda/consulta";
import { esFecha } from "../../common/fecha";
import type { RequestContext } from "@vt/contracts";
import {
  DomainError,
  ErrorCodes,
  MIN_NOTA_CIERRE_PROYECTO,
} from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { validarCamposDeTexto } from "../../common/sanitize";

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

/* El mínimo de la nota de cierre vive en `@vt/contracts` (#280). */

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
    // #219: texto o nada. Una lista llegaba aquí y `String()` la unía con comas.
    validarCamposDeTexto(input, ["title", "summary"]);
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
/*
 * El MISMO WHERE para contar y para listar, construido una sola vez.
 *
 * Si se separan, la pantalla dice «se muestran 2 de 40» cuando el filtro solo
 * casa 3, y quien lo lea concluira que hay 38 escondidas que no existen. Un
 * total que miente es PEOR que ningun total: el segundo al menos no afirma.
 */
const dondeDeProyecto = (filtros: FiltrosDeProyecto): { donde: string; params: unknown[] } => {
  const condiciones: string[] = [];
  const params: unknown[] = [];

  if (filtros.status !== undefined && filtros.status !== "") {
    params.push(exigirEstado(filtros.status));
    condiciones.push(`status = $${params.length}`);
  }
  if (filtros.q !== undefined && filtros.q !== "") {
    // Índice GIN `project.busqueda` (0047: to_tsvector de title+summary) en vez de
    // `ILIKE '%q%'` (scan secuencial a escala nacional). `aConsulta` es el mismo
    // conversor del buscador global: eñe, prefijo en la última palabra, y sólo
    // tokens de letras/dígitos (el `%`, el `_` y las comillas no llegan a existir).
    params.push(aConsulta(filtros.q));
    condiciones.push(`busqueda @@ to_tsquery('spanish', $${params.length})`);
  }
  return {
    donde: condiciones.length > 0 ? ` WHERE ${condiciones.join(" AND ")}` : "",
    params,
  };
};

/** Cuantos casan EN TOTAL, con el filtro puesto. */
export const contarProyectos = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: FiltrosDeProyecto = {},
): Promise<number> => {
  const { donde, params } = dondeDeProyecto(filtros);
  return withTenantContext(tx, ctx, async (t) => {
    const fila = rows(
      await t.query(`SELECT count(*)::int AS n FROM project${donde}`, params),
    )[0] as { n?: number } | undefined;
    return Number(fila?.n ?? 0);
  });
};

/*
 * Acotado desde el 12-09-2026. Antes devolvia TODOS los proyectos de la
 * organizacion: medido contra la base de desarrollo, 53 filas en una sola
 * peticion, sin tope y sin decir cuantos eran.
 *
 * Cabecera `X-Total-Count` mas `limit`/`offset`, la forma que el dueno eligio
 * el 12-09-2026 y la que ya usan needs, organizations, admin/persons y
 * agreements. La cabecera es compatible hacia atras: quien no la mire sigue
 * recibiendo un array.
 */
export const listarProyectos = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: FiltrosDeProyecto = {},
  opciones: { limite: number; desplazamiento: number } = { limite: 100, desplazamiento: 0 },
): Promise<Row[]> => {
  const { donde, params } = dondeDeProyecto(filtros);
  return withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT * FROM project${donde} ORDER BY updated_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, opciones.limite, opciones.desplazamiento],
      ),
    ),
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

    /*
     * 'cierre' NO se alcanza por aquí: es el resultado de `cerrarProyecto`, que
     * exige nota. Medido el 05-09-2026, sin esta línea un
     * `PATCH /projects/:id/status {"status":"cierre"}` dejaba
     * `status: "cierre"` con `closedAt: null` y `closureNote: null`, y la ficha
     * mostraba «Cerrado» al lado del formulario «Cerrar proyecto». Un proyecto
     * que dice estar cerrado sin fecha ni nota de cierre es justo lo que RF-010
     * prohíbe («el cierre es formal o no es»), y el CHECK de 0012 no lo ve
     * porque sólo empareja `closed_at` con `closure_note`, no con `status`.
     */
    if (estado === "cierre") {
      validacion(
        "El cierre no es un cambio de estado: se hace con la acción de cerrar, que pide la nota de cómo terminó.",
      );
    }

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
    if (limpia.length < MIN_NOTA_CIERRE_PROYECTO) {
      validacion(
        `El cierre necesita una nota de al menos ${MIN_NOTA_CIERRE_PROYECTO} caracteres que explique cómo terminó.`,
      );
    }

    const actual = (await leerProyecto(t, id)) ?? noEncontrado();
    const yaCerrado = (): never => {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Ese proyecto ya está cerrado. Recarga la ficha para ver su nota de cierre.",
      );
    };
    if (actual.closed_at != null) yaCerrado();

    /*
     * `AND closed_at IS NULL` y no sólo la lectura de arriba (QA de #229; #284).
     * Medido: con un doble clic, las dos peticiones leían «abierto» antes de que
     * la primera confirmara, las dos hacían el UPDATE y salían DOS 200 y DOS
     * ProjectClosed en la bitácora. Con la condición en el UPDATE, la segunda
     * espera el candado de fila de la primera, reevalúa el WHERE sobre la fila
     * ya cerrada y actualiza cero filas: 409, y sin evento.
     */
    const fila = rows(
      await t.query(
        `UPDATE project
            SET status = $2, closed_at = now(), closure_note = $3, updated_at = now()
          WHERE id = $1 AND closed_at IS NULL
        RETURNING *`,
        [id, "cierre", limpia],
      ),
    )[0];
    if (!fila) yaCerrado();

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

    // La membresía puede ser de una co-ejecutora, que por definición es otra
    // organización. Desde la 0075 (#263, ADR-077) la base sólo deja verla si
    // es del tenant o de una organización que participa en un proyecto de él:
    // una membresía de una organización sin relación sale como inexistente
    // (404), igual que una que no existe. Antes salía 422, y esa diferencia
    // confirmaba a cualquier tenant que el uuid existía en otra parte.
    const membresia = rows(
      await t.query(`SELECT organization_id FROM membership WHERE id = $1`, [membershipId]),
    )[0];
    if (!membresia) {
      throw new DomainError(
        ErrorCodes.NOT_FOUND,
        "Esa membresía no existe o no es de una organización del proyecto. " +
          "Si la persona es de otra institución, súmala primero como organización participante.",
      );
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

    await marcarActividad(t, projectId);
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

/**
 * Deja constancia de que el proyecto se tocó.
 *
 * La lista de `/projects` ordena por `updated_at` y titula esa columna «Última
 * actividad». Sin esto la columna mentía: medido el 05-09-2026, crear un hito,
 * un entregable y un riesgo dejaba `updatedAt` exactamente donde estaba
 * («2026-09-06T03:03:50.643Z» antes y después de los tres), así que el proyecto
 * en el que más se había trabajado caía al fondo de la lista.
 *
 * Sólo cubre lo que escribe M05. Las secciones de M09 (reuniones) y M13
 * (financiamiento) viven en la misma ficha y NO pasan por aquí: mover eso es de
 * sus módulos, no de éste.
 */
const marcarActividad = async (t: Tx, projectId: string): Promise<void> => {
  await t.query(`UPDATE project SET updated_at = now() WHERE id = $1`, [projectId]);
};

/**
 * Proyecto visible o 404. Sirve para LECTURA (listados) y como base de la
 * escritura. Desde la 0128 (D13) el participante también lo ve.
 *
 * Desde la 0109 (#377) la base también exige que el hito, el entregable y el
 * riesgo sean de la organización de su proyecto (claves compuestas
 * `<tabla>_misma_organizacion_que_su_proyecto`, 23503). Esa FK sola daría 500:
 * las escrituras usan `exigirProyectoPropio` para responder 404 antes.
 */
const exigirProyecto = async (t: Tx, projectId: string): Promise<Row> =>
  (await leerProyecto(t, projectId)) ?? noEncontrado();

/**
 * Proyecto de la organización activa, o 404 indistinguible.
 *
 * Tras 0128 el participante LEE el proyecto compartido; los hijos siguen
 * siendo sólo de la dueña. Sin esta comprobación, `exigirProyecto` deja pasar
 * al colaborador y el INSERT revienta en 500 por la FK de la 0109.
 */
const exigirProyectoPropio = async (
  t: Tx,
  projectId: string,
  organizationId: string,
): Promise<Row> => {
  const proyecto = await exigirProyecto(t, projectId);
  if (String(proyecto.organization_id) !== organizationId) noEncontrado();
  return proyecto;
};

/** RF-005. `planned_on` es lo comprometido; `met_on`, lo ocurrido. */
export const crearHito = async (
  tx: Tx,
  ctx: RequestContext,
  projectId: string,
  input: HitoInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    validarCamposDeTexto(input, ["title"]);
    const title = String(input.title ?? "").trim();
    if (!title) validacion("El hito necesita un título.");
    if (!input.plannedOn) {
      validacion("El hito necesita la fecha en la que se compromete.");
    }
    // Sin esto «mañana» llegaba a PostgreSQL y salía 500 (H-71-05, #284).
    if (!esFecha(String(input.plannedOn))) {
      validacion("La fecha comprometida del hito no es una fecha: escríbela como aaaa-mm-dd.");
    }
    await exigirProyectoPropio(t, projectId, ctx.organizationId);

    const fila = rows(
      await t.query(
        `INSERT INTO milestone (project_id, organization_id, title, planned_on)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [projectId, ctx.organizationId, title, input.plannedOn],
      ),
    )[0];

    await marcarActividad(t, projectId);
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
    // Vacío es «hoy» (el COALESCE de abajo); lo que no se acepta es una fecha
    // que no lo es, que el `::date` convertía en 500 (H-71-05, #284).
    if (metOn != null && metOn !== "" && !esFecha(String(metOn))) {
      validacion("La fecha de cumplimiento no es una fecha: escríbela como aaaa-mm-dd o déjala vacía para hoy.");
    }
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
        [hitoId, metOn || null],
      ),
    )[0];

    await marcarActividad(t, String(actual.project_id ?? ""));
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
    validarCamposDeTexto(input, ["title", "description"]);
    const title = String(input.title ?? "").trim();
    if (!title) validacion("El entregable necesita un título.");
    await exigirProyectoPropio(t, projectId, ctx.organizationId);

    const fila = rows(
      await t.query(
        `INSERT INTO deliverable (project_id, organization_id, title, description)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [projectId, ctx.organizationId, title, input.description ?? null],
      ),
    )[0];

    await marcarActividad(t, projectId);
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
 *
 * Desde la 0108 (#375) la base también la rechaza: la clave compuesta
 * `deliverable_evidencia_misma_organizacion` exige que la evidencia sea de la
 * organización del entregable (23503). No se traduce: esta consulta va antes y
 * responde 404 a la ajena o inexistente; quien escriba sin ella recibe un 500,
 * no una referencia cruzada (`m05-el-documento-apuntado-es-de-quien-apunta.sql`).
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

    await marcarActividad(t, String(actual.project_id ?? ""));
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
    validarCamposDeTexto(input, ["description", "mitigation"]);
    const description = String(input.description ?? "").trim();
    if (!description) validacion("El riesgo necesita una descripción.");
    if (!(PROBABILIDADES as readonly string[]).includes(String(input.likelihood))) {
      validacion(`Probabilidad inválida. Válidas: ${PROBABILIDADES.join(", ")}.`);
    }
    if (!(IMPACTOS as readonly string[]).includes(String(input.impact))) {
      validacion(`Impacto inválido. Válidos: ${IMPACTOS.join(", ")}.`);
    }
    await exigirProyectoPropio(t, projectId, ctx.organizationId);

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

    await marcarActividad(t, projectId);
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

    await marcarActividad(t, String(actual.project_id ?? ""));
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

// ═════════════════════════════════════ organizaciones del proyecto (RF-003) ═══
//
// Existía la tabla, existía su política RLS, y existía —desde el primer commit
// de M05— la regla de `agregarMiembro` que consulta las co-ejecutoras. Lo que NO
// existía era forma alguna de escribir en `project_organization`: ninguna ruta,
// ningún servicio. El conjunto permitido nunca crecía más allá de la
// organización dueña, así que esa rama estaba muerta en producción y sólo se
// ejercitaba con un `tx` falso en una prueba unitaria. Esto la despierta.

/** Papeles del CHECK de 0012. La dueña no lleva fila: se deduce de `project`. */
export const PAPELES_DE_ORGANIZACION = [
  "coejecutora",
  "beneficiaria",
  "financiadora",
  "colaboradora",
] as const;

export const sumarOrganizacion = async (
  tx: Tx,
  ctx: RequestContext,
  projectId: string,
  organizationId: string,
  papel: string,
): Promise<void> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!(PAPELES_DE_ORGANIZACION as readonly string[]).includes(papel)) {
      validacion(
        `El papel "${papel}" no existe. Válidos: ${PAPELES_DE_ORGANIZACION.join(", ")}.`,
      );
    }

    const proyecto = (await leerProyecto(t, projectId)) ?? noEncontrado();

    if (String(proyecto.organization_id) === organizationId) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Esa organización es la dueña del proyecto: ya forma parte de él.",
      );
    }

    // `organization` NO está bajo RLS —es el plano de identidad global, ADR-045—,
    // así que se puede comprobar una organización de otro tenant. Se comprueba
    // ANTES de insertar para responder 404 en vez de dejar que la clave foránea
    // reviente con un 500 y el nombre de la tabla dentro.
    const existe = rows(
      await t.query(`SELECT 1 FROM organization WHERE id = $1`, [organizationId]),
    );
    if (existe.length === 0) {
      throw new DomainError(ErrorCodes.NOT_FOUND, "Esa organización no existe.");
    }

    await t.query(
      `INSERT INTO project_organization (project_id, organization_id, role)
       VALUES ($1, $2, $3)
       ON CONFLICT (project_id, organization_id) DO UPDATE SET role = EXCLUDED.role`,
      [projectId, organizationId, papel],
    );

    await marcarActividad(t, projectId);
    await registrarEvento(t, ctx, {
      eventType: "ProjectOrganizationAdded",
      subjectType: "project",
      subjectId: projectId,
      detail: { organizationId, disposition: papel },
    });
  });

/** Con el nombre: un listado de uuid no lo lee nadie. */
export const listarOrganizaciones = async (
  tx: Tx,
  ctx: RequestContext,
  projectId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    await exigirProyecto(t, projectId);
    return rows(
      await t.query(
        `SELECT po.organization_id, po.role, po.added_at, o.legal_name
           FROM project_organization po
           JOIN organization o ON o.id = po.organization_id
          WHERE po.project_id = $1
          ORDER BY po.added_at`,
        [projectId],
      ),
    );
  });

/**
 * RF-004, lado lectura. `person` y `organization` no están bajo RLS, y `membership` deja ver las de co-ejecutoras de proyectos del tenant (0075, ADR-077):
 * la puerta es `project_member`, que sí lo está. Es decir, sólo se ve el
 * equipo de un proyecto que ya se puede ver, y entonces sí se muestran los
 * nombres de las personas de co-ejecutoras de otro tenant —que es exactamente
 * lo que un proyecto multi-institucional necesita.
 */
export const listarMiembros = async (
  tx: Tx,
  ctx: RequestContext,
  projectId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    await exigirProyecto(t, projectId);
    return rows(
      await t.query(
        `SELECT pm.membership_id, pm.role, pm.added_at,
                p.full_name, o.legal_name, m.role AS membership_role
           FROM project_member pm
           JOIN membership m   ON m.id = pm.membership_id
           JOIN organization o ON o.id = m.organization_id
           JOIN vt_identity vi ON vi.id = m.vt_identity_id
           JOIN person p       ON p.id = vi.person_id
          WHERE pm.project_id = $1
          ORDER BY pm.added_at`,
        [projectId],
      ),
    );
  });

/**
 * Quién PUEDE entrar al equipo de este proyecto: la organización dueña y las que
 * ya participan. Es exactamente el conjunto que `agregarMiembro` valida, leído
 * desde el otro lado.
 *
 * Existe porque la pantalla usaba `/admin/memberships`, que sólo devuelve la
 * organización ACTIVA. Con eso, la rama de co-ejecutoras que el API acepta no
 * era alcanzable por ninguna persona: sólo por curl. Un permiso que ninguna
 * pantalla puede ejercer es un permiso que no existe. Y de paso arregla la
 * policy: `/admin/memberships` pide `membership.manage`, así que un
 * representante empresarial no podía ni abrir el selector.
 */
export const listarCandidatos = async (
  tx: Tx,
  ctx: RequestContext,
  projectId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const proyecto = await exigirProyecto(t, projectId);

    const participantes = rows(
      await t.query(`SELECT organization_id FROM project_organization WHERE project_id = $1`, [
        projectId,
      ]),
    ).map((f) => String(f.organization_id));

    const permitidas = [
      String(proyecto.organization_id),
      ...participantes.filter((o) => o !== String(proyecto.organization_id)),
    ];

    // `status = 'active'` no es cosmético: ofrecer una membresía revocada sería
    // ofrecer a alguien que ya no pertenece, y el INSERT sí la aceptaría —la
    // clave foránea sólo exige que exista—.
    return rows(
      await t.query(
        `SELECT m.id, m.role AS membership_role, p.full_name, o.legal_name
           FROM membership m
           JOIN organization o ON o.id = m.organization_id
           JOIN vt_identity vi ON vi.id = m.vt_identity_id
           JOIN person p       ON p.id = vi.person_id
          WHERE m.organization_id = ANY($1::uuid[])
            AND m.status = 'active'
            AND p.deactivated_at IS NULL
          ORDER BY o.legal_name, p.full_name`,
        [permitidas],
      ),
    );
  });

/**
 * Lo que falta hacer con un proyecto — VT-CORE-RF-001 y VT-UX-NEXT-001.
 *
 * Aquí sí hay fecha: `deadline`. Un proyecto cerrado no es un pendiente aunque
 * su plazo haya pasado —ya terminó— y por eso el filtro mira `closed_at` y no
 * sólo el estado: los ocho estados del documento institucional incluyen
 * 'evaluacion', que es POSTERIOR al cierre.
 */
export const pendientes = async (tx: Tx, ctx: RequestContext) =>
  withTenantContext(tx, ctx, async (t) => {
    const filas = rows(
      await t.query(
        `SELECT id, title, status, deadline
           FROM project
          WHERE closed_at IS NULL AND deadline IS NOT NULL
          ORDER BY deadline ASC`,
      ),
    );
    return filas.map((f) => ({
      tipo: "project",
      id: String(f.id),
      titulo: String(f.title),
      estado: String(f.status),
      siguienteAccion:
        "Avanzar el proyecto o cerrarlo con su nota: un plazo que pasa sin cierre deja el trabajo sin resultado escrito.",
      plazo: comoDia(f.deadline),
    }));
  });
