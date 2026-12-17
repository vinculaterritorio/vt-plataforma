/**
 * Qué guarda el sistema de UNA ORGANIZACIÓN — el mapa que sostiene su
 * portabilidad: el derecho del cliente a llevarse lo suyo si se va de la
 * plataforma.
 *
 * El identificador del requisito NO se escribe aquí a propósito. Este
 * repositorio trata «citado en el código» como sinónimo de «hecho», y esto
 * todavía no lo está: falta la exportación. Mientras siga faltando, el
 * requisito vive DECLARADO con su motivo en `scripts/trazabilidad-declarada.mjs`
 * —búscalo por «portabilidad»—, y citarlo aquí pondría la puerta roja, que es
 * exactamente lo que ese trinquete existe para hacer.
 *
 * ───────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * La portabilidad de la organización es el derecho a llevarse lo suyo si se va
 * de la plataforma, y es distinto del derecho de UNA PERSONA sobre SUS datos
 * —eso lo sirve `GET /mis-datos-personales` y lo gobierna
 * `inventario-personal.ts`—. Confundirlos daría por cerrado un requisito con lo
 * que resuelve el otro.
 *
 * Hasta hoy el producto exportaba DOS catálogos —`/exports/needs.csv` y
 * `/exports/challenges.csv`— sobre **treinta y ocho** tablas que llevan
 * `organization_id`. Dos de treinta y ocho no es portabilidad.
 *
 * ──────────────────────────── POR QUÉ ES UNA LISTA Y NO UNA CONSULTA AL CATÁLOGO
 *
 * Podría derivarse: «toda tabla con `organization_id`». Y entonces la
 * exportación cubriría automáticamente cualquier tabla nueva, incluida una que
 * NO debe salir —la que guarda una credencial viva, por ejemplo—. Una cobertura
 * automática es cómoda y es exactamente el mecanismo por el que un día se
 * entrega un `sid` de sesión dentro de un archivo que el cliente se lleva.
 *
 * Así que la lista se escribe a mano, y lo que se automatiza es **descubrir que
 * está incompleta**: `scripts/check-inventario-organizacion.mjs` lee el esquema
 * VIVO y pone la puerta ROJA si aparece una tabla con `organization_id` que no
 * está clasificada aquí. Misma cadena que el inventario personal, y por el mismo
 * motivo: sin ella, dentro de seis meses habría tablas que este archivo no
 * conoce y nadie se enteraría hasta que un cliente pidiera irse.
 *
 * ──────────────────────────────────────────────────── LAS DOS CLASES, Y SU PRECIO
 *
 * `sirve: true`  — sale en la exportación. El precio de equivocarse aquí es
 *                  entregar de más: algo que no era del cliente, o una
 *                  credencial.
 * `sirve: false` — no sale, y **el motivo es obligatorio**. El precio de
 *                  equivocarse es entregar de menos, que es incumplir el
 *                  derecho.
 *
 * Ninguna de las dos admite silencio, que es la tercera opción y la única
 * inaceptable.
 */

/**
 * Una columna que NO sale aunque su tabla sí, con el motivo obligatorio.
 *
 * Existe por un defecto medido el 21-09-2026: `file_asset.content` es `bytea` y
 * el servicio hacía `SELECT *`, así que los BYTES de cada documento viajaban
 * dentro del JSON --como `{"type":"Buffer","data":[137,80,78,...]}`, que infla
 * cada byte a unos cuatro caracteres--. Dos consecuencias, y la segunda es la
 * grave:
 *
 *  1. El archivo decía en su sección `pendientes` que el contenido NO viajaba.
 *     Era falso, y una afirmación falsa sobre lo que un cliente se lleva es
 *     peor que el propio desperdicio.
 *
 *  2. Sin tope en BYTES --el tope es de filas--, diez mil documentos de unos
 *     megas cada uno son decenas de gigas serializados en una sola respuesta.
 *     El proceso muere antes de contestar, y lo dispara cualquier gestor
 *     institucional pulsando un botón de su propia pantalla.
 */
export interface ColumnaExcluida {
  columna: string;
  motivo: string;
  /**
   * Si está, la columna NO sale sólo en las filas que cumplen esta condición:
   * en ésas viaja `null`, y en las demás su valor. Sin ella, la columna no sale
   * en ninguna fila. Recibe el alias de la tabla en la consulta y devuelve una
   * condición SQL escrita aquí, en código: nunca lleva nada que venga de una
   * petición. Nació con I-19 (#357): la nota de una respuesta a una invitación
   * es de quien la escribió, y en la misma tabla hay filas de las dos clases.
   */
  soloCuando?: (alias: string) => string;
}

/** Una tabla que sale en la exportación de la organización. */
export interface TablaServida {
  tabla: string;
  sirve: true;
  /** Cómo se ordena, para que dos exportaciones seguidas sean comparables. */
  orden: string;
  /** Columnas que NO salen aunque la tabla sí. Cada una con su motivo. */
  sinColumnas?: readonly ColumnaExcluida[];
}

/** Una tabla que NO sale, con el motivo escrito. */
export interface TablaOmitida {
  tabla: string;
  sirve: false;
  motivo: string;
}

export type EntradaDelInventario = TablaServida | TablaOmitida;

/**
 * Las treinta y ocho tablas con `organization_id`, medidas contra el esquema el
 * 21-09-2026 y mantenidas por la puerta.
 *
 * El orden es alfabético a propósito: es el mismo que devuelve
 * `information_schema`, así que comparar inventario y esquema a ojo es posible
 * sin herramientas.
 */
export const INVENTARIO_ORGANIZACION: readonly EntradaDelInventario[] = [
  { tabla: "agreement", sirve: true, orden: "created_at, id" },
  { tabla: "agreement_organization", sirve: true, orden: "agreement_id, organization_id" },
  // Lleva el modelo, el propósito y los contadores de tokens; NO lleva el texto
  // del prompt ni el de la respuesta. Es el registro de consumo de la
  // organización, y es suyo.
  { tabla: "ai_interaction", sirve: true, orden: "created_at, id" },
  { tabla: "ai_suggestion", sirve: true, orden: "created_at, id" },
  // La bitácora de la organización, que la declaración del requisito nombra
  // explícitamente entre lo que el cliente tiene.
  { tabla: "audit_event", sirve: true, orden: "occurred_at, id" },
  { tabla: "capability", sirve: true, orden: "created_at, id" },
  { tabla: "challenge", sirve: true, orden: "created_at, id" },
  { tabla: "challenge_taxonomy", sirve: true, orden: "challenge_id" },
  // Las invitaciones que la organización ENVIÓ (la fila es de quien invita).
  // Desde la 0089 (#343) cada respuesta dice de qué lado vino y qué persona la
  // registró. El LADO sale (`responded_side`); la PERSONA no: cuando respondió la
  // organización invitada, es una persona de otra organización.
  {
    tabla: "collaboration_invitation",
    sirve: true,
    orden: "sent_at, id",
    sinColumnas: [
      {
        columna: "responded_by",
        motivo:
          "La identidad de la persona que registró la respuesta a la invitación. Cuando " +
          "respondió la organización invitada, esa persona es de OTRA organización, y la " +
          "copia de ésta no es por donde sale: a las dos partes sólo se les dice de qué " +
          "lado vino la respuesta, y eso sí va en la fila (`responded_side`: invitada o " +
          "quien_invita). Cuando la respuesta la anotó la propia organización, quién fue " +
          "está en su bitácora (`audit_event`, evento CollaborationInvitationAnswered), " +
          "que sí viaja en este archivo.",
      },
      // I-19 (#357, concilio del 14-10-2026; interina a ratificar por el dueño).
      // La nota de la respuesta la escribe quien responde, y desde I-19 sólo
      // responde la invitada: es texto de OTRA organización. Sale vacía en esas
      // filas y entera en las que escribió ésta.
      {
        columna: "response_note",
        soloCuando: (o) =>
          `${o}.responded_side = 'invitada' AND ${o}.invited_organization_id IS DISTINCT FROM ${o}.organization_id`,
        motivo:
          "La nota que escribió la organización INVITADA al responder la invitación (I-19, " +
          "#357): es texto de otra organización, y la copia de ésta no es por donde sale. Va " +
          "vacía (null) SÓLO en las filas que respondió la invitada; la nota que escribió esta " +
          "organización —una respuesta que registró ella misma, o la de una invitación que se " +
          "hizo a sí misma— sí va. La respuesta en sí (status, responded_at, responded_side) " +
          "sale entera en todas las filas.",
      },
    ],
  },
  { tabla: "deliverable", sirve: true, orden: "created_at, id" },
  { tabla: "field_origin", sirve: true, orden: "subject_type, subject_id, field" },
  // La FICHA de cada documento: nombre, tipo, tamaño, quién y cuándo. El
  // CONTENIDO se excluye explícitamente --ver `ColumnaExcluida`-- y se declara
  // en la respuesta con la ruta por la que sí se obtiene.
  {
    tabla: "file_asset",
    sirve: true,
    orden: "created_at, id",
    sinColumnas: [
      {
        columna: "content",
        motivo:
          "Los bytes del documento. Van aparte, por `GET /needs/:id/documents/:docId/" +
          "content`, y no dentro de este archivo: en JSON un `bytea` se serializa byte a " +
          "byte y multiplica su tamaño por cuatro, así que una organización con documentos " +
          "de verdad produciría una respuesta de decenas de gigas y el proceso moriría " +
          "antes de contestar. La ficha de cada archivo --nombre, tipo, tamaño, quién y " +
          "cuándo-- sí va, y con ella se puede pedir cada uno.",
      },
    ],
  },
  { tabla: "funding_application", sirve: true, orden: "created_at, id" },
  {
    tabla: "funding_application_party",
    sirve: true,
    orden: "application_id, organization_id",
  },
  { tabla: "funding_prescreen", sirve: true, orden: "created_at, id" },
  {
    tabla: "idempotency_record",
    sirve: false,
    motivo:
      "Fontanería de la API, no dato del cliente: guarda la respuesta HTTP ya " +
      "emitida para no repetir una operación si el navegador reintenta, y caduca " +
      "sola por `expires_at`. Su `response_body` es una COPIA de algo que ya sale " +
      "por su tabla de origen, así que incluirla duplicaría el dato y además lo " +
      "entregaría con la forma interna de un endpoint.",
  },
  { tabla: "indicator_measurement", sirve: true, orden: "period_start, id" },
  { tabla: "academic_program", sirve: true, orden: "created_at, id" },
  { tabla: "internship_opportunity", sirve: true, orden: "created_at, id" },
  { tabla: "internship_opportunity_area", sirve: true, orden: "opportunity_id, taxonomy_id" },
  { tabla: "internship_opportunity_program", sirve: true, orden: "opportunity_id, program_id" },
  { tabla: "internship_supply", sirve: true, orden: "created_at, id" },
  { tabla: "student_enrollment", sirve: true, orden: "created_at, id" },
  // M07 B3: plantillas e informes de la universidad (dato de inquilino).
  { tabla: "internship_report_template", sirve: true, orden: "created_at, id" },
  { tabla: "internship_rubric_criterion", sirve: true, orden: "template_id, position, id" },
  { tabla: "knowledge_asset", sirve: true, orden: "created_at, id" },
  { tabla: "match_candidate", sirve: true, orden: "created_at, id" },
  { tabla: "meeting", sirve: true, orden: "created_at, id" },
  { tabla: "meeting_agreement", sirve: true, orden: "meeting_id, id" },
  // Quién pertenece a la organización y con qué papel: dato de la organización
  // sobre su gente. Los datos DE cada persona los sirve su propio derecho de
  // acceso, que es otra ruta y otro permiso.
  { tabla: "membership", sirve: true, orden: "valid_from, id" },
  { tabla: "membership_pendiente", sirve: true, orden: "id" },
  { tabla: "membership_substitution", sirve: true, orden: "id" },
  { tabla: "milestone", sirve: true, orden: "created_at, id" },
  { tabla: "need", sirve: true, orden: "created_at, id" },
  {
    tabla: "need_idempotencia",
    sirve: false,
    motivo:
      "Llave técnica del POST idempotente. No es contenido de la necesidad: " +
      "eso ya sale en need. Exportarla entregaría la clave con la que se " +
      "evitó el duplicado, que no le sirve a quien se va.",
  },
  {
    tabla: "canal_validador",
    sirve: false,
    motivo:
      "Mandato de plataforma: qué organización valida el canal. No es " +
      "contenido que la organización haya producido. Llevárselo copiaría un " +
      "permiso, no sus datos.",
  },
  { tabla: "organization_cobertura", sirve: true, orden: "region_codigo, comuna_cut" },
  { tabla: "project", sirve: true, orden: "created_at, id" },
  { tabla: "project_organization", sirve: true, orden: "project_id, organization_id" },
  { tabla: "project_risk", sirve: true, orden: "created_at, id" },
  {
    tabla: "session",
    sirve: false,
    motivo:
      "Credenciales vivas. `session.sid` ES la llave de la sesión: quien " +
      "interceptara el archivo entraría con ella. Misma regla que en el " +
      "inventario personal, y por la misma razón: una exportación no puede ser la " +
      "forma más cómoda de robar una sesión.",
  },
  { tabla: "training_enrollment", sirve: true, orden: "created_at, id" },
  { tabla: "training_gap", sirve: true, orden: "created_at, id" },
  { tabla: "training_gap_cluster", sirve: true, orden: "created_at, id" },
  { tabla: "training_offer", sirve: true, orden: "created_at, id" },
  { tabla: "unit", sirve: true, orden: "name, id" },
  {
    tabla: "vt_session",
    sirve: false,
    motivo:
      "Credenciales vivas, igual que `session`. Guarda `sid_hash`, que es la " +
      "prueba de la llave. No sale.",
  },
];

/** Las tablas que la exportación sirve, en orden. */
export const TABLAS_SERVIDAS: readonly TablaServida[] = INVENTARIO_ORGANIZACION.filter(
  (e): e is TablaServida => e.sirve,
);

/** Las que no salen, con su motivo — se declaran EN la respuesta, no se callan. */
export const TABLAS_OMITIDAS: readonly TablaOmitida[] = INVENTARIO_ORGANIZACION.filter(
  (e): e is TablaOmitida => !e.sirve,
);

// ═══════════════════════════════════════════════════════════ EL SEGUNDO NIVEL

/**
 * Lo que es de una organización y NO lleva `organization_id`: cuelga de una fila
 * que sí lo lleva.
 *
 * ─────────────────────────────────────────────────────────── POR QUÉ HACE FALTA
 *
 * El primer nivel deja fuera DOCE tablas, y no son marginales: las actas de las
 * reuniones, quién participó en ellas, quién es miembro de cada proyecto, las
 * postulaciones a las prácticas que la organización ofrece, las lecciones
 * aprendidas de cada activo de conocimiento. Un archivo de portabilidad sin eso
 * no es la copia de una institución: es la de sus cabeceras.
 *
 * ──────────────────────────────── POR QUÉ EL PADRE SE DECLARA Y NO SE DERIVA
 *
 * Seis de las doce tienen DOS llaves foráneas hacia tablas con dueño, y las dos
 * son legítimas. `project_member` apunta a `project` y a `membership`: por el
 * proyecto salen los miembros de MIS proyectos; por la membresía, los proyectos
 * ajenos en los que participa MI gente. No son el mismo conjunto y elegir por
 * orden alfabético sería elegir a ciegas. Así que se escribe cuál manda, y la
 * puerta comprueba que la llave existe.
 *
 * El criterio, dicho una vez: manda el padre del que la fila es PARTE, no aquel
 * al que alude. Un acta es parte de su reunión. Un miembro de proyecto es parte
 * del proyecto —la membresía es a quién señala, no de quién es—.
 */
export interface TablaColgada {
  tabla: string;
  sirve: true;
  /** La tabla padre (de primer nivel) y la columna de ÉSTA que apunta a su `id`. */
  via: { padre: string; columna: string };
  orden: string;
  /** Columnas que NO salen aunque la tabla sí, como en el primer nivel. Van DESPUÉS de `via`. */
  sinColumnas?: readonly ColumnaExcluida[];
}

export interface ColgadaOmitida {
  tabla: string;
  sirve: false;
  motivo: string;
}

export type EntradaColgada = TablaColgada | ColgadaOmitida;

/**
 * Las doce, con sus órdenes MEDIDOS contra el esquema y no escritos por
 * convención. El primer nivel nació con cuatro órdenes inventados —ninguna de
 * esas columnas existía— y el fallo no salió por la puerta sino como un 500;
 * desde entonces la puerta contrasta cada orden con `information_schema`.
 */
export const INVENTARIO_COLGADAS: readonly EntradaColgada[] = [
  {
    tabla: "agreement_project",
    sirve: true,
    via: { padre: "agreement", columna: "agreement_id" },
    orden: "linked_at, agreement_id",
  },
  {
    tabla: "funding_application_item",
    sirve: true,
    via: { padre: "funding_application", columna: "application_id" },
    orden: "application_id, id",
  },
  {
    tabla: "funding_prescreen_criterion",
    sirve: true,
    via: { padre: "funding_prescreen", columna: "prescreen_id" },
    orden: "prescreen_id, id",
  },
  // #314 grupo 2 · interina I-30. Las postulaciones a las prácticas que ofrece
  // esta organización: la fila es suya en la decisión (estado, sello, motivo de
  // descarte), pero quién es la persona, quién la registró y lo que escribió
  // son de la organización postulante. Esas tres columnas van vacías (null)
  // en las filas que registró otra organización; en las que registró ésta
  // (sus propias postulantes a su propia práctica) van enteras.
  {
    tabla: "internship_application",
    sirve: true,
    via: { padre: "internship_opportunity", columna: "opportunity_id" },
    orden: "created_at, id",
    sinColumnas: [
      {
        columna: "applicant_person_id",
        soloCuando: (o) =>
          `${o}.applicant_organization_id IS DISTINCT FROM ` +
          `(SELECT op.organization_id FROM internship_opportunity op WHERE op.id = ${o}.opportunity_id)`,
        motivo:
          "Postulación que registró OTRA organización (la postulante) a una práctica que " +
          "ofrece ésta (#314 grupo 2, interina I-30): el identificador de la persona que " +
          "postula es un dato personal de alguien de otra organización, y la copia de ésta no " +
          "es por donde sale. Va vacío (null) sólo en las filas de otra organización postulante",
      },
      {
        columna: "registered_by",
        soloCuando: (o) =>
          `${o}.applicant_organization_id IS DISTINCT FROM ` +
          `(SELECT op.organization_id FROM internship_opportunity op WHERE op.id = ${o}.opportunity_id)`,
        motivo:
          "Postulación que registró OTRA organización (la postulante) a una práctica que " +
          "ofrece ésta (#314 grupo 2, interina I-30): la identidad de quien la registró es de una " +
          "persona de otra organización. Va vacía (null) sólo en esas filas",
      },
      {
        columna: "motivation",
        soloCuando: (o) =>
          `${o}.applicant_organization_id IS DISTINCT FROM ` +
          `(SELECT op.organization_id FROM internship_opportunity op WHERE op.id = ${o}.opportunity_id)`,
        motivo:
          "Postulación que registró OTRA organización (la postulante) a una práctica que " +
          "ofrece ésta (#314 grupo 2, interina I-30): la motivación la escribió la organización " +
          "postulante sobre su persona y puede llevar datos personales. Va vacía (null) sólo en " +
          "esas filas; el estado, el sello y el motivo de descarte, que son de ésta, salen enteros",
      },
    ],
  },
  {
    tabla: "internship_assignment",
    sirve: true,
    via: { padre: "membership", columna: "tutor_membership_id" },
    orden: "created_at, id",
  },
  {
    tabla: "internship_requirement",
    sirve: true,
    via: { padre: "internship_opportunity", columna: "opportunity_id" },
    orden: "opportunity_id, id",
  },
  {
    // author_organization_id (no organization_id): cuelga de la plantilla de la univ.
    tabla: "internship_report",
    sirve: true,
    via: { padre: "internship_report_template", columna: "template_id" },
    orden: "created_at, id",
  },
  {
    tabla: "internship_report_score",
    sirve: true,
    via: { padre: "internship_rubric_criterion", columna: "criterion_id" },
    orden: "report_id, criterion_id",
  },
  {
    tabla: "knowledge_lesson",
    sirve: true,
    via: { padre: "knowledge_asset", columna: "asset_id" },
    orden: "recorded_at, id",
  },
  {
    tabla: "meeting_minutes",
    sirve: true,
    via: { padre: "meeting", columna: "meeting_id" },
    orden: "meeting_id, version",
  },
  {
    tabla: "meeting_participant",
    sirve: true,
    via: { padre: "meeting", columna: "meeting_id" },
    orden: "added_at, id",
  },
  {
    tabla: "project_member",
    sirve: true,
    via: { padre: "project", columna: "project_id" },
    orden: "added_at, project_id",
  },
  {
    tabla: "training_gap_cluster_member",
    sirve: true,
    via: { padre: "training_gap_cluster", columna: "cluster_id" },
    orden: "added_at, cluster_id",
  },
  {
    tabla: "training_offer_gap",
    sirve: true,
    via: { padre: "training_offer", columna: "offer_id" },
    orden: "linked_at, offer_id",
  },
  {
    tabla: "canal_carga_fila",
    sirve: false,
    motivo:
      "Papel de trabajo de quien valida: la fila cruda del archivo, incluidas " +
      "las rechazadas. La necesidad que sí nació ya sale en need. Exportar " +
      "`columnas` duplicaría ese contacto y se llevaría filas que nunca " +
      "fueron una necesidad.",
  },
  {
    tabla: "internship_framework",
    sirve: false,
    motivo:
      "Marco bilateral univ↔empresa (#478): no cuelga de un solo organization_id " +
      "(tiene universidad y empresa). Qué lado se lleva el marco al portar aún no " +
      "está decidido; no se exporta en silencio.",
  },
];

/**
 * Las columnas excluidas, aplanadas con su tabla — para declararlas y probarlas.
 * Las del primer nivel y las de las colgadas (desde #314 g2): por eso va
 * después de las dos listas.
 */
export const COLUMNAS_EXCLUIDAS: readonly (ColumnaExcluida & { tabla: string })[] = [
  ...INVENTARIO_ORGANIZACION.flatMap((e) =>
    e.sirve && e.sinColumnas ? e.sinColumnas.map((c) => ({ tabla: e.tabla, ...c })) : [],
  ),
  ...INVENTARIO_COLGADAS.flatMap((e) =>
    e.sirve && e.sinColumnas ? e.sinColumnas.map((c) => ({ tabla: e.tabla, ...c })) : [],
  ),
];

/** Las colgadas que se sirven, en orden. */
export const COLGADAS_SERVIDAS: readonly TablaColgada[] = INVENTARIO_COLGADAS.filter(
  (e): e is TablaColgada => e.sirve,
);

/** Las colgadas que no salen, con su motivo. */
export const COLGADAS_OMITIDAS: readonly ColgadaOmitida[] = INVENTARIO_COLGADAS.filter(
  (e): e is ColgadaOmitida => !e.sirve,
);
