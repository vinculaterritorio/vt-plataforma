/**
 * Servicio de dominio Capability — M02 (VT-M02-RF-001 a RF-008).
 * DDL: db/migrations/0013_capacidades.sql.
 *
 * Este módulo es distinto a los demás en una cosa que cambia todas las reglas:
 * **la lectura cruza el tenant**. Buscar capacidades entre organizaciones es su
 * motivo de existir, así que RLS ya no acota a la propia y deja de ser la red de
 * seguridad de siempre. Dos consecuencias que no son negociables:
 *
 *  1. El texto de búsqueda viaja SIEMPRE como parámetro. En el resto del sistema
 *     una interpolación quedaría contenida por RLS dentro del tenant; aquí no la
 *     contiene nadie.
 *  2. La escritura sí sigue acotada, y se comprueba en el servicio ANTES de
 *     lanzarla. La política de lectura del ecosistema deja VER la fila ajena, y
 *     un UPDATE sobre ella afectaría cero filas: la aplicación reportaría éxito
 *     sobre nada. Medido el 05-09-2026: `UPDATE 0`, sin error.
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { isUuid } from "../../db/membership.repository";
import { registrarEvento } from "../audit/audit.service";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

export const TIPOS_DE_SUJETO = ["organizacion", "unidad", "persona"] as const;
export const ESTADOS_DE_VALIDACION = [
  "declarada",
  "en_revision",
  "validada",
  "rechazada",
] as const;

/**
 * RF-007 pide institucional, regional o autorizada. Sólo hay dos, y la ausencia
 * de «regional» está razonada en la cabecera de la migración 0013: necesita
 * saber qué organizaciones comparten región y lo único que hay es
 * `organization.ecosystem_id`, una columna sin tabla detrás y nula en todas las
 * filas. Un tercer valor que se comportara como otro sería una etiqueta que
 * promete un límite que no impone.
 */
export const VISIBILIDADES = ["institucional", "ecosistema"] as const;

export interface CapacidadInput {
  subjectType?: string;
  subjectPersonId?: string;
  subjectUnit?: string;
  title?: string;
  description?: string;
  taxonomyId?: string;
  availability?: string;
}

export interface CapacidadEdicionInput {
  title?: string;
  description?: string | null;
  subjectType?: string;
  subjectUnit?: string | null;
  taxonomyId?: string | null;
  availability?: string | null;
}

export interface FiltrosDeCapacidad {
  q?: string | undefined;
  taxonomyId?: string | undefined;
  validationStatus?: string | undefined;
  subjectType?: string | undefined;
  onlyMine?: boolean | undefined;
}

/** Lo que sale al cliente. `personId` NO está: ver `proyectar`. */
export interface CapacidadVisible {
  id: string;
  organizationId: string;
  organizationName: string | null;
  subjectType: string;
  subjectUnit: string | null;
  personName: string | null;
  personId?: string;
  title: string;
  description: string | null;
  taxonomyId: string | null;
  taxonomyLabel: string | null;
  validationStatus: string;
  visibility: string;
  availability: string | null;
  ownedByMe: boolean;
  /**
   * Lo que el servidor dejaría hacer a quien lee, calculado con las mismas
   * funciones que usan las escrituras (`motivoNoDictamina`, `motivoNoDeshace`).
   * Son booleanos y un texto: quién registró, editó o selló NO sale.
   *
   * No miran el rol: quien no tiene `capability.update` recibe 403 del guard
   * igualmente. Dicen si la REGLA DE DOS PERSONAS se lo permite.
   */
  puedeValidar: boolean;
  motivoNoPuedeValidar: string | null;
  /** Está «declarada» y es de la casa: se puede pasar a «en revisión». */
  puedePedirRevision: boolean;
  /** Lleva dictamen («validada» o «rechazada») y quien lee puede retirarlo. */
  puedeQuitarValidacion: boolean;
  motivoNoPuedeQuitarValidacion: string | null;
  createdAt: unknown;
}

/**
 * ───────────────────────────────────── LA REGLA DE DOS PERSONAS (I-14, I-15)
 *
 * Concilio del 09-10-2026 (`gobernanza/gates/CONCILIO_2026-10-09_ACTA.md`, P2,
 * P3a y P3b). Interinas del concilio, a ratificar por el dueño.
 *
 * Quien ESCRIBIÓ lo que se sella no lo sella: ni quien registró la capacidad
 * (`created_by`) ni quien editó su contenido por última vez (`updated_by`,
 * migración 0091). Y quien escribió tampoco deshace el dictamen que puso otra
 * persona: no le quita el sello ni le revierte el rechazo con un cambio de
 * estado. Lo que sí puede es EDITAR el contenido, que anula el dictamen dejando
 * rastro (`CODIGO_DE_ANULACION`), o pedir revisión de una «declarada».
 *
 * Viven aquí, como funciones puras sobre la fila, para que la escritura y la
 * proyección no puedan decir cosas distintas: `proyectar` llama a las mismas.
 *
 * LÍMITE CONOCIDO, y no se tapa: la base guarda UNA persona, la última que
 * editó. Si A registra, B reescribe y A cambia después una coma, B deja de ser
 * «quien editó por última vez» y puede validar. Cerrarlo exige el historial de
 * ediciones, no una columna; es pregunta para el concilio.
 */
const esDictamen = (estado: unknown): boolean =>
  estado === "validada" || estado === "rechazada";

const mismaPersona = (a: unknown, b: unknown): boolean =>
  a !== null && a !== undefined && a !== "" && b !== null && b !== undefined && b !== "" &&
  String(a) === String(b);

type Parte = "autora" | "editora" | null;

/** Qué puso en la capacidad quien actúa: la registró, la editó la última, o nada. */
const parteDe = (fila: Row, identidad: unknown): Parte => {
  if (mismaPersona(fila.created_by, identidad)) return "autora";
  if (mismaPersona(fila.updated_by, identidad)) return "editora";
  return null;
};

/**
 * Los mensajes dicen qué pasó y qué hacer, y sólo lo que es cierto.
 *
 * I-14: hoy NINGUNA ruta de plataforma valida capacidades, así que el mensaje
 * no promete que alguien «lo resuelve». P3b: con un solo gestor institucional
 * la capacidad queda sin validar hasta que haya otro, y ese rol lo da la
 * administración de la plataforma (L-196).
 */
const OTRA_PERSONA =
  "Tiene que hacerlo otra persona con el rol de gestor institucional en tu universidad. " +
  "Si no hay otra, ese rol lo da la administración de la plataforma.";

export const MENSAJES_DE_VALIDACION = {
  sinAutora:
    "No consta quién registró la capacidad, y sin ese dato no se puede comprobar que la " +
    "valide una persona distinta. Hoy la aplicación no tiene una vía para validarla ni " +
    "rechazarla: avisa a la administración de la plataforma.",
  autora: `No puedes validar ni rechazar una capacidad que registraste tú. ${OTRA_PERSONA}`,
  editora:
    "No puedes validar ni rechazar esta capacidad porque fuiste la última persona que " +
    `editó su contenido. ${OTRA_PERSONA}`,
  noQuitaSello:
    "No puedes quitar la validación que puso otra persona sobre una capacidad que " +
    "registraste o editaste tú. Si el contenido ya no es el que se validó, edítala: al " +
    "guardar un cambio vuelve a «declarada» y queda constancia.",
  noRevierteRechazo:
    "No puedes revertir el rechazo que dictaminó otra persona sobre una capacidad que " +
    "registraste o editaste tú. Corrige su contenido: al guardar un cambio vuelve a " +
    "«declarada» y otra persona podrá revisarla.",
} as const;

/** Por qué quien actúa NO puede poner «validada» ni «rechazada»; null si puede. */
const motivoNoDictamina = (fila: Row, identidad: unknown): string | null => {
  // I-14: sin autora no hay contra quién comprobar la segregación.
  if (!fila.created_by) return MENSAJES_DE_VALIDACION.sinAutora;
  // Sin identidad no hay «otra persona» que acreditar: se niega, no se supone.
  if (identidad === null || identidad === undefined || identidad === "") {
    return MENSAJES_DE_VALIDACION.autora;
  }
  const parte = parteDe(fila, identidad);
  if (parte === "autora") return MENSAJES_DE_VALIDACION.autora;
  if (parte === "editora") return MENSAJES_DE_VALIDACION.editora;
  return null;
};

/**
 * Por qué quien actúa NO puede sacar la capacidad de «validada» o «rechazada»
 * con un cambio de estado; null si puede o si no hay dictamen que deshacer.
 *
 * Retirar el dictamen PROPIO sí se puede: quien selló responde de su sello.
 * (Sólo ocurre siendo parte en filas anteriores a la regla, autoselladas.)
 */
const motivoNoDeshace = (fila: Row, identidad: unknown): string | null => {
  if (!esDictamen(fila.validation_status)) return null;
  if (parteDe(fila, identidad) === null) return null;
  if (mismaPersona(fila.validated_by, identidad)) return null;
  return fila.validation_status === "rechazada"
    ? MENSAJES_DE_VALIDACION.noRevierteRechazo
    : MENSAJES_DE_VALIDACION.noQuitaSello;
};

/**
 * El CÓDIGO que queda en `audit_event.detail` cuando una edición de contenido
 * saca a la capacidad de su estado: de qué estado venía y qué se anuló.
 *
 * Son códigos cerrados —este objeto es todo el vocabulario— y van en claves
 * que `bitacora/detalle.ts` ya admite (`code`, `previous`): ni texto libre ni
 * dato personal. Quién editó está en `actor_identity`, como en todo evento.
 * Sin esto la anulación de un sello no dejaba histórico (`bi`, acta).
 */
export const CODIGO_DE_ANULACION: Readonly<Record<string, string>> = {
  validada: "sello_anulado",
  rechazada: "rechazo_anulado",
  en_revision: "revision_reiniciada",
};

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

const prohibido = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, mensaje);
};

const noEncontrada = (): never => {
  throw new DomainError(
    ErrorCodes.NOT_FOUND,
    "Esa capacidad no existe o no está disponible.",
  );
};

/**
 * RF-006, el control del módulo. `person.full_name` es CL-2 y `membership.*`
 * revela afiliación laboral (`data/privacidad.md`), así que una capacidad de
 * persona vista desde otra organización diría «esta persona identificada trabaja
 * ahí y sabe de esto». Eso convierte una búsqueda de capacidades en un
 * directorio de personas de otras instituciones, que es justo lo que el
 * requisito manda separar.
 *
 * Fuera de la propia organización se devuelve la capacidad y NO la persona. Ni
 * el nombre ni el identificador: un uuid estable es reidentificable en cuanto
 * aparece en dos búsquedas, y quien lo tenga puede correlacionar.
 *
 * `person` NO está bajo RLS —es el plano de identidad global, ADR-045—, así que
 * esto no lo impide la base: lo impide esta función, y por eso tiene prueba por
 * los dos lados.
 */
const proyectar = (
  fila: Row,
  organizacionActiva: string,
  identityActiva?: string,
): CapacidadVisible => {
  const propia = String(fila.organization_id) === organizacionActiva;
  // Sobre lo ajeno no se puede nada, y no se explica por qué: el motivo
  // hablaría de quién registró o editó una capacidad de otra organización.
  const motivoNoPuedeValidar = propia ? motivoNoDictamina(fila, identityActiva) : null;
  const puedeValidar = propia && motivoNoPuedeValidar === null;
  const conDictamen = esDictamen(fila.validation_status);
  const motivoNoPuedeQuitarValidacion =
    propia && conDictamen ? motivoNoDeshace(fila, identityActiva) : null;
  const puedeQuitarValidacion =
    propia && conDictamen && motivoNoPuedeQuitarValidacion === null;
  const puedePedirRevision = propia && fila.validation_status === "declarada";

  return {
    id: String(fila.id),
    organizationId: String(fila.organization_id),
    organizationName: (fila.legal_name as string) ?? null,
    subjectType: String(fila.subject_type),
    subjectUnit: (fila.subject_unit as string) ?? null,
    personName: propia ? ((fila.full_name as string) ?? null) : null,
    ...(propia && fila.subject_person_id
      ? { personId: String(fila.subject_person_id) }
      : {}),
    title: String(fila.title),
    description: (fila.description as string) ?? null,
    taxonomyId: (fila.taxonomy_id as string) ?? null,
    taxonomyLabel: (fila.taxonomy_label as string) ?? null,
    validationStatus: String(fila.validation_status),
    visibility: String(fila.visibility),
    availability: (fila.availability as string) ?? null,
    ownedByMe: propia,
    puedeValidar,
    motivoNoPuedeValidar,
    puedePedirRevision,
    puedeQuitarValidacion,
    motivoNoPuedeQuitarValidacion,
    createdAt: fila.created_at,
  };
};

/**
 * Lee una capacidad y exige que sea de la organización activa. NO basta con que
 * la consulta devuelva fila: la política de lectura del ecosistema deja ver las
 * ajenas, y un UPDATE sobre una de ellas afecta cero filas sin dar error.
 */
const exigirPropia = async (
  t: Tx,
  ctx: RequestContext,
  id: string,
  forUpdate = false,
): Promise<Row> => {
  // Un id malformado no puede existir, y tiene que responder lo MISMO que uno
  // ajeno: si el 500 de PostgreSQL —«invalid input syntax for type uuid»—
  // llegara al cliente, la forma del error ya diría si el uuid es real (B3 §33).
  if (!isUuid(id)) noEncontrada();
  const sql = forUpdate
    ? `SELECT * FROM capability WHERE id = $1 FOR UPDATE`
    : `SELECT * FROM capability WHERE id = $1`;
  const fila = rows(await t.query(sql, [id]))[0];
  if (!fila || String(fila.organization_id) !== ctx.organizationId) {
    // Ajena e inexistente responden igual: quien no puede tocarla tampoco tiene
    // por qué saber que existe (B3 §33).
    noEncontrada();
  }
  return fila!;
};

/** RF-001. Nace `declarada` e `institucional`: los dos DEFAULT del DDL. */
export const crearCapacidad = async (
  tx: Tx,
  ctx: RequestContext,
  input: CapacidadInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (!title) validacion("La capacidad necesita un título.");

    const tipo = String(input.subjectType ?? "");
    if (!(TIPOS_DE_SUJETO as readonly string[]).includes(tipo)) {
      validacion(`Tipo de sujeto inválido. Válidos: ${TIPOS_DE_SUJETO.join(", ")}.`);
    }
    // Se comprueba aquí, y no se deja al CHECK, para responder 400 con un
    // mensaje útil en vez de un 500 con el nombre de la restricción dentro.
    if (tipo === "persona" && !input.subjectPersonId) {
      validacion("Una capacidad de persona necesita indicar de quién es.");
    }
    if (tipo === "unidad" && !String(input.subjectUnit ?? "").trim()) {
      validacion("Una capacidad de unidad necesita el nombre de la unidad.");
    }

    /**
     * RF-006 por el lado de la ESCRITURA, que es el que faltaba.
     *
     * El recorte de `proyectar` decide por `capability.organization_id`: si la
     * fila es tuya, el nombre sale. Sin esta comprobación bastaba con apuntar
     * `subjectPersonId` a alguien de OTRA organización para que la fila fuera
     * tuya y el nombre —CL-2— saliera en la respuesta. `person` no está bajo
     * RLS (ADR-045), así que la base no lo impide: lo impide esto.
     *
     * Persona inexistente y persona ajena responden IGUAL. Si el error
     * distinguiera, esta ruta sería un oráculo que confirma uuids de personas.
     */
    if (tipo === "persona") {
      const personId = String(input.subjectPersonId);
      const suya =
        isUuid(personId) &&
        rows(
          await t.query(
            `SELECT 1
               FROM vt_identity vi
               JOIN membership m ON m.vt_identity_id = vi.id
              WHERE vi.person_id = $1
                AND m.organization_id = $2
                AND m.status = 'active'
              LIMIT 1`,
            [personId, ctx.organizationId],
          ),
        ).length > 0;
      if (!suya) {
        validacion(
          "Sólo puedes registrar capacidades de personas de tu organización activa.",
        );
      }
    }

    // El FK reventaba con el nombre de la restricción dentro y salía como 500.
    if (input.taxonomyId) {
      const existe =
        isUuid(input.taxonomyId) &&
        rows(
          await t.query(`SELECT 1 FROM capability_taxonomy WHERE id = $1`, [input.taxonomyId]),
        ).length > 0;
      if (!existe) validacion("Esa categoría de la taxonomía no existe.");
    }

    const fila = rows(
      await t.query(
        `INSERT INTO capability
           (organization_id, created_by, subject_type, subject_person_id, subject_unit,
            title, description, taxonomy_id, availability)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          ctx.organizationId, // de ctx, nunca del input
          ctx.identityId,
          tipo,
          tipo === "persona" ? input.subjectPersonId : null,
          tipo === "unidad" ? String(input.subjectUnit).trim() : null,
          title,
          input.description ?? null,
          input.taxonomyId ?? null,
          input.availability ?? null,
        ],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "CapabilityCreated",
      subjectType: "capability",
      subjectId: String(fila?.id ?? ""),
    });
    return fila!;
  });

/**
 * RF-003. Busca en la organización propia y en lo que el ecosistema comparte:
 * las dos políticas de RLS hacen el filtro, no un `WHERE` que alguien pueda
 * olvidar. `onlyMine` acota a lo propio cuando quien busca administra su casa.
 */
/*
 * El MISMO WHERE para contar y para buscar, construido una sola vez.
 *
 * Si se separan, la pantalla dice «se muestran 100 de 400» con un filtro que
 * solo casa 120, y quien lo lea concluira que hay 280 escondidas que no
 * existen. Un total que miente es peor que ningun total.
 */
const dondeDeCapacidad = (
  ctx: RequestContext,
  filtros: FiltrosDeCapacidad,
): { donde: string; params: unknown[] } => {
  const condiciones: string[] = [];
  const params: unknown[] = [];

  const empujar = (sql: (n: number) => string, valor: unknown) => {
    params.push(valor);
    condiciones.push(sql(params.length));
  };

  if (filtros.onlyMine) empujar((n) => `c.organization_id = $${n}`, ctx.organizationId);

  if (filtros.validationStatus) {
    if (!(ESTADOS_DE_VALIDACION as readonly string[]).includes(filtros.validationStatus)) {
      // 400 y no lista vacía: una lista vacía esconde la errata de quien llama.
      validacion(
        `Estado de validación inválido. Válidos: ${ESTADOS_DE_VALIDACION.join(", ")}.`,
      );
    }
    empujar((n) => `c.validation_status = $${n}`, filtros.validationStatus);
  }

  if (filtros.subjectType) {
    if (!(TIPOS_DE_SUJETO as readonly string[]).includes(filtros.subjectType)) {
      validacion(`Tipo de sujeto inválido. Válidos: ${TIPOS_DE_SUJETO.join(", ")}.`);
    }
    empujar((n) => `c.subject_type = $${n}`, filtros.subjectType);
  }

  if (filtros.taxonomyId) {
    // Mismo motivo que los otros filtros: un valor que la columna no puede
    // contener es un 400 con su mensaje, no un 500 con el texto del driver.
    if (!isUuid(filtros.taxonomyId)) {
      validacion("La categoría se filtra por su identificador, y ése no lo es.");
    }
    empujar((n) => `c.taxonomy_id = $${n}`, filtros.taxonomyId);
  }

  // Parámetro, siempre. Aquí RLS no acota al tenant: no hay red debajo.
  //
  // Y escapado: `%` y `_` son comodines de ILIKE, no texto. Sin esto, `?q=%`
  // devolvía la tabla entera —medido el 05-09-2026, siete filas— y buscar
  // «100% en secado» traía cualquier cosa con «100» delante. Lo que se escribe
  // en una caja de búsqueda es texto; el patrón lo pone la aplicación.
  if (filtros.q) {
    const literal = filtros.q.replace(/[\\%_]/g, (c) => `\\${c}`);
    empujar(
      (n) => `(c.title ILIKE $${n} ESCAPE '\\' OR c.description ILIKE $${n} ESCAPE '\\')`,
      `%${literal}%`,
    );
  }

  return {
    donde: condiciones.length > 0 ? ` WHERE ${condiciones.join(" AND ")}` : "",
    params,
  };
};

/** Cuantas casan EN TOTAL, con el filtro puesto. */
export const contarCapacidades = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: FiltrosDeCapacidad = {},
): Promise<number> => {
  const { donde, params } = dondeDeCapacidad(ctx, filtros);
  return withTenantContext(tx, ctx, async (t) => {
    const fila = rows(
      await t.query(
        `SELECT count(*)::int AS n
           FROM capability c
           JOIN organization o        ON o.id = c.organization_id
           LEFT JOIN person p         ON p.id = c.subject_person_id
           LEFT JOIN capability_taxonomy tx ON tx.id = c.taxonomy_id
         ${donde}`,
        params,
      ),
    )[0] as { n?: number } | undefined;
    return Number(fila?.n ?? 0);
  });
};

/*
 * Acotado desde el 12-09-2026. El frontend YA mandaba `limit` via `conTope` y
 * este endpoint lo IGNORABA: la pantalla creia estar acotando y no lo estaba.
 */
export const buscarCapacidades = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: FiltrosDeCapacidad = {},
  opciones: { limite: number; desplazamiento: number } = { limite: 100, desplazamiento: 0 },
): Promise<CapacidadVisible[]> => {
  const { donde, params } = dondeDeCapacidad(ctx, filtros);

  return withTenantContext(tx, ctx, async (t) => {
    const filas = rows(
      await t.query(
        `SELECT c.*, o.legal_name, p.full_name, tx.label AS taxonomy_label
           FROM capability c
           JOIN organization o        ON o.id = c.organization_id
           LEFT JOIN person p         ON p.id = c.subject_person_id
           LEFT JOIN capability_taxonomy tx ON tx.id = c.taxonomy_id
         ${donde}
          -- El desempate por id NO es adorno: sin el, un ORDER BY sobre una
          -- columna con repetidos mas OFFSET puede devolver una fila DOS veces
          -- en paginas distintas y saltarse otra por completo. PostgreSQL no
          -- promete un orden estable entre filas empatadas, y empatan a menudo:
          -- varias creadas en la misma importacion comparten created_at.
          ORDER BY o.legal_name, c.title, c.id
           LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, opciones.limite, opciones.desplazamiento],
      ),
    );
    // El nombre se recorta AQUÍ, después de traerlo: la consulta lo necesita
    // para la organización propia y no puede saber por fila si toca.
    return filas.map((f) => proyectar(f, ctx.organizationId!, ctx.identityId));
  });
};

export const obtenerCapacidad = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<CapacidadVisible> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!isUuid(id)) noEncontrada();
    const fila = rows(
      await t.query(
        `SELECT c.*, o.legal_name, p.full_name, tx.label AS taxonomy_label
           FROM capability c
           JOIN organization o        ON o.id = c.organization_id
           LEFT JOIN person p         ON p.id = c.subject_person_id
           LEFT JOIN capability_taxonomy tx ON tx.id = c.taxonomy_id
          WHERE c.id = $1`,
        [id],
      ),
    )[0];
    if (!fila) noEncontrada();
    return proyectar(fila!, ctx.organizationId!, ctx.identityId);
  });

/** RF-005. Validar deja constancia de quién y cuándo; el CHECK lo exige. */
export const validarCapacidad = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  estado: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!(ESTADOS_DE_VALIDACION as readonly string[]).includes(estado)) {
      validacion(
        `Estado de validación inválido. Válidos: ${ESTADOS_DE_VALIDACION.join(", ")}.`,
      );
    }
    // Con bloqueo de fila, como la edición: la regla se decide sobre
    // `updated_by` y `validated_by`, y sin el bloqueo una edición concurrente
    // podía cambiar el texto entre esta lectura y el sello (acta, `backend`).
    const cap = await exigirPropia(t, ctx, id, true);

    const sella = esDictamen(estado);
    // I-14 e I-15: poner un dictamen exige ser una persona distinta de quien
    // escribió; quitarlo con un cambio de estado, no haber escrito o ser quien
    // lo puso. Pasar la propia de «declarada» a «en revisión» no cae en
    // ninguna de las dos: pedir revisión no es validarse.
    const motivo = sella
      ? motivoNoDictamina(cap, ctx.identityId)
      : motivoNoDeshace(cap, ctx.identityId);
    if (motivo) prohibido(motivo);

    const fila = rows(
      await t.query(
        `UPDATE capability
            SET validation_status = $2,
                validated_at = CASE WHEN $3 THEN now() ELSE NULL END,
                validated_by = CASE WHEN $3 THEN $4::uuid ELSE NULL END,
                updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [id, estado, sella, ctx.identityId],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "CapabilityValidationChanged",
      subjectType: "capability",
      subjectId: id,
      detail: { disposition: estado },
    });
    return fila!;
  });

/**
 * #344 (Punto 2): Edición de una capacidad propia desde su fila.
 * Permite cambiar título, descripción, tipo de sujeto (organización/unidad), unidad,
 * categoría de taxonomía y disponibilidad.
 */
export const actualizarCapacidad = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: CapacidadEdicionInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    // M6: Lectura con FOR UPDATE dentro de la transacción
    const previa = await exigirPropia(t, ctx, id, true);

    // B5: PATCH {} no escribe ni audita
    const campos = [
      "title",
      "description",
      "subjectType",
      "subjectUnit",
      "taxonomyId",
      "availability",
    ] as const;
    const algunoPresente = campos.some((k) => input[k] !== undefined);
    if (!algunoPresente) {
      return previa;
    }

    let nuevoTitulo: string = String(previa.title ?? "");
    if (input.title !== undefined) {
      if (typeof input.title !== "string") {
        validacion("El título de la capacidad debe ser texto.");
      }
      nuevoTitulo = input.title.trim();
      if (!nuevoTitulo) validacion("La capacidad necesita un título.");
      if (nuevoTitulo.length > 300) {
        validacion("El título de la capacidad no puede superar los 300 caracteres.");
      }
    }

    let nuevoTipo = previa.subject_type;
    if (input.subjectType !== undefined) {
      nuevoTipo = String(input.subjectType ?? "");
      if (!(TIPOS_DE_SUJETO as readonly string[]).includes(nuevoTipo as any)) {
        validacion(`Tipo de sujeto inválido. Válidos: ${TIPOS_DE_SUJETO.join(", ")}.`);
      }
    }

    // El CHECK capability_sujeto_coherente exige:
    // (subject_type = 'persona') = (subject_person_id IS NOT NULL)
    // (subject_type = 'unidad')  = (subject_unit IS NOT NULL)
    let nuevaPersonaId: string | null = null;
    let nuevaUnidad: string | null = null;
    if (nuevoTipo === "persona") {
      nuevaPersonaId = previa.subject_person_id ? String(previa.subject_person_id) : null;
      // M2: PATCH subjectType="persona" sobre no persona da 400
      if (!nuevaPersonaId) {
        validacion(
          "No se puede cambiar el tipo a persona en una capacidad que no fue creada para una persona. Registra una nueva capacidad de persona.",
        );
      }
    } else if (nuevoTipo === "unidad") {
      if (input.subjectUnit !== undefined) {
        if (input.subjectUnit !== null && typeof input.subjectUnit !== "string") {
          validacion("El nombre de la unidad debe ser texto.");
        }
        nuevaUnidad = String(input.subjectUnit ?? "").trim();
      } else {
        nuevaUnidad = previa.subject_unit ? String(previa.subject_unit).trim() : null;
      }
      if (!nuevaUnidad) {
        validacion("Una capacidad de unidad necesita el nombre de la unidad.");
      }
      if (nuevaUnidad && nuevaUnidad.length > 255) {
        validacion("El nombre de la unidad no puede superar los 255 caracteres.");
      }
    }

    let nuevaTaxonomia = previa.taxonomy_id;
    if (input.taxonomyId !== undefined) {
      if (input.taxonomyId === null || input.taxonomyId === "") {
        nuevaTaxonomia = null;
      } else {
        if (!isUuid(input.taxonomyId)) {
          validacion("La categoría de la taxonomía debe ser un identificador válido.");
        }
        const existe =
          rows(
            await t.query(`SELECT 1 FROM capability_taxonomy WHERE id = $1`, [input.taxonomyId]),
          ).length > 0;
        if (!existe) validacion("Esa categoría de la taxonomía no existe.");
        nuevaTaxonomia = input.taxonomyId;
      }
    }

    let nuevaDescripcion = previa.description;
    if (input.description !== undefined) {
      if (input.description !== null) {
        if (typeof input.description !== "string") {
          validacion("La descripción de la capacidad debe ser texto.");
        }
        if (input.description.length > 5000) {
          validacion("La descripción de la capacidad no puede superar los 5000 caracteres.");
        }
      }
      // M1: Si viene null o string vacío, vaciar la descripción
      nuevaDescripcion = (input.description && input.description.trim()) ? input.description.trim() : null;
    }

    let nuevaDisponibilidad = previa.availability;
    if (input.availability !== undefined) {
      if (input.availability !== null) {
        if (typeof input.availability !== "string") {
          validacion("La disponibilidad debe ser texto.");
        }
        if (input.availability.length > 500) {
          validacion("La disponibilidad no puede superar los 500 caracteres.");
        }
      }
      nuevaDisponibilidad = (input.availability && input.availability.trim()) ? input.availability.trim() : null;
    }

    /**
     * I-13, modificada por el concilio del 09-10-2026: sólo cuenta como edición
     * lo que CAMBIA un valor. La página envía siempre sus campos, cambien o no,
     * y un «Guardar» sin tocar nada anulaba el sello de otra persona.
     *
     * Se comparan los dos lados con la MISMA normalización que este servicio
     * aplica al guardar —recortar, y vacío es NULL—: un espacio de más no es un
     * cambio, y tampoco lo es reenviar tal cual un texto que se guardó sin
     * recortar al registrarlo.
     *
     * La comparación es fiable porque la fila está bloqueada desde la lectura.
     */
    const texto = (v: unknown): string | null => {
      const s = typeof v === "string" ? v.trim() : "";
      return s ? s : null;
    };
    const ref = (v: unknown): string | null =>
      v === null || v === undefined || v === "" ? null : String(v).toLowerCase();
    const cambia =
      texto(nuevoTitulo) !== texto(previa.title) ||
      texto(nuevaDescripcion) !== texto(previa.description) ||
      String(nuevoTipo) !== String(previa.subject_type) ||
      ref(nuevaPersonaId) !== ref(previa.subject_person_id) ||
      texto(nuevaUnidad) !== texto(previa.subject_unit) ||
      ref(nuevaTaxonomia) !== ref(previa.taxonomy_id) ||
      texto(nuevaDisponibilidad) !== texto(previa.availability);

    // Sin cambio real no se escribe ni se audita: ni sello anulado, ni
    // `updated_by` movido a quien sólo pulsó «Guardar», ni evento.
    if (!cambia) return previa;

    // Un cambio real saca a la capacidad de «validada», de «rechazada» y
    // también de «en revisión»: lo que se selló, o lo que se pidió revisar, ya
    // no es lo que hay. La firma no puede quedar sobre un texto que no vio.
    const estadoPrevio = String(previa.validation_status ?? "");
    const codigo = CODIGO_DE_ANULACION[estadoPrevio];
    const reinicia = codigo !== undefined;

    const fila = rows(
      await t.query(
        `UPDATE capability
            SET title = $2,
                description = $3,
                subject_type = $4,
                subject_person_id = $5,
                subject_unit = $6,
                taxonomy_id = $7,
                availability = $8,
                validation_status = CASE WHEN $9 THEN 'declarada' ELSE validation_status END,
                validated_at = CASE WHEN $9 THEN NULL ELSE validated_at END,
                validated_by = CASE WHEN $9 THEN NULL ELSE validated_by END,
                updated_by = $10::uuid,
                updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [
          id,
          nuevoTitulo,
          nuevaDescripcion,
          nuevoTipo,
          nuevaPersonaId,
          nuevaUnidad,
          nuevaTaxonomia,
          nuevaDisponibilidad,
          reinicia,
          // Quién escribió lo que ahora hay: contra esto se segrega al validar.
          ctx.identityId,
        ],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "CapabilityUpdated",
      subjectType: "capability",
      subjectId: id,
      // Sólo cuando la edición anuló algo. Códigos, nunca el texto editado.
      ...(reinicia ? { detail: { code: codigo, previous: estadoPrevio } } : {}),
    });
    return fila!;
  });

/** RF-007. Compartir con el ecosistema es un acto explícito, no un default. */
export const cambiarVisibilidad = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  visibilidad: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!(VISIBILIDADES as readonly string[]).includes(visibilidad)) {
      // «regional» merece su propio mensaje: no es una errata de quien llama,
      // es un nivel que el requisito pide y que hoy no se puede imponer. Un 400
      // mudo haría pensar que se escribió mal.
      if (visibilidad === "regional") {
        validacion(
          "La visibilidad regional todavía no existe: hace falta definir qué " +
            "organizaciones comparten región antes de poder limitarla a eso. " +
            "Usa «institucional» o «ecosistema».",
        );
      }
      validacion(`Visibilidad inválida. Válidas: ${VISIBILIDADES.join(", ")}.`);
    }
    await exigirPropia(t, ctx, id);

    const fila = rows(
      await t.query(
        `UPDATE capability SET visibility = $2, updated_at = now()
          WHERE id = $1 RETURNING *`,
        [id, visibilidad],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "CapabilityVisibilityChanged",
      subjectType: "capability",
      subjectId: id,
      detail: { disposition: visibilidad },
    });
    return fila!;
  });
