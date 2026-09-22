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

/** Una tabla que sale en la exportación de la organización. */
export interface TablaServida {
  tabla: string;
  sirve: true;
  /** Cómo se ordena, para que dos exportaciones seguidas sean comparables. */
  orden: string;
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
  { tabla: "collaboration_invitation", sirve: true, orden: "created_at, id" },
  { tabla: "deliverable", sirve: true, orden: "created_at, id" },
  { tabla: "field_origin", sirve: true, orden: "subject_type, subject_id, field" },
  // La FICHA de cada documento: nombre, tipo, tamaño, quién y cuándo. Los bytes
  // NO viajan en esta exportación, y eso se declara en la respuesta: prometer
  // «tus documentos» y entregar una lista de nombres sería peor que decir que
  // faltan.
  { tabla: "file_asset", sirve: true, orden: "created_at, id" },
  { tabla: "funding_application", sirve: true, orden: "created_at, id" },
  {
    tabla: "funding_application_party",
    sirve: true,
    orden: "funding_application_id, organization_id",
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
  { tabla: "indicator_measurement", sirve: true, orden: "measured_on, id" },
  { tabla: "internship_opportunity", sirve: true, orden: "created_at, id" },
  { tabla: "knowledge_asset", sirve: true, orden: "created_at, id" },
  { tabla: "match_candidate", sirve: true, orden: "created_at, id" },
  { tabla: "meeting", sirve: true, orden: "created_at, id" },
  { tabla: "meeting_agreement", sirve: true, orden: "meeting_id, id" },
  // Quién pertenece a la organización y con qué papel: dato de la organización
  // sobre su gente. Los datos DE cada persona los sirve su propio derecho de
  // acceso, que es otra ruta y otro permiso.
  { tabla: "membership", sirve: true, orden: "created_at, id" },
  { tabla: "membership_pendiente", sirve: true, orden: "id" },
  { tabla: "membership_substitution", sirve: true, orden: "id" },
  { tabla: "milestone", sirve: true, orden: "created_at, id" },
  { tabla: "need", sirve: true, orden: "created_at, id" },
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
