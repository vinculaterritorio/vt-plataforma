/**
 * Servicio de dominio Challenge — VS-01 (VT-ES-0018).
 * Specs: S-007 (specs/001-vs01/spec.md). DDL: db/migrations/0002:28-44.
 * Creación directa permitida (need_id NULL — VT-M03-RF-003). Nace draft+private.
 *
 * Publicar SIGUE sin ser un PATCH de `status` (B3 §29): es `enviarAMatching`, que
 * sube el estado y la visibilidad a la vez porque el motor no deja hacer una sin
 * la otra. Donde esta cabecera decía «será una acción explícita futura
 * (VT-SEC-VIS-001)», ese futuro es la migración 0036 y la mitad de abajo de este
 * archivo.
 */
import { validarDetalle } from "../../bitacora/detalle";
import { TOPE_DEL_LISTADO } from "../../listado/tope";
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes, MIN_MOTIVO_DESAFIO, type ChallengeDraftInput } from "@vt/contracts";
import { withAdmissibilityReviewContext, withTenantContext, type Tx } from "@vt/auth";
import { ES_UUID } from "../needs/need.service";
import { validarCamposDeTexto } from "../../common/sanitize";
import { MotivoDeConflicto, motivoDeConflicto } from "../../common/motivo-de-conflicto";
import { MENSAJE_DE_AUTORREVISION, presentoLoQueSeRevisa } from "../../common/quien-decide-admisibilidad";

/*
 * VT-AI-02-001 (P0): «el agente de admisibilidad no adopta por sí solo rechazos
 * institucionales definitivos».
 *
 * Aquí no hay agente de admisibilidad, y eso no es lo que lo cumple. Lo que lo
 * cumple es que la revisión exige una IDENTIDAD humana distinta de quien creó el
 * desafío —el CHECK `challenge_revision_no_es_autorrevision` de la migración
 * 0036— y que el rechazo escribe `closed_by` con esa identidad. El día que se
 * añada el agente, seguirá sin poder rechazar solo: no hay puerta por la que
 * hacerlo.
 */
type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

/**
 * Mismo 404, palabra por palabra, para el id malformado y para el ajeno.
 * `challenge.id` es de tipo `uuid`: sin esta comprobación, «no-es-un-uuid» sale
 * por PostgreSQL como 22P02 y el filtro global lo convierte en 500. Ver la nota
 * larga en `need.service.ts`.
 */
const noExiste = (): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, "El desafío no existe o no está disponible.");
};

/** ¿Mandó el cliente esta clave? `null` = «déjalo vacío»; ausente = «no lo toques». */
const mandado = (input: object, clave: string): boolean =>
  Object.prototype.hasOwnProperty.call(input, clave) &&
  (input as Record<string, unknown>)[clave] !== undefined;

/*
 * ───────────────────────────── LA REVISIÓN DE ADMISIBILIDAD ENTRE ORGANIZACIONES
 *
 * Migración 0081. Enviar un desafío a revisión es un acto explícito de
 * compartir con quien revisa: desde ese momento, y sólo desde ese momento, la
 * organización revisora puede leer el desafío y registrar su decisión.
 *
 * DECISIÓN DEL DUEÑO, ratificada el 07-10-2026 (interina
 * desde el 02-10-2026): revisa la organización `kind = 'operador'`
 * (hoy una, la Secretaría Técnica Ñuble); si las dos organizaciones declaran
 * región, deben coincidir. La regla NO está en este archivo: vive en la
 * función `vt_organizaciones_en_revision()` de la base. Aquí sólo se decide
 * QUÉ operaciones declaran el alcance, y son cuatro:
 *
 *   · leer un desafío (`obtenerDesafio`),
 *   · listarlos y contarlos para la pantalla (`listarDesafios` y
 *     `contarDesafios` con `conRevision`),
 *   · registrar la decisión (`registrarRevision`), y
 *   · la bandeja (`pendientes`).
 *
 * Todo lo demás —editar, enviar, priorizar, clasificar, enviar a matching,
 * cerrar— corre SIN el alcance, así que para quien revisa el desafío ajeno no
 * existe en esas rutas: el 404 de siempre, sin una rama nueva que mantener.
 * «Quien revisa decide la admisibilidad; lo demás es de la dueña.»
 *
 * La exportación (`exports.controller.ts`) llama a `listarDesafios` sin
 * `conRevision`: una copia del catálogo no se lleva desafíos de otra
 * organización.
 */

/**
 * CÓMO SE CERRÓ un desafío (#350, E1 — concilio del 13-10-2026). La
 * organización dueña puede cerrar su desafío mientras está en revisión: es
 * retirar lo propio. Pero esa fila queda igual que la de un desafío declarado
 * inadmisible —`closed`, `closed_by`, `closure_reason`— y ninguna columna las
 * distingue. Lo que las distingue ya está escrito, en la bitácora: el evento
 * del cierre y el estado desde el que se cerró (`detail.from`, VT-BPM-002).
 *
 *   inadmissible           `ChallengeRejected`: lo decidió quien revisa;
 *   withdrawn_from_review  `ChallengeClosed` desde `submitted`: lo retiró su
 *                          organización estando en revisión;
 *   closed                 cualquier otro `ChallengeClosed`.
 *
 * Sin migración: es una lectura. `closed` es terminal (0036), así que hay a lo
 * sumo un evento de cierre; el ORDER BY es por si una fila anterior a esa regla
 * tuviera dos. `audit_event` lleva RLS por inquilino: quien lee el desafío
 * desde OTRA organización (el alcance de revisión) no ve el historial de la
 * dueña, la subconsulta no trae fila y el dato sale NULL, que el contrato
 * declara como «no se informa». Nunca sale «inadmisible» por omisión.
 */
function comoSeCerro(idDelDesafio: string, organizacionDuena: string): string {
  return `(SELECT CASE WHEN a.event_type = 'ChallengeRejected' THEN 'inadmissible'
                       WHEN a.detail->>'from' = 'submitted' THEN 'withdrawn_from_review'
                       ELSE 'closed' END
             FROM audit_event a
            WHERE a.organization_id = ${organizacionDuena}
              AND a.subject_type = 'challenge'
              AND a.subject_id = ${idDelDesafio}
              AND a.event_type IN ('ChallengeClosed', 'ChallengeRejected')
            ORDER BY a.occurred_at DESC, a.id DESC
            LIMIT 1)`;
}

/**
 * Las columnas del desafío, el nombre de la organización que lo presenta y, de
 * su necesidad de origen, lo que hace falta para saber quién decide la
 * admisibilidad (#350, E2): si la necesidad se pudo LEER en este contexto y
 * quién la registró. `need` lleva RLS forzada: un LEFT JOIN sin fila es «no la
 * leo», y por eso `need_legible` va aparte de `need_created_by` —un nulo solo
 * no distinguiría «no hay necesidad» de «no me la dejan ver»—. Ninguna de las
 * dos columnas sale hacia el cliente.
 */
const CON_ORGANIZACION = `SELECT c.*, o.legal_name AS organization_name,
          (n.id IS NOT NULL) AS need_legible, n.created_by AS need_created_by,
          CASE WHEN c.status = 'closed' THEN ${comoSeCerro("c.id", "c.organization_id")} END AS closed_as
     FROM challenge c
     JOIN organization o ON o.id = c.organization_id
     LEFT JOIN need n ON n.id = c.need_id`;

/** Lo mismo que trae `CON_ORGANIZACION` de la necesidad de origen, para una fila ya leída o recién escrita. */
const conNecesidadDeOrigen = async (t: Tx, fila: Row): Promise<Row> => {
  if (fila.need_id === null || fila.need_id === undefined) {
    return { ...fila, need_legible: false, need_created_by: null };
  }
  const necesidad = rows(await t.query(`SELECT created_by FROM need WHERE id = $1`, [fila.need_id]))[0];
  return { ...fila, need_legible: necesidad !== undefined, need_created_by: necesidad?.created_by ?? null };
};

/**
 * Añade a una fila recién escrita el nombre de su organización. `organization`
 * no lleva RLS: es el directorio. Los `UPDATE … RETURNING *` no lo traen, y la
 * respuesta tiene que tener la misma forma venga de una lectura o de una acción.
 */
const conOrganizacion = async (t: Tx, fila: Row): Promise<Row> => {
  const org = rows(
    await t.query(`SELECT legal_name FROM organization WHERE id = $1`, [fila.organization_id]),
  )[0];
  // E1. Se lee DESPUÉS de anotar el evento, en la misma transacción: la
  // respuesta de «cerrar» ya dice cómo se cerró.
  const cierre =
    fila.status === "closed"
      ? rows(await t.query(`SELECT ${comoSeCerro("$1", "$2")} AS closed_as`, [fila.id, fila.organization_id]))[0]
      : undefined;
  return {
    ...(await conNecesidadDeOrigen(t, fila)),
    organization_name: org?.legal_name ?? null,
    closed_as: cierre?.closed_as ?? null,
  };
};

/** ¿Es de otra organización que la del contexto? Sólo puede serlo bajo el alcance de revisión. */
const esAjeno = (fila: Row, ctx: RequestContext): boolean =>
  String(fila.organization_id) !== String(ctx.organizationId);

export const crearDesafio = async (tx: Tx, ctx: RequestContext, input: ChallengeDraftInput): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    // #219: texto o nada. Una lista llegaba a `pg` y se guardaba como `{"a","b"}`.
    validarCamposDeTexto(input, ["title", "objective", "scope"]);
    if (!input.title) throw new DomainError(ErrorCodes.VALIDATION_FAILED, "El desafío requiere un título.");
    const res = await t.query(
      `INSERT INTO challenge (organization_id, need_id, created_by, title, objective, scope)
       VALUES ($1, NULL, $2, $3, $4, $5) RETURNING *`,
      [ctx.organizationId, ctx.identityId, input.title, input.objective ?? null, input.scope ?? null],
    );
    const challenge = rows(res)[0];
    if (!challenge) throw new DomainError(ErrorCodes.CONFLICT, "El desafío no pudo crearse.");
    await t.query(
      `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id)
       VALUES ($1, $2, 'ChallengeCreated', 'challenge', $3, false, $4::jsonb, $5)`,
      [ctx.organizationId, ctx.identityId, challenge.id, JSON.stringify({ subjectId: challenge.id }), ctx.correlationId],
    );
    return conOrganizacion(t, challenge);
  });

/**
 * Listado con tope — corrección de seguridad del 07-09-2026, la misma que en
 * `need.service.ts`: sin LIMIT, este listado entregaba el catálogo entero y
 * anulaba el permiso separado de exportación masiva. El porqué completo está
 * escrito allí, junto a TOPE_DEL_LISTADO.
 */
export const listarDesafios = async (
  tx: Tx,
  ctx: RequestContext,
  opciones: {
    limite?: number;
    desplazamiento?: number;
    /**
     * Incluye los desafíos que otra organización envió a la revisión de ésta.
     * Sólo lo pide la pantalla (`GET /challenges`); la exportación no.
     */
    conRevision?: boolean;
  } = {},
): Promise<Row[]> =>
  (opciones.conRevision ? withAdmissibilityReviewContext : withTenantContext)(tx, ctx, async (t) =>
    rows(
      await t.query(
        `${CON_ORGANIZACION} ORDER BY c.created_at DESC, c.id DESC LIMIT $1 OFFSET $2`,
        [opciones.limite ?? TOPE_DEL_LISTADO, opciones.desplazamiento ?? 0],
      ),
    ),
  );

/**
 * El total del listado, con el mismo alcance que `listarDesafios`: RLS y nada
 * más. Sin él, `GET /challenges` era el único listado paginado que no mandaba
 * `X-Total-Count` y la pantalla sólo podía decir «llegó al tope» (H-71-10, #285).
 */
export const contarDesafios = async (
  tx: Tx,
  ctx: RequestContext,
  opciones: { conRevision?: boolean } = {},
): Promise<number> =>
  (opciones.conRevision ? withAdmissibilityReviewContext : withTenantContext)(tx, ctx, async (t) =>
    Number(rows(await t.query(`SELECT count(*)::int AS n FROM challenge`, []))[0]?.n ?? 0),
  );

/**
 * El 404 de este módulo, para quien compone esta lectura con otra y tiene que
 * terminar diciendo lo mismo, palabra por palabra (B3 §33).
 */
export const desafioNoEncontrado = (): never => noExiste();

/**
 * Buscar UN desafío: el propio, o el que otra organización envió a la revisión
 * de admisibilidad de ésta. `null` si no hay tal cosa para este contexto.
 *
 * Existe aparte de `obtenerDesafio` desde la 0089 (#343): la ficha de un
 * desafío tiene un tercer lector, la organización INVITADA, que se lee con
 * otro alcance y en otro módulo. El controlador prueba éste primero y, si no
 * hay fila, el otro; sólo si ninguno responde sale el 404. Un módulo no importa
 * el interior de otro (ADR-001), así que la composición no puede vivir aquí.
 */
export const buscarDesafio = async (tx: Tx, ctx: RequestContext, id: string): Promise<Row | null> =>
  withAdmissibilityReviewContext(tx, ctx, async (t) => {
    if (!ES_UUID.test(id)) return null;
    return rows(await t.query(`${CON_ORGANIZACION} WHERE c.id = $1`, [id]))[0] ?? null;
  });

/**
 * Leer UN desafío. Declara el alcance de revisión: quien revisa la
 * admisibilidad abre aquí el desafío que le enviaron. Un borrador ajeno, o un
 * desafío de una organización que ésta no revisa, sigue siendo el mismo 404.
 */
export const obtenerDesafio = async (tx: Tx, ctx: RequestContext, id: string): Promise<Row> => {
  const challenge = await buscarDesafio(tx, ctx, id);
  if (!challenge) noExiste();
  return challenge!;
};

export const editarBorrador = async (tx: Tx, ctx: RequestContext, id: string, input: ChallengeDraftInput): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    validarCamposDeTexto(input, ["title", "objective", "scope"]);
    if (!ES_UUID.test(id)) noExiste();
    const challenge = rows(await t.query(`SELECT * FROM challenge WHERE id = $1`, [id]))[0];
    if (!challenge) noExiste();
    if (challenge!.status !== "draft") {
      // Sin «en VS-01»: es el nombre interno de una entrega, y un mensaje de
      // error no lleva identificadores internos (#316).
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Este desafío ya no está en borrador y no puede editarse.",
        motivoDeConflicto(MotivoDeConflicto.NO_ES_BORRADOR),
      );
    }

    /*
     * B-06, bloqueo optimista. Llega de `origin/main` y se conserva entero: si
     * el cliente manda `expectedVersion`, tiene que coincidir con la fila que
     * acabamos de leer; si no, alguien la cambió entre la lectura y esta
     * escritura, y se rechaza en vez de pisarla en silencio.
     *
     * La columna `version` la crea `0048_bloqueo_optimista_y_ultimo_contexto.sql`,
     * que es la `0012` de main renumerada al final: aquí las 41 anteriores ya
     * están selladas y aplicadas, y su número chocaba con `0012_proyectos.sql`.
     */
    if (input.expectedVersion !== undefined && input.expectedVersion !== challenge!.version) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "El desafío fue modificado por otro usuario. Recarga y reinicia el cambio.",
        motivoDeConflicto(MotivoDeConflicto.VERSION_DESFASADA),
      );
    }

    /*
     * Solo lo que el cliente mandó. Con COALESCE, el `objective: null` que la
     * pantalla envía al vaciar el campo significaba «no lo toques», y el valor
     * viejo volvía bajo un «Borrador guardado».
     *
     * `origin/main` mantenía el COALESCE. De su versión se toma el bloqueo
     * optimista y el `version = version + 1`; se descarta el COALESCE. Son dos
     * cosas independientes y sólo una de las dos estaba mal.
     */
    const asignaciones: string[] = [];
    const params: unknown[] = [id];
    const poner = (columna: string, valor: unknown) => {
      params.push(valor);
      asignaciones.push(`${columna} = $${params.length}`);
    };
    if (mandado(input, "title")) poner("title", input.title ?? "");
    if (mandado(input, "objective")) poner("objective", input.objective ?? null);
    if (mandado(input, "scope")) poner("scope", input.scope ?? null);

    /*
     * La versión va TAMBIÉN en el WHERE del UPDATE (#316). Compararla sólo al
     * leer deja una ventana: dos guardados con la misma `expectedVersion` leen
     * la misma fila, los dos pasan la comparación de arriba y el segundo pisa al
     * primero con un 200. Con la condición aquí, el que llega segundo espera el
     * candado de la fila, PostgreSQL vuelve a evaluar el WHERE contra la fila ya
     * confirmada y no actualiza ninguna: es el mismo conflicto, dicho igual.
     * Sin `expectedVersion` no hay condición: el último que escribe gana, que
     * es lo que el contrato promete hoy («opcional en VS-01»).
     */
    const conPrecondicion = input.expectedVersion !== undefined;
    if (conPrecondicion) params.push(input.expectedVersion);
    const soloSiNoCambio = conPrecondicion ? ` AND version = $${params.length}` : "";
    const res = await t.query(
      `UPDATE challenge SET ${[...asignaciones, "version = version + 1", "updated_at = now()"].join(", ")} WHERE id = $1${soloSiNoCambio} RETURNING *`,
      params,
    );
    const updated = rows(res)[0];
    if (!updated && conPrecondicion) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "El desafío fue modificado por otro usuario. Recarga y reinicia el cambio.",
        motivoDeConflicto(MotivoDeConflicto.VERSION_DESFASADA),
      );
    }
    if (!updated) throw new DomainError(ErrorCodes.CONFLICT, "El borrador no pudo guardarse.");
    // El merge del 07-09-2026 traía aquí un INSERT crudo a audit_event: una
    // CUARTA puerta a la bitácora, que se saltaba `validarDetalle` y con ella la
    // lista de claves y la forma del valor (bitacora/detalle.ts). Se sustituye por
    // `anotar`, que es la puerta del módulo y la única que comprueba. El detalle
    // va vacío a propósito: el `subjectId` que el INSERT crudo repetía dentro del
    // JSON ya vive en la columna `subject_id`, y ninguna de las otras ocho
    // llamadas a `anotar` de este archivo lo duplica.
    await anotar(t, ctx, "ChallengeUpdated", id, {});
    return conOrganizacion(t, updated);
  });

// ===========================================================================
// El ciclo de vida — migración 0036 (VT-M03-RF-004/005/006/007/009/010).
//
// Regla de reparto, y no es negociable: **el motor decide y este archivo
// traduce**. Ninguna de las funciones de abajo repite el grafo de estados en
// JavaScript. Si lo repitiera habría dos verdades —la del disparador y la de
// aquí— y el día que se separaran ganaría la equivocada, porque la de aquí es
// la que se lee al revisar el código y la del motor es la que se ejecuta.
//
// Lo que sí hace este archivo:
//   · comprobar que el desafío existe y es visible (404 indistinguible),
//   · poner el actor y la hora, que salen de la sesión y no del cliente,
//   · escribir el evento de auditoría, sólo con ids y códigos (#287), y
//   · traducir el error del motor a un envelope sin SQL dentro (B3 §32).
// ===========================================================================

/** Prioridades de RF-007. Es el mismo conjunto del CHECK `challenge_priority_check`. */
export const PRIORIDADES = ["alta", "media", "baja"] as const;
export type Prioridad = (typeof PRIORIDADES)[number];

/** Resultados posibles de una revisión de admisibilidad (RF-004 y RF-005). */
export const RESULTADOS_DE_REVISION = ["admisible", "antecedentes", "inadmisible"] as const;
export type ResultadoDeRevision = (typeof RESULTADOS_DE_REVISION)[number];

export interface RevisionInput {
  outcome?: string;
  /** Qué antecedentes faltan, o por qué es inadmisible. Obligatorio salvo en 'admisible'. */
  note?: string | null;
}

/*
 * La longitud mínima de un motivo es `MIN_MOTIVO_DESAFIO`, de `@vt/contracts`:
 * la misma que exigen los CHECK de 0036 y la que anuncia ChallengeLifecycle.
 * Hasta el 02-10-2026 era un `10` declarado aquí, y la pantalla llevaba su copia.
 */

/**
 * Traducción del error del motor al envelope de dominio.
 *
 * Los `RAISE EXCEPTION` de 0036 llegan como P0001 con un texto escrito para que
 * lo lea una persona: ese sí se reenvía tal cual. Los CHECK, en cambio, llegan
 * como «new row for relation "challenge" violates check constraint …», que es a
 * la vez ilegible y una fuga del esquema, así que se traducen por nombre.
 *
 * Lo que NO se hace es un `catch` que devuelva un mensaje genérico: un conflicto
 * que no dice qué falta obliga a adivinar, y adivinar contra un motor que sabe
 * la respuesta es justo el defecto que 0036 vino a cerrar.
 */
const POR_RESTRICCION: Record<string, string> = {
  challenge_cierre_coherente:
    `Cerrar un desafío exige un motivo de al menos ${MIN_MOTIVO_DESAFIO} caracteres: es lo que ` +
    `queda en el historial explicando por qué se cerró.`,
  // Segunda barrera (#350): `registrarRevision` lo rechaza antes con un 403 y
  // este mismo texto. Si el CHECK llega a dispararse, que diga lo mismo.
  challenge_revision_no_es_autorrevision: MENSAJE_DE_AUTORREVISION,
  challenge_admisible_lleva_revision:
    "Un desafío admisible conserva constancia de quién lo revisó y cuándo; esa constancia no " +
    "se puede borrar.",
  challenge_antecedentes_coherentes:
    `La solicitud de antecedentes tiene que decir qué falta, con al menos ${MIN_MOTIVO_DESAFIO} ` +
    `caracteres.`,
  challenge_visibilidad_sigue_al_estado:
    "La visibilidad de un desafío la fija su estado: privada mientras no se envía a matching, " +
    "y del ecosistema en cuanto se envía.",
  challenge_matching_sellado:
    "La marca de «enviado a matching» sólo existe en un desafío que se envió a matching.",
  challenge_priority_check: `La prioridad sólo puede ser ${PRIORIDADES.join(", ")}.`,
  challenge_taxonomy_pkey: "Ese desafío ya está clasificado con esa categoría.",
  challenge_taxonomy_es_de_su_desafio: "Ese desafío no es de tu organización.",
};

const traducirDelMotor = (error: unknown): never => {
  const e = error as { code?: string; constraint?: string; message?: string };

  // P0001: los RAISE EXCEPTION de 0036. El texto ya está escrito para leerse.
  if (e?.code === "P0001" && e.message) {
    throw new DomainError(ErrorCodes.CONFLICT, e.message);
  }
  // 23514 CHECK, 23505 unicidad, 23503 foránea: el texto crudo NO sale de aquí.
  const traducido = e?.constraint ? POR_RESTRICCION[e.constraint] : undefined;
  if (traducido) {
    throw new DomainError(
      e?.code === "23514" ? ErrorCodes.VALIDATION_FAILED : ErrorCodes.CONFLICT,
      traducido,
    );
  }
  throw error;
};

/** Ejecuta y traduce. Todo cambio de ciclo pasa por aquí. */
const conTraduccion = async <T>(fn: () => Promise<T>): Promise<T> => {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof DomainError) throw error;
    return traducirDelMotor(error);
  }
};

/** La fila, o el 404 indistinguible de siempre. */
const exigirDesafio = async (t: Tx, id: string): Promise<Row> => {
  if (!ES_UUID.test(id)) noExiste();
  const fila = rows(await t.query(`SELECT * FROM challenge WHERE id = $1`, [id]))[0];
  if (!fila) noExiste();
  return fila!;
};

/**
 * Exportada a propósito, y sólo por esto: es una de las TRES puertas a la
 * bitácora, y una puerta que no se puede llamar desde una prueba es una puerta
 * cuyo control nadie comprueba. El 07-09-2026 se midió que saboteando la
 * comprobación aquí la suite entera seguía en verde.
 */
export const anotar = (
  t: Tx,
  ctx: RequestContext,
  eventType: string,
  subjectId: string,
  detail: Record<string, unknown>,
  /**
   * En qué bitácora cae el evento. Es la del contexto salvo en UN caso: la
   * decisión de admisibilidad que toma otra organización, que se escribe en el
   * historial de la DUEÑA del desafío —es su desafío y es donde ella lo lee—
   * con `reviewerOrganizationId` diciendo quién decidió. La base sólo acepta
   * ese INSERT para el evento de una decisión recién tomada (0081).
   */
  organizacionDelHistorial: string = ctx.organizationId,
) => {
  // La tercera puerta a la bitácora. Hasta el 07-09-2026 era un INSERT crudo sin
  // comprobar nada, y por aquí entró todo el ciclo de vida del desafío.
  validarDetalle(detail, eventType);
  return t.query(
    `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type,
                              subject_id, performed_by_ai, detail, correlation_id)
     VALUES ($1, $2, $3, 'challenge', $4, false, $5::jsonb, $6)`,
    [
      organizacionDelHistorial,
      ctx.identityId,
      eventType,
      subjectId,
      JSON.stringify(detail),
      ctx.correlationId,
    ],
  );
};

/**
 * El ESTADO ANTERIOR — VT-BPM-002 (P0), el quinto de los cinco.
 *
 * El requisito pide que una transición crítica registre «actor, fecha, estado
 * anterior, estado nuevo y motivo». Cuatro estaban: el actor es
 * `audit_event.actor_identity`, la fecha es `occurred_at`, el estado nuevo va
 * en el propio tipo de evento —ChallengeAdmitted, ChallengeClosed— y el motivo
 * vive en la columna del dominio desde la migración 0040.
 *
 * El anterior NO estaba. Se DEDUCÍA del evento previo, que no es lo mismo:
 * deducir exige que la cadena esté completa y que quien lee la reconstruya
 * entera y en orden. Y hay un caso en el que la deducción falla del todo:
 * «pedir antecedentes» y «rechazar» salen los dos de `submitted`, pero
 * `submitted` se alcanza desde `draft` tanto la primera vez como después de
 * haber devuelto el desafío, así que un historial con idas y venidas no dice
 * desde dónde se cerró sin recorrerlo entero.
 *
 * Dos códigos de estado, sin espacios: el CHECK de la 0040 los admite y el
 * contrato de privacidad no se toca.
 */
const transicion = (antes: Row, despues: Row) => ({
  from: String(antes.status),
  to: String(despues.status),
});

const CONSULTA_CLASIFICACION = `SELECT ct.taxonomy_id, ct.added_at, tx.code, tx.label
     FROM challenge_taxonomy ct
     JOIN capability_taxonomy tx ON tx.id = ct.taxonomy_id
    WHERE ct.challenge_id = $1
    ORDER BY tx.label`;

/** draft → submitted. El motor exige objetivo y alcance escritos (RF-003). */
export const enviarARevision = async (tx: Tx, ctx: RequestContext, id: string): Promise<Row> =>
  withTenantContext(tx, ctx, (t) =>
    conTraduccion(async () => {
      const antes = await exigirDesafio(t, id);
      const res = await t.query(
        `UPDATE challenge SET status = 'submitted', updated_at = now() WHERE id = $1 RETURNING *`,
        [id],
      );
      const fila = rows(res)[0]!;
      // El título es texto de una persona y NO va a la bitácora: el contrato de
      // `detail` son ids, códigos y contadores (data/privacidad.md §2), y el
      // `subjectId` ya dice de qué desafío se habla. La migración 0040 lo impone.
      await anotar(t, ctx, "ChallengeSubmitted", id, transicion(antes, fila));
      return conOrganizacion(t, fila);
    }),
  );

/**
 * RF-004 y RF-005 por una sola puerta, porque son una sola cosa: el RESULTADO
 * de la revisión de admisibilidad. Separarlas en dos rutas sugeriría que se
 * pueden «pedir antecedentes» sin haber revisado, y no es así.
 *
 * `reviewed_by` sale de la sesión y nunca del cuerpo: si viniera del cliente,
 * el CHECK de autorrevisión se esquivaría mandando el id de otra persona.
 *
 * Y quien presentó no lo decide (#350, concilio del 13-10-2026): ni quien creó
 * el desafío ni quien registró su necesidad de origen (E2). Se
 * comprueba aquí, antes de escribir y para los TRES resultados. El CHECK de la
 * 0036 sólo mira `reviewed_by`, y «inadmisible» escribe `closed_by`: sin esta
 * comprobación la autora cerraba su propio desafío desde el contexto de la
 * Secretaría Técnica. Va DESPUÉS de `exigirDesafio`: a quien no puede ver el
 * desafío se le responde el 404 de siempre, no un 403 que confirme que existe.
 */
export const registrarRevision = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: RevisionInput,
): Promise<Row> =>
  // El alcance de revisión: quien decide puede ser de otra organización (0081).
  withAdmissibilityReviewContext(tx, ctx, (t) =>
    conTraduccion(async () => {
      const outcome = input.outcome as ResultadoDeRevision | undefined;
      if (!outcome || !(RESULTADOS_DE_REVISION as readonly string[]).includes(outcome)) {
        throw new DomainError(
          ErrorCodes.VALIDATION_FAILED,
          `El resultado de la revisión debe ser uno de: ${RESULTADOS_DE_REVISION.join(", ")}.`,
        );
      }
      const nota = (input.note ?? "").trim();
      if (outcome !== "admisible" && nota.length < MIN_MOTIVO_DESAFIO) {
        // El motor también lo impide; aquí se dice CUÁL de las dos cosas falta,
        // que desde el CHECK no se distingue.
        throw new DomainError(
          ErrorCodes.VALIDATION_FAILED,
          outcome === "antecedentes"
            ? "Di qué antecedentes faltan: quien recibe el desafío de vuelta necesita saberlo."
            : "Declarar inadmisible un desafío exige el motivo, que queda en su historial.",
        );
      }

      const antes = await exigirDesafio(t, id);

      // La necesidad de origen se lee en este mismo alcance (0081/0082). Si
      // tiene y no se deja leer, se niega: `presentoLoQueSeRevisa` falla cerrado.
      if (presentoLoQueSeRevisa(await conNecesidadDeOrigen(t, antes), ctx)) {
        throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, MENSAJE_DE_AUTORREVISION);
      }

      /*
       * Cuando decide OTRA organización, dos cosas cambian y ninguna es una
       * regla nueva: el evento va al historial de la dueña con quién decidió, y
       * el caso «ya no está en revisión» se dice aquí. La base sólo deja
       * escribir a quien revisa sobre un desafío `submitted`; fuera de eso el
       * UPDATE afecta a cero filas sin error, y cero filas no es un mensaje.
       */
      const ajeno = esAjeno(antes, ctx);
      if (ajeno && antes.status !== "submitted") {
        throw new DomainError(
          ErrorCodes.CONFLICT,
          "Este desafío no está esperando revisión de admisibilidad: ya se decidió. " +
            "Si hace falta volver a revisarlo, su organización tiene que enviarlo de nuevo.",
        );
      }
      const historial = String(antes.organization_id);
      const firma = (despues: Row) => ({
        ...transicion(antes, despues),
        ...(ajeno ? { reviewerOrganizationId: ctx.organizationId } : {}),
      });
      /** La fila decidida, o el conflicto de una carrera: otra decisión llegó antes. */
      const decidida = (res: unknown): Row => {
        const fila = rows(res)[0];
        if (!fila) {
          throw new DomainError(
            ErrorCodes.CONFLICT,
            "La decisión no se registró: el desafío cambió mientras lo revisabas. Vuelve a abrirlo.",
          );
        }
        return fila;
      };

      if (outcome === "admisible") {
        const res = await t.query(
          `UPDATE challenge
              SET status = 'admissible', reviewed_by = $2, reviewed_at = now(), updated_at = now()
            WHERE id = $1 RETURNING *`,
          [id, ctx.identityId],
        );
        const fila = decidida(res);
        await anotar(t, ctx, "ChallengeAdmitted", id, firma(fila), historial);
        return conOrganizacion(t, fila);
      }

      if (outcome === "antecedentes") {
        const res = await t.query(
          `UPDATE challenge
              SET status = 'draft', info_request = $2, info_requested_at = now(),
                  reviewed_by = $3, reviewed_at = now(), updated_at = now()
            WHERE id = $1 RETURNING *`,
          [id, nota, ctx.identityId],
        );
        const fila = decidida(res);
        // La nota ya quedó arriba, en `info_request`, que es su sitio. Repetirla
        // aquí la metía en la bitácora, donde el contrato prohíbe texto libre.
        await anotar(t, ctx, "ChallengeInfoRequested", id, firma(fila), historial);
        return conOrganizacion(t, fila);
      }

      // Inadmisible: se cierra, y el motivo del cierre ES el de la revisión.
      const res = await t.query(
        `UPDATE challenge
            SET status = 'closed', closed_at = now(), closed_by = $2, closure_reason = $3,
                updated_at = now()
          WHERE id = $1 RETURNING *`,
        [id, ctx.identityId, nota],
      );
      const fila = decidida(res);
      // Igual que arriba: el motivo vive en `closure_reason`, no en la bitácora.
      await anotar(t, ctx, "ChallengeRejected", id, firma(fila), historial);
      return conOrganizacion(t, fila);
    }),
  );

/**
 * RF-009. Enviar a matching NO es cambiar una etiqueta: sube la visibilidad a
 * `ecosystem`, y el CHECK `challenge_visibilidad_sigue_al_estado` no deja hacer
 * una cosa sin la otra. Es el «acto explícito» que VT-SEC-VIS-001 pedía y que
 * la cabecera de este mismo archivo dejaba anotado como pendiente.
 */
export const enviarAMatching = async (tx: Tx, ctx: RequestContext, id: string): Promise<Row> =>
  withTenantContext(tx, ctx, (t) =>
    conTraduccion(async () => {
      const antes = await exigirDesafio(t, id);
      const res = await t.query(
        `UPDATE challenge
            SET status = 'published', visibility = 'ecosystem', sent_to_matching_at = now(),
                updated_at = now()
          WHERE id = $1 RETURNING *`,
        [id],
      );
      const fila = rows(res)[0]!;
      await anotar(t, ctx, "ChallengeSentToMatching", id, transicion(antes, fila));
      return conOrganizacion(t, fila);
    }),
  );

/**
 * RF-010. Sin motivo no hay cierre. El motivo queda en `closure_reason`, que es
 * de donde lo lee la pantalla del historial; el evento sólo dice de dónde a dónde.
 */
export const cerrarDesafio = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  motivo: string | null | undefined,
): Promise<Row> =>
  withTenantContext(tx, ctx, (t) =>
    conTraduccion(async () => {
      const razon = (motivo ?? "").trim();
      if (razon.length < MIN_MOTIVO_DESAFIO) {
        throw new DomainError(
          ErrorCodes.VALIDATION_FAILED,
          `Cerrar un desafío exige decir por qué, con al menos ${MIN_MOTIVO_DESAFIO} caracteres. ` +
            `Es lo que queda en el historial.`,
        );
      }
      const antes = await exigirDesafio(t, id);
      const res = await t.query(
        `UPDATE challenge
            SET status = 'closed', closed_at = now(), closed_by = $2, closure_reason = $3,
                updated_at = now()
          WHERE id = $1 RETURNING *`,
        [id, ctx.identityId, razon],
      );
      const fila = rows(res)[0]!;
      await anotar(t, ctx, "ChallengeClosed", id, transicion(antes, fila));
      return conOrganizacion(t, fila);
    }),
  );

/**
 * RF-007. Priorizar y NADA MÁS: esta sentencia no toca `status`, y el disparador
 * de 0036 rechaza cualquiera que toque las dos cosas. Por eso son dos rutas y no
 * un PATCH genérico con los dos campos: un PATCH que aceptara ambos sería la
 * forma natural de confundirlos, y el motor lo rechazaría en ejecución.
 */
export const fijarPrioridad = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  prioridad: string | null | undefined,
): Promise<Row> =>
  withTenantContext(tx, ctx, (t) =>
    conTraduccion(async () => {
      const valor =
        prioridad === undefined || prioridad === null || prioridad === "" ? null : prioridad;
      if (valor !== null && !(PRIORIDADES as readonly string[]).includes(valor)) {
        throw new DomainError(
          ErrorCodes.VALIDATION_FAILED,
          `La prioridad sólo puede ser ${PRIORIDADES.join(", ")}, o quedar sin definir.`,
        );
      }
      const antes = await exigirDesafio(t, id);
      const res = await t.query(
        `UPDATE challenge SET priority = $2, updated_at = now() WHERE id = $1 RETURNING *`,
        [id, valor],
      );
      const fila = rows(res)[0]!;
      await anotar(t, ctx, "ChallengePrioritized", id, {
        priority: valor,
        previous: antes.priority ?? null,
        // El estado se guarda en el propio evento para dejar por escrito que la
        // prioridad no lo movió. Quien lea el historial no tiene que deducirlo.
        status: fila.status,
      });
      return conOrganizacion(t, fila);
    }),
  );

// -------------------------------------------------------------------- RF-006
export const listarClasificacion = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    await exigirDesafio(t, id);
    return rows(await t.query(CONSULTA_CLASIFICACION, [id]));
  });

export const clasificar = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  taxonomyId: string | undefined,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, (t) =>
    conTraduccion(async () => {
      if (!taxonomyId || !ES_UUID.test(taxonomyId)) {
        throw new DomainError(
          ErrorCodes.VALIDATION_FAILED,
          "Falta la categoría con la que clasificar el desafío.",
        );
      }
      await exigirDesafio(t, id);
      // El nodo se lee ANTES de insertar para poder escribir su nombre en el
      // historial. Es la lección de M13: un evento que sólo guarda el uuid
      // obliga a quien lee el historial a ir a averiguar qué era.
      const nodo = rows(
        await t.query(`SELECT code, label FROM capability_taxonomy WHERE id = $1`, [taxonomyId]),
      )[0];
      if (!nodo) {
        throw new DomainError(ErrorCodes.NOT_FOUND, "Esa categoría no existe en la taxonomía.");
      }
      await t.query(
        `INSERT INTO challenge_taxonomy (challenge_id, taxonomy_id, organization_id, added_by)
         VALUES ($1, $2, $3, $4)`,
        [id, taxonomyId, ctx.organizationId, ctx.identityId],
      );
      // El código sí es un código; la etiqueta es prosa del catálogo y sobra aquí.
      await anotar(t, ctx, "ChallengeClassified", id, { code: nodo.code });
      return rows(await t.query(CONSULTA_CLASIFICACION, [id]));
    }),
  );

export const desclasificar = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  taxonomyId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, (t) =>
    conTraduccion(async () => {
      // Un id malformado y uno que no está puestos responden lo MISMO, por lo
      // mismo que el 404 de `obtenerDesafio`: distinguirlos cuenta algo.
      if (!ES_UUID.test(taxonomyId)) {
        throw new DomainError(ErrorCodes.NOT_FOUND, "Ese desafío no está clasificado así.");
      }
      await exigirDesafio(t, id);
      const nodo = rows(
        await t.query(
          `SELECT tx.code, tx.label
             FROM challenge_taxonomy ct
             JOIN capability_taxonomy tx ON tx.id = ct.taxonomy_id
            WHERE ct.challenge_id = $1 AND ct.taxonomy_id = $2`,
          [id, taxonomyId],
        ),
      )[0];
      if (!nodo) {
        throw new DomainError(ErrorCodes.NOT_FOUND, "Ese desafío no está clasificado así.");
      }
      await t.query(`DELETE FROM challenge_taxonomy WHERE challenge_id = $1 AND taxonomy_id = $2`, [
        id,
        taxonomyId,
      ]);
      await anotar(t, ctx, "ChallengeUnclassified", id, { code: nodo.code });
      return rows(await t.query(CONSULTA_CLASIFICACION, [id]));
    }),
  );

/**
 * Lo que falta hacer con un desafío — VT-CORE-RF-001 y VT-UX-NEXT-001.
 *
 * Vive aquí y no en la bandeja porque «qué falta» es una pregunta de dominio: la
 * respuesta sale del ciclo de vida que este módulo impone, y cambia el día que
 * el ciclo cambie. Un servicio central que lo dedujera sería una copia de estas
 * reglas, y se quedaría vieja sin avisar.
 *
 * Dos situaciones, y ninguna tiene fecha límite en el modelo: el ciclo del
 * desafío no la tiene. Se dice así —`plazo: null`— en vez de inventarse una a
 * partir de `updated_at`, que sería un plazo que nadie acordó.
 */
export const pendientes = async (tx: Tx, ctx: RequestContext) =>
  // Con el alcance de revisión (0081): en la bandeja de quien revisa aparecen
  // los desafíos que otra organización le envió, con el nombre de quien los
  // presenta. Un borrador ajeno devuelto con antecedentes NO aparece: volvió a
  // ser sólo de su organización.
  withAdmissibilityReviewContext(tx, ctx, async (t) => {
    const filas = rows(
      await t.query(
        `SELECT c.id, c.title, c.status, c.info_request, c.organization_id,
                o.legal_name AS organization_name
           FROM challenge c
           JOIN organization o ON o.id = c.organization_id
          WHERE c.status = 'submitted'
             OR (c.status = 'draft' AND c.info_request IS NOT NULL)
          ORDER BY c.updated_at ASC`,
      ),
    );
    return filas.map((f) => {
      const ajeno = esAjeno(f, ctx);
      return {
        tipo: "challenge",
        id: String(f.id),
        titulo: String(f.title),
        estado: String(f.status),
        siguienteAccion: ajeno
          ? `Revisar la admisibilidad de este desafío, que presentó ${String(f.organization_name)}: ` +
            "declararlo admisible, pedir antecedentes o declararlo inadmisible."
          : f.status === "submitted"
            ? "Revisar la admisibilidad. La revisa otra persona: quien registró el desafío no puede admitirlo."
            : "Responder los antecedentes que se pidieron y volver a enviarlo a revisión.",
        plazo: null,
        // Quién lo presenta, sólo cuando no es de esta organización.
        organizacion: ajeno ? String(f.organization_name) : null,
      };
    });
  });
