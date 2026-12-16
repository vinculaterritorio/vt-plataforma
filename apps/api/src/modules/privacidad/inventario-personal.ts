/**
 * Inventario de datos personales — dónde vive, en el esquema real, el dato de
 * una persona.
 *
 * ─────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * `data/privacidad.md` §1 clasifica NUEVE filas. Medido el 19-09-2026 contra la
 * base reconstruida: el esquema tiene **cincuenta y cinco columnas con llave
 * foránea a una persona** y **veintidós columnas cuyo nombre huele a dato
 * personal**, y §1 no menciona NINGUNA de las ocho que este archivo marca como
 * fuera de alcance automático. Eso no es un descuido del documento: es que un
 * inventario escrito a mano se queda viejo en la siguiente migración, en
 * silencio y sin que nada se ponga rojo.
 *
 * Este archivo es el inventario, y `scripts/check-inventario-personal.mjs` lo
 * confronta contra el esquema VIVO: cada columna que apunte a una persona, y
 * cada columna cuyo nombre encaje con el patrón, tiene que estar clasificada
 * aquí o el control se pone ROJO. El día que alguien añada una tabla con
 * `created_by`, o una columna `email`, la puerta lo dice.
 *
 * ──────────────────────────────────────────── LO QUE ESTE ARCHIVO NO DECIDE
 *
 * NADA legal. No dice si un tratamiento es lícito, ni qué base lo ampara, ni
 * cuánto se conserva, ni qué hay que responderle a quien ejerce un derecho. Eso
 * es P-04 y A4-OI-011 y es de un abogado. `data/privacidad.md` avisa —y el aviso
 * se respeta aquí— que «un mapeo legal hecho por el agente puede dar falsa
 * seguridad». Lo que este archivo aporta es el MAPA: qué columnas hay y cuáles
 * de ellas se pueden alcanzar desde la identidad de quien pregunta.
 *
 * ────────────────────────────────────────────────── EL HALLAZGO QUE IMPORTA
 *
 * Ocho columnas —seis datos distintos; dos son atributos de un correo— guardan
 * datos de una persona que **NO se pueden alcanzar desde
 * ninguna identidad**: el nombre libre de quien asiste a una reunión sin cuenta,
 * el nombre libre de quien se matricula en un curso, el correo de un
 * administrador que todavía no ha entrado, el correo de una solicitud de
 * vinculación sin resolver, el correo de contacto de una organización y el
 * sujeto del contador de límite de peticiones —que es una identidad O UNA IP—.
 *
 * Consecuencia dicha en voz alta: un derecho de acceso ejercido por esas
 * personas NO se puede servir consultando por su identidad, porque no la
 * tienen. Hace falta un procedimiento por nombre o correo, y ese procedimiento
 * no existe. Está contado, no tapado: `alcance: "sin-identidad"`.
 */

/** Qué es la fila respecto de la persona. */
export type ClaseDeDato =
  /** La fila ES sobre la persona: su nombre, su correo, su membresía, su rol. */
  | "titular"
  /** La persona figura como quien hizo algo. El contenido es de la organización. */
  | "actuacion"
  /** Rastro técnico de su uso del sistema: sesiones, eventos de acceso, límites. */
  | "operativo"
  /** El nombre engaña: no hay dato personal. Se declara para que el control calle. */
  | "no-personal";

/** Si se puede llegar a la fila partiendo de quien pregunta. */
export type Alcance =
  /** Desde `vt_identity.id` o `person.id`. Una exportación automática la alcanza. */
  | "por-identidad"
  /** No hay identidad: sólo texto libre o un correo. Requiere procedimiento manual. */
  | "sin-identidad"
  /** No aplica: no es dato personal. */
  | "no-aplica";

export interface EntradaInventario {
  tabla: string;
  columna: string;
  clase: ClaseDeDato;
  alcance: Alcance;
  /** Por qué está en esa clase. Lo lee una persona, no una máquina. */
  porque: string;
}

/**
 * Los nombres de columna que significan «aquí figura quien lo hizo».
 *
 * Es una REGLA y no cincuenta entradas a mano, y la diferencia importa: una
 * tabla nueva con `created_by` cae sola en la clase correcta, pero un nombre
 * NUEVO —`aprobado_por`, digamos— no encaja en ninguna y el control se pone
 * rojo hasta que alguien decida qué es. La regla se estrecha por nombre, no por
 * tabla, que es lo que evita que absorba en silencio algo distinto.
 */
export const COLUMNAS_DE_AUTORIA: readonly string[] = [
  "actor_identity",
  "added_by",
  "author",
  "closed_by",
  "concedida_a",
  "created_by",
  "decided_by",
  "granted_by",
  "invitada_por",
  // 0091: quién escribió por última vez el contenido de una capacidad (#344).
  "last_edited_by",
  "performed_by",
  "published_by",
  "recorded_by",
  "registered_by",
  // 0076: quién dejó un otorgamiento de plataforma pendiente (#295, H-295-01).
  "registrada_por",
  "reported_by",
  "requested_by",
  "resolved_by",
  // 0126: quién resolvió una fila candidata de la carga del canal.
  "resuelta_por",
  // 0089: qué persona registró la respuesta a una invitación de colaboración
  // (#343, concilio del 13-10-2026). El API no la publica: a las dos partes
  // sólo les dice de qué LADO vino la respuesta.
  "responded_by",
  "reviewed_by",
  // 0112: quién revocó una relación de observación del gobierno regional
  // (#355, I-29). Es la identidad de la administración de la plataforma que
  // lo hizo, como `granted_by` en la misma tabla.
  "revoked_by",
  "selected_by",
  // 0125: quién subió el lote del canal territorial.
  "subida_por",
  "sent_by",
  "shortlisted_by",
  "signed_by",
  // 0134 (M07 B3): quién acusó recibo del informe de práctica.
  "received_by",
  "uploaded_by",
  // 0137 (#477): quién actualizó la fila única de políticas de prácticas.
  "updated_by",
  "validated_by",
  "verified_by",
];

/**
 * El patrón con el que el control busca datos personales que NO tienen llave
 * foránea. Vive aquí y no en el guion porque es parte de la declaración: si se
 * estrecha, se estrecha a la vista de todos.
 */
export const PATRON_COLUMNA_PERSONAL =
  /email|nombre|full_name|label|rut|subject$|telefono|phone|direccion|address/i;

export const INVENTARIO: readonly EntradaInventario[] = [
  // ─────────────────────────────────────────── La persona y su identidad
  {
    tabla: "person",
    columna: "full_name",
    clase: "titular",
    alcance: "por-identidad",
    porque: "El nombre. CL-2 en data/privacidad.md §1.",
  },
  {
    tabla: "vt_identity",
    columna: "person_id",
    clase: "titular",
    alcance: "por-identidad",
    porque: "Une la identidad de la plataforma con la persona.",
  },
  {
    tabla: "authentication_identity",
    columna: "vt_identity_id",
    clase: "titular",
    alcance: "por-identidad",
    porque: "Sus credenciales federadas.",
  },
  {
    tabla: "authentication_identity",
    columna: "email",
    clase: "titular",
    alcance: "por-identidad",
    porque: "Correo con el que entra. CL-2 en §1.",
  },
  {
    tabla: "authentication_identity",
    columna: "email_verified",
    clase: "titular",
    alcance: "por-identidad",
    porque: "Atributo de su correo.",
  },
  {
    tabla: "authentication_identity",
    columna: "subject",
    clase: "titular",
    alcance: "por-identidad",
    porque: "Seudónimo del proveedor de identidad. CL-2 en §1: no exponer en logs.",
  },

  // ──────────────────────────────── Su sitio en las organizaciones y sus roles
  {
    tabla: "membership",
    columna: "vt_identity_id",
    clase: "titular",
    alcance: "por-identidad",
    porque: "Revela afiliación laboral. CL-1/CL-2 en §1.",
  },
  {
    tabla: "role_grant",
    columna: "vt_identity_id",
    clase: "titular",
    alcance: "por-identidad",
    porque: "Qué se le permite hacer y desde cuándo.",
  },
  {
    tabla: "platform_admin",
    columna: "vt_identity_id",
    clase: "titular",
    alcance: "por-identidad",
    porque: "Que administra la plataforma es un dato sobre ella.",
  },
  {
    tabla: "capability",
    columna: "subject_person_id",
    clase: "titular",
    alcance: "por-identidad",
    porque: "Una capacidad DE la persona: lo que se declara que sabe hacer.",
  },
  {
    tabla: "training_enrollment",
    columna: "person_id",
    clase: "titular",
    alcance: "por-identidad",
    porque: "Su matrícula en una formación, cuando hay cuenta detrás.",
  },
  {
    tabla: "internship_application",
    columna: "applicant_person_id",
    clase: "titular",
    alcance: "por-identidad",
    porque: "Su postulación a una práctica.",
  },
  {
    tabla: "student_enrollment",
    columna: "person_id",
    clase: "titular",
    alcance: "por-identidad",
    porque: "Su inscripción universitaria para prácticas (B2 · D19).",
  },
  {
    tabla: "student_enrollment",
    columna: "consent_recorded_by",
    clase: "actuacion",
    alcance: "por-identidad",
    porque: "Quién selló el consentimiento de la inscripción (gestor institucional).",
  },
  {
    tabla: "identity_link_request",
    columna: "candidate_vt_identity_id",
    clase: "titular",
    alcance: "por-identidad",
    porque: "Solicitud de vinculación que ya apunta a una identidad.",
  },

  // ───────────────────────────────────────────────── Rastro técnico de su uso
  {
    tabla: "session",
    columna: "vt_identity_id",
    clase: "operativo",
    alcance: "por-identidad",
    porque: "Sesión vigente: cuándo entró y qué contexto tenía.",
  },
  {
    tabla: "vt_session",
    columna: "vt_identity_id",
    clase: "operativo",
    alcance: "por-identidad",
    porque: "Sesión durable, con caducidad y revocación.",
  },
  {
    tabla: "auth_event",
    columna: "vt_identity_id",
    clase: "operativo",
    alcance: "por-identidad",
    porque:
      "Cada intento de acceso, con su resultado; y los actos de plataforma sin organización " +
      "(otorgar la administración, firmar un indicador: 0076, 0114).",
  },

  {
    tabla: "privacy_request",
    columna: "vt_identity_id",
    clase: "titular",
    alcance: "por-identidad",
    porque:
      "Las solicitudes de derechos que ESTA persona presentó. Que ejerciera un " +
      "derecho es un dato sobre ella, y la ley obliga a poder demostrarlo (0058).",
  },

  // ──────────────────────────── Datos personales SIN identidad que los alcance
  {
    tabla: "training_enrollment",
    columna: "person_label",
    clase: "titular",
    alcance: "sin-identidad",
    porque:
      "NOMBRE EN TEXTO LIBRE de quien se matricula, y la migración 0021 lo eligió " +
      "a propósito: «hoy no existe el rol de estudiante». Es el nombre de una " +
      "persona que puede no tener cuenta, así que ninguna consulta por identidad " +
      "lo encuentra. No aparece en data/privacidad.md §1.",
  },
  {
    tabla: "meeting_participant",
    columna: "external_label",
    clase: "titular",
    alcance: "sin-identidad",
    porque:
      "NOMBRE EN TEXTO LIBRE de quien asiste a una reunión sin ser miembro. El " +
      "CHECK `meeting_participant_identificado` GARANTIZA que existe: exige " +
      "`external_label` cuando no hay `membership_id`. No aparece en §1.",
  },
  {
    tabla: "membership_pendiente",
    columna: "email",
    clase: "titular",
    alcance: "sin-identidad",
    porque:
      "Correo de la persona a la que una organización invita y que todavía no ha " +
      "entrado: dato personal guardado ANTES de que exista su fila en `person`, y " +
      "escrito por un tercero. Se borra al retirar la invitación; la ya concedida " +
      "queda como constancia de quién dio el acceso. No aparece en §1.",
  },
  {
    tabla: "platform_admin_pendiente",
    columna: "email",
    clase: "titular",
    alcance: "sin-identidad",
    porque:
      "Correo de quien va a administrar la plataforma y todavía no ha entrado: " +
      "dato personal guardado ANTES de que exista su fila en `person`. No aparece en §1.",
  },
  {
    tabla: "identity_link_request",
    columna: "email",
    clase: "titular",
    alcance: "sin-identidad",
    porque:
      "Correo de la solicitud. `candidate_vt_identity_id` admite NULL, así que " +
      "puede no haber identidad a la que colgarlo. No aparece en §1.",
  },
  {
    tabla: "identity_link_request",
    columna: "email_verified",
    clase: "titular",
    alcance: "sin-identidad",
    porque: "Atributo del correo anterior; hereda su alcance.",
  },
  {
    tabla: "identity_link_request",
    columna: "subject",
    clase: "titular",
    alcance: "sin-identidad",
    porque: "Seudónimo del proveedor, con la misma posibilidad de no tener identidad.",
  },
  {
    tabla: "organization",
    columna: "email",
    clase: "titular",
    alcance: "sin-identidad",
    porque:
      "Correo de contacto de la organización. §1 dice que los datos de personas " +
      "jurídicas quedan en general fuera, pero un correo de contacto suele ser el " +
      "de una persona natural —y en una empresa unipersonal lo es siempre—. " +
      "Clasificado como personal a propósito: equivocarse hacia dentro cuesta un " +
      "control ruidoso; equivocarse hacia fuera cuesta un dato sin cubrir.",
  },
  {
    tabla: "privacy_request",
    columna: "nombre_o_correo_declarado",
    clase: "titular",
    alcance: "sin-identidad",
    porque:
      "Lo que dijo ser quien pidió sus datos sin tener cuenta. Es el caso que la " +
      "migración 0058 tuvo que resolver: hay ocho columnas con nombres y correos " +
      "de personas sin identidad, así que sus solicitudes tampoco la tienen.",
  },
  {
    tabla: "rate_limit_counter",
    columna: "subject",
    clase: "operativo",
    alcance: "sin-identidad",
    porque:
      "Guarda la IDENTIDAD cuando hay sesión y la DIRECCIÓN IP cuando no " +
      "(limite-de-peticiones.middleware.ts). Una IP es dato personal y aquí no " +
      "hay columna que diga cuál de las dos cosas es. No aparece en §1.",
  },

  // ──────────────────────────────── El nombre engaña: no hay dato personal
  {
    tabla: "capability_taxonomy",
    columna: "label",
    clase: "no-personal",
    alcance: "no-aplica",
    porque: "Etiqueta de una taxonomía de capacidades. No hay persona.",
  },
  {
    tabla: "comuna",
    columna: "nombre",
    clase: "no-personal",
    alcance: "no-aplica",
    porque: "Topónimo del catálogo territorial del Estado.",
  },
  {
    tabla: "region",
    columna: "nombre",
    clase: "no-personal",
    alcance: "no-aplica",
    porque: "Topónimo del catálogo territorial del Estado.",
  },
  {
    tabla: "region",
    columna: "nombre_corto",
    clase: "no-personal",
    alcance: "no-aplica",
    porque: "El mismo topónimo, en su forma corta.",
  },
  {
    tabla: "funding_application_item",
    columna: "label",
    clase: "no-personal",
    alcance: "no-aplica",
    porque: "Nombre de una partida del presupuesto postulado.",
  },
  {
    tabla: "funding_prescreen_criterion",
    columna: "label",
    clase: "no-personal",
    alcance: "no-aplica",
    porque: "Enunciado de un criterio de preselección.",
  },
  {
    tabla: "indicator_definition",
    columna: "window_label",
    clase: "no-personal",
    alcance: "no-aplica",
    porque: "Nombre de la ventana temporal de un indicador («2026-S1»).",
  },
  {
    tabla: "internship_requirement",
    columna: "label",
    clase: "no-personal",
    alcance: "no-aplica",
    porque: "Requisito de una oferta de práctica.",
  },
  {
    tabla: "internship_rubric_criterion",
    columna: "label",
    clase: "no-personal",
    alcance: "no-aplica",
    porque: "Etiqueta del criterio de rúbrica de una plantilla de informe (M07 B3).",
  },
  {
    tabla: "internship_report",
    columna: "period_label",
    clase: "no-personal",
    alcance: "no-aplica",
    porque: "Rótulo del periodo del informe (p. ej. «final»), no un dato de persona.",
  },
  {
    tabla: "training_gap",
    columna: "scope_label",
    clase: "no-personal",
    alcance: "no-aplica",
    porque: "Alcance de una brecha formativa: un territorio o un sector.",
  },
  {
    tabla: "schema_migration",
    columna: "nombre",
    clase: "no-personal",
    alcance: "no-aplica",
    porque: "Nombre del archivo de una migración.",
  },
  {
    tabla: "need",
    columna: "contact_email",
    clase: "titular",
    alcance: "sin-identidad",
    porque:
      "Correo de contacto que escribe quien registra la necesidad del canal. " +
      "Es texto, no una identidad: no se alcanza desde person ni vt_identity.",
  },
  {
    tabla: "need",
    columna: "locality_label",
    clase: "no-personal",
    alcance: "no-aplica",
    porque: "Nombre del lugar dentro de la comuna (un sector o una localidad), no de una persona.",
  },
];

/** Las entradas que una exportación automática por identidad SÍ puede servir. */
export const ALCANZABLES_POR_IDENTIDAD = INVENTARIO.filter(
  (e) => e.alcance === "por-identidad",
);

/**
 * Las que no. Su tamaño es el número que hay que poder decir en voz alta cuando
 * alguien pregunte si el derecho de acceso está cubierto, y no se escribe aquí a
 * mano a propósito: un número en un comentario se pudre solo. El que manda es el
 * que imprime `check-inventario-personal.mjs` al correr.
 */
export const FUERA_DE_ALCANCE_AUTOMATICO = INVENTARIO.filter(
  (e) => e.alcance === "sin-identidad",
);
