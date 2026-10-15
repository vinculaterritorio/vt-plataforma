/**
 * Servicio de dominio Repositorio de conocimiento — M11 (RF-001 a RF-008).
 * DDL: db/migrations/0020_repositorio_de_conocimiento.sql.
 *
 * --------------------------------------------------- PUBLICAR ES UN ACTO (RF-003)
 *
 * El P0 —VT-M11-RF-003, y VT-BPM-KNOW-001 dicho desde el proceso— dice «no
 * publicar automáticamente al cerrar proyecto». Lo que protege es
 * concreto: el informe de un proyecto suele llevar dentro datos de la empresa
 * que lo encargó, y que el proyecto terminara no es la autorización de nadie.
 *
 * Aquí no hay ninguna función que publique como efecto de otra cosa, y eso no es
 * una promesa: `publicarActivo` es el único camino a `publicado`, exige una
 * razón escrita, y la base rechaza la fila si falta —ver el CHECK
 * `knowledge_asset_publicar_es_un_acto`—. Un servicio futuro que quisiera
 * publicar al cerrar tendría que inventar una razón y firmarla con una persona.
 *
 * ------------------------------------------- LA PROCEDENCIA NO SE EDITA (RF-008)
 *
 * `actualizarActivo` no acepta `sourceType` ni `sourceId` **y además** el rol de
 * la aplicación no tiene permiso de UPDATE sobre esas columnas. Las dos cosas: si
 * un día alguien las añade a la sentencia, PostgreSQL responde «permission
 * denied» en vez de obedecer. Un control que vive sólo en el servicio es un
 * control que se puede olvidar al escribir el siguiente servicio.
 *
 * ----------------------------------------------------------------- LO QUE NO ESTÁ
 *
 * RF-006, «búsqueda semántica autorizada», NO está implementado. `buscarActivos`
 * hace búsqueda temática y léxica (RF-005). Llamar semántica a una búsqueda por
 * palabras sería declarar cumplido lo que no lo está.
 */
import type { RequestContext } from "@vt/contracts";
import {
  DomainError,
  ErrorCodes,
  MAX_APRENDIZAJE,
  MAX_CONTEXTO_APRENDIZAJE,
  MIN_APRENDIZAJE,
  MIN_RAZON_ACTIVO,
  MIN_TITULO_ACTIVO,
} from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { traducirRestricciones } from "../../common/errores-pg";
import { validarCampoDeTexto } from "../../common/sanitize";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

export const TIPOS_DE_ACTIVO = [
  "informe",
  "metodologia",
  "dato",
  "leccion",
  "publicacion",
  "otro",
] as const;

/** Los mismos dos de M02. No hay «público sin sesión»: no existe esa superficie. */
export const VISIBILIDADES = ["institucional", "ecosistema"] as const;

/** De dónde puede venir un activo. `externo` cubre lo que no nació aquí. */
export const PROCEDENCIAS = ["project", "challenge", "need", "meeting", "externo"] as const;

/*
 * El mínimo de la razón de publicación y del motivo de retiro
 * (`MIN_RAZON_ACTIVO`) y el del aprendizaje (`MIN_APRENDIZAJE`) viven en
 * `@vt/contracts` (#280). Veinte, y no cinco: con cinco cabe «ok», y una razón
 * que no dice nada deja el requisito cumplido sobre el papel y roto en la
 * práctica. Es la misma lección que la nota de término de M06, donde con cinco
 * cabía «corto». Un aprendizaje de menos de diez caracteres no es un aprendizaje.
 */

export interface ActivoInput {
  kind?: string;
  title?: string;
  summary?: string;
  visibility?: string;
  topics?: string[];
  sourceType?: string;
  sourceId?: string;
  sourceNote?: string;
}

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

/**
 * #323 — lo que el 404 de un LISTADO le dice a la persona que haga. «Los
 * errores dicen qué pasó y qué hacer»: a ese listado se llega por un enlace o
 * desde el de activos, y esas son las dos salidas. Es el mismo texto para el
 * activo ajeno y para el inexistente; no nombra nada interno.
 */
const QUE_HACER_CON_UN_LISTADO = " Revisa el enlace o vuelve al listado.";

const noEncontrado = (queHacer = ""): never => {
  throw new DomainError(
    ErrorCodes.NOT_FOUND,
    `Ese activo de conocimiento no existe o no está disponible.${queHacer}`,
  );
};

const temas = (v: unknown): string[] => {
  if (!Array.isArray(v)) return [];
  return v
    .map((t) => String(t).trim().toLowerCase())
    .filter((t) => t.length > 0)
    .slice(0, 20);
};

/**
 * Lee el activo **y comprueba de quién es**. Que RLS deje verlo no significa que
 * se pueda gobernar: un activo publicado en el ecosistema lo lee cualquiera y lo
 * retira sólo su organización. Sin esta comprobación el UPDATE afectaría cero
 * filas y el API respondería 200 sobre algo que no cambió.
 */
const leerPropio = async (t: Tx, ctx: RequestContext, id: string): Promise<Row> => {
  const fila = rows(await t.query(`SELECT * FROM knowledge_asset WHERE id = $1`, [id]))[0];
  if (!fila || String(fila.organization_id) !== ctx.organizationId) noEncontrado();
  return fila!;
};

/** RF-001 + RF-002. Nace en borrador: crear y publicar son actos distintos. */
export const crearActivo = async (
  tx: Tx,
  ctx: RequestContext,
  input: ActivoInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (title.length < MIN_TITULO_ACTIVO) {
      validacion(`El activo necesita un título de al menos ${MIN_TITULO_ACTIVO} caracteres.`);
    }

    const kind = input.kind ?? "otro";
    if (!(TIPOS_DE_ACTIVO as readonly string[]).includes(kind)) {
      validacion(`Tipo inválido. Válidos: ${TIPOS_DE_ACTIVO.join(", ")}.`);
    }

    const visibility = input.visibility ?? "institucional";
    if (!(VISIBILIDADES as readonly string[]).includes(visibility)) {
      validacion(`Visibilidad inválida. Válidas: ${VISIBILIDADES.join(", ")}.`);
    }

    // La procedencia es opcional, pero si viene tiene que venir entera: un tipo
    // sin identificador no permite volver al origen, que es todo lo que RF-008
    // pide conservar.
    const sourceType = input.sourceType ?? null;
    const sourceId = input.sourceId ?? null;
    if ((sourceType === null) !== (sourceId === null)) {
      validacion("La procedencia necesita el tipo y el identificador, o ninguno de los dos.");
    }
    if (sourceType !== null && !(PROCEDENCIAS as readonly string[]).includes(sourceType)) {
      validacion(`Procedencia inválida. Válidas: ${PROCEDENCIAS.join(", ")}.`);
    }

    // #335 SB-4 (0105): una procedencia «need» tiene que ser una necesidad de
    // ESTA organización; la base lo comprueba al escribir. Se traduce a 400 con
    // el mismo mensaje para la ajena y para la que no existe: decir cuál de las
    // dos es sería un oráculo de existencia de necesidades de otros.
    const fila = rows(
      await traducirRestricciones(() => t.query(
        `INSERT INTO knowledge_asset
           (organization_id, created_by, kind, title, summary, visibility, topics,
            source_type, source_id, source_note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [
          ctx.organizationId, // de ctx, nunca del input (ADR-026)
          ctx.identityId,
          kind,
          title,
          input.summary ?? null,
          visibility,
          temas(input.topics),
          sourceType,
          sourceId,
          input.sourceNote ?? null,
        ],
      ), {
        knowledge_asset_procedencia_need_valida: {
          mensaje:
            "La necesidad de procedencia no existe o no es de tu organización. Indica una necesidad " +
            "de tu organización o registra el activo sin esa procedencia.",
          codigo: ErrorCodes.VALIDATION_FAILED,
        },
      }),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "KnowledgeAssetCreated",
      subjectType: "knowledge_asset",
      subjectId: String(fila?.id ?? ""),
    });
    return fila!;
  });

/**
 * RF-003. **El único camino a `publicado`.** Exige una razón escrita porque es
 * lo que distingue una decisión de un efecto: un proceso automático puede
 * cambiar un estado, pero no puede explicar por qué.
 */
export const publicarActivo = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: { rationale?: string; visibility?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = await leerPropio(t, ctx, id);

    const razon = String(input.rationale ?? "").trim();
    if (razon.length < MIN_RAZON_ACTIVO) {
      validacion(
        `Publicar necesita una razón de al menos ${MIN_RAZON_ACTIVO} caracteres: quién autorizó ` +
          `y qué se revisó antes de que esto salga de la organización.`,
      );
    }

    if (actual.status === "publicado") {
      throw new DomainError(ErrorCodes.CONFLICT, "Ese activo ya está publicado.");
    }
    if (actual.status === "retirado") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Ese activo fue retirado. Publicarlo de nuevo se registra como un activo nuevo, " +
          "para que no se pierda que estuvo retirado y por qué.",
      );
    }

    const visibility = input.visibility ?? String(actual.visibility);
    if (!(VISIBILIDADES as readonly string[]).includes(visibility)) {
      validacion(`Visibilidad inválida. Válidas: ${VISIBILIDADES.join(", ")}.`);
    }

    const fila = rows(
      await t.query(
        `UPDATE knowledge_asset
            SET status = 'publicado',
                visibility = $2,
                published_at = now(),
                published_by = $3,
                publication_rationale = $4,
                updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [id, visibility, ctx.identityId, razon],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "KnowledgeAssetPublished",
      subjectType: "knowledge_asset",
      subjectId: id,
    });
    return fila!;
  });

/** Lo publicado no vuelve a borrador: se retira, con hora y motivo. */
export const retirarActivo = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  motivo: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = await leerPropio(t, ctx, id);

    const limpio = String(motivo ?? "").trim();
    if (limpio.length < MIN_RAZON_ACTIVO) {
      validacion(
        `Retirar necesita un motivo de al menos ${MIN_RAZON_ACTIVO} caracteres: quien lo estuviera ` +
          `usando merece saber por qué dejó de estar.`,
      );
    }
    if (actual.status !== "publicado") {
      throw new DomainError(ErrorCodes.CONFLICT, "Sólo se retira lo que está publicado.");
    }

    const fila = rows(
      await t.query(
        `UPDATE knowledge_asset
            SET status = 'retirado', retired_at = now(), retired_reason = $2, updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [id, limpio],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "KnowledgeAssetRetired",
      subjectType: "knowledge_asset",
      subjectId: id,
    });
    return fila!;
  });

/**
 * Corregir lo corregible. **No toca la procedencia**: no está en la sentencia y
 * tampoco en el GRANT. Cambiar de dónde salió algo no es una corrección, es otra
 * historia sobre el mismo archivo.
 */
export const actualizarActivo = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: ActivoInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = await leerPropio(t, ctx, id);

    const title = input.title === undefined ? String(actual.title) : String(input.title).trim();
    if (title.length < MIN_TITULO_ACTIVO) {
      validacion(`El activo necesita un título de al menos ${MIN_TITULO_ACTIVO} caracteres.`);
    }

    const visibility =
      input.visibility === undefined ? String(actual.visibility) : input.visibility;
    if (!(VISIBILIDADES as readonly string[]).includes(visibility)) {
      validacion(`Visibilidad inválida. Válidas: ${VISIBILIDADES.join(", ")}.`);
    }

    const fila = rows(
      await t.query(
        `UPDATE knowledge_asset
            SET title = $2, summary = $3, visibility = $4, topics = $5, updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [
          id,
          title,
          input.summary === undefined ? (actual.summary ?? null) : input.summary,
          visibility,
          input.topics === undefined ? (actual.topics as string[]) : temas(input.topics),
        ],
      ),
    )[0];
    return fila!;
  });

/**
 * RF-005. Por tema y por texto. El filtro no decide quién ve qué —eso ya lo
 * decidió RLS antes de que esta consulta se ejecute—, así que una búsqueda no
 * puede devolver de más aunque el término acierte.
 */
/*
 * `| undefined` explicito: con `exactOptionalPropertyTypes` no es lo mismo «la
 * propiedad no esta» que «esta y vale undefined», y del `@Query` llega lo segundo.
 */
type FiltrosDeActivo = {
  topic?: string | undefined;
  q?: string | undefined;
  status?: string | undefined;
};

/*
 * El MISMO WHERE para contar y para buscar, construido una sola vez. Si se
 * separan, el total cuenta otra cosa que la lista y la pantalla afirma filas
 * escondidas que no existen.
 */
const dondeDeActivo = (filtros: FiltrosDeActivo): { donde: string; valores: unknown[] } => {
  const condiciones: string[] = [];
  const valores: unknown[] = [];

  if (filtros.topic) {
    valores.push(String(filtros.topic).trim().toLowerCase());
    condiciones.push(`a.topics @> ARRAY[$${valores.length}]::text[]`);
  }
  if (filtros.q) {
    valores.push(String(filtros.q).trim());
    condiciones.push(
      `to_tsvector('spanish', a.title || ' ' || coalesce(a.summary, ''))
         @@ plainto_tsquery('spanish', $${valores.length})`,
    );
  }
  if (filtros.status) {
    valores.push(String(filtros.status));
    condiciones.push(`a.status = $${valores.length}`);
  }

  return {
    donde: condiciones.length ? `WHERE ${condiciones.join(" AND ")}` : "",
    valores,
  };
};

/** Cuantos casan EN TOTAL, con el filtro puesto. */
export const contarActivos = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: FiltrosDeActivo,
): Promise<number> =>
  withTenantContext(tx, ctx, async (t) => {
    const { donde, valores } = dondeDeActivo(filtros);
    const fila = rows(
      await t.query(
        `SELECT count(*)::int AS n
           FROM knowledge_asset a
           JOIN organization o ON o.id = a.organization_id
           ${donde}`,
        valores,
      ),
    )[0] as { n?: number } | undefined;
    return Number(fila?.n ?? 0);
  });

/*
 * Tenia `LIMIT 200` FIJO Y MUDO: cortaba y no lo decia. Y el frontend YA mandaba
 * `limit` via `conTope`, que este endpoint ignoraba: la pantalla creia estar
 * acotando y no lo estaba.
 */
export const buscarActivos = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: FiltrosDeActivo,
  opciones: { limite: number; desplazamiento: number } = { limite: 100, desplazamiento: 0 },
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const { donde, valores } = dondeDeActivo(filtros);
    return rows(
      await t.query(
        `SELECT a.*, o.legal_name
           FROM knowledge_asset a
           JOIN organization o ON o.id = a.organization_id
           ${donde}
          -- Desempate por id: ver capability.service. Sin el, paginar repite filas.
          ORDER BY a.updated_at DESC, a.id
          LIMIT $${valores.length + 1} OFFSET $${valores.length + 2}`,
        [...valores, opciones.limite, opciones.desplazamiento],
      ),
    );
  });

export const obtenerActivo = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    // A propósito NO usa `leerPropio`: aquí ver lo ajeno publicado es correcto.
    // Lo que RLS no deja ver sale como no-encontrado, que es lo mismo que
    // prohibido hacia afuera (B3 §33).
    const fila = rows(
      await t.query(
        `SELECT a.*, o.legal_name
           FROM knowledge_asset a
           JOIN organization o ON o.id = a.organization_id
          WHERE a.id = $1`,
        [id],
      ),
    )[0];
    if (!fila) noEncontrado();
    return fila!;
  });

/**
 * RF-007. Se añade uno; no se corrige el anterior (la base no da UPDATE).
 *
 * #314 G3 (I-31, concilio del 15-10-2026). Hasta hoy registrar no dejaba nada
 * en la bitácora, `context` entraba con cualquier tipo y sin tope, y
 * `statement` sin largo máximo ni comprobación de marcas. Las tres cosas en una
 * tabla que no se corrige: lo que entra se queda. Ahora:
 *
 *  - los dos campos son texto o se rechazan (`validarCampoDeTexto`), sin marcas
 *    HTML ni U+0000, y con tope (`MAX_APRENDIZAJE`, `MAX_CONTEXTO_APRENDIZAJE`);
 *  - el registro deja `KnowledgeLessonRecorded` con los identificadores y nada
 *    más: el texto vive en su columna (data/privacidad.md §2.2);
 *  - una organización ajena recibe el mismo 404 que un activo inexistente,
 *    aunque el activo esté publicado y lo pueda leer (`leerPropio`).
 *
 * Corregir o borrar una lección (Ley 21.719) es del dueño (acta §1).
 */
export const registrarAprendizaje = async (
  tx: Tx,
  ctx: RequestContext,
  activoId: string,
  input: { statement?: unknown; context?: unknown },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    await leerPropio(t, ctx, activoId);

    validarCampoDeTexto("statement", input.statement);
    validarCampoDeTexto("context", input.context);

    const texto = String(input.statement ?? "").trim();
    if (texto.length < MIN_APRENDIZAJE) {
      validacion(
        `Un aprendizaje necesita al menos ${MIN_APRENDIZAJE} caracteres: en menos no cabe ` +
          `nada que le sirva a quien lo lea el año que viene.`,
      );
    }
    if (texto.length > MAX_APRENDIZAJE) {
      validacion(
        `Un aprendizaje admite hasta ${MAX_APRENDIZAJE} caracteres y éste tiene ${texto.length}. ` +
          `Acórtalo, o regístralo como un activo de conocimiento aparte.`,
      );
    }
    const contexto = typeof input.context === "string" ? input.context.trim() || null : null;
    if (contexto && contexto.length > MAX_CONTEXTO_APRENDIZAJE) {
      validacion(
        `El contexto admite hasta ${MAX_CONTEXTO_APRENDIZAJE} caracteres y tiene ${contexto.length}. ` +
          `Déjalo en una o dos frases: el detalle va en el aprendizaje.`,
      );
    }

    const fila = rows(
      await t.query(
        `INSERT INTO knowledge_lesson (asset_id, statement, context, recorded_by)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [activoId, texto, contexto, ctx.identityId],
      ),
    )[0]!;

    await registrarEvento(t, ctx, {
      eventType: "KnowledgeLessonRecorded",
      subjectType: "knowledge_asset",
      subjectId: activoId,
      detail: { lessonId: String(fila.id) },
    });
    return fila;
  });

export const listarAprendizajes = async (
  tx: Tx,
  ctx: RequestContext,
  activoId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const filas = rows(
      await t.query(
        `SELECT * FROM knowledge_lesson WHERE asset_id = $1 ORDER BY recorded_at DESC`,
        [activoId],
      ),
    );
    /*
     * #323. Sin filas hay dos casos y antes se respondía igual a los dos, 200
     * con `[]`: el activo existe y no tiene nada, o no existe —o es de otra
     * organización, que para quien pregunta es lo mismo—. La existencia se
     * mira AQUÍ, bajo el inquilino: es la RLS quien decide qué «existe», y por
     * eso lo ajeno y lo inexistente salen con el mismo 404. Se mira sólo cuando
     * no hay filas: quien ve alguna fila ya tiene derecho a la lista, y
     * exigirle además ver el padre le quitaría una lectura que la política le da.
     */
    if (filas.length === 0) {
      const padre = rows(await t.query(`SELECT 1 FROM knowledge_asset WHERE id = $1`, [activoId]));
      if (padre.length === 0) noEncontrado(QUE_HACER_CON_UN_LISTADO);
    }
    return filas;
  });
