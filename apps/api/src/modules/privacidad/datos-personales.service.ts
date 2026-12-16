/**
 * Lo que el sistema sabe de UNA persona, reunido para entregárselo a ella.
 *
 * ───────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * La Ley 21.719 reconoce a cada persona el derecho de acceder a sus datos y de
 * obtenerlos en un formato estructurado (lo que se suele llamar ARCOP). Antes de
 * este archivo el producto
 * tenía DOS exportaciones —`/exports/needs.csv` y `/exports/challenges.csv`— y
 * las dos son del catálogo de una ORGANIZACIÓN. Ninguna respondía «¿qué tienes
 * sobre mí?». Medido: `grep -r "arcop|portabilid|retenc|derecho.*titular"` sobre
 * `apps/api/src` devolvía CERO.
 *
 * ──────────────────────────────────────── POR QUÉ LAS COLUMNAS NO SE ELIGEN AQUÍ
 *
 * Salen de `inventario-personal.ts`, y no de una lista escrita en este archivo, y
 * la diferencia es la que hay entre un mapa y una copia del mapa. El inventario
 * está atado al esquema VIVO por `scripts/check-inventario-personal.mjs`: una
 * columna nueva con datos de una persona pone la puerta roja. Y `COLUMNAS_SERVIDAS`
 * está atado al inventario por `datos-personales.test.ts`: si el inventario
 * clasifica algo como alcanzable por identidad y esta exportación no lo sirve, la
 * suite se pone roja.
 *
 * Esa cadena es el punto entero. Sin ella, dentro de seis meses el esquema tendría
 * columnas que este archivo no conoce y nadie se enteraría hasta que alguien
 * ejerciera su derecho.
 *
 * ────────────────────────────────────────────────────── LO QUE NO SALE, Y POR QUÉ
 *
 * · **Credenciales vivas.** `session.sid` y `vt_session.sid_hash` NO se
 *   devuelven. Son la llave de la sesión, no un dato sobre la persona: quien
 *   interceptara la exportación entraría con ella. Se devuelve CUÁNDO empezó cada
 *   sesión y cuándo caduca, que es lo que informa.
 *
 * · **El contenido de las organizaciones.** Que esta persona creara una
 *   necesidad es un dato sobre ella; el texto de la necesidad es de la
 *   institución. `data/privacidad.md` §2, regla 4 lo dice sin ambigüedad: «scope
 *   por cliente, jamás datos de otras organizaciones». Así que las columnas de autoría se
 *   NOMBRAN en `pendientes` y no se vuelcan. Si deben volcarse, y con qué
 *   alcance, es P-04 y es de un abogado.
 *
 * · **Lo que no se alcanza desde una identidad.** Ocho columnas guardan el
 *   nombre o el correo de personas que pueden no tener cuenta —el asistente
 *   externo a una reunión, quien se matricula en un curso—. No hay consulta por
 *   identidad que las encuentre. Van también en `pendientes`, contadas y con
 *   nombre, porque el silencio ahí sería la peor respuesta posible.
 *
 * ────────────────────────────────────────────────────────── SOBRE RLS Y EL ALCANCE
 *
 * Cuatro tablas del titular llevan RLS por organización: `capability`,
 * `training_enrollment`, `internship_application` y `student_enrollment`. Se
 * leen UNA VEZ POR CADA ORGANIZACIÓN EN LA QUE LA PERSONA TIENE MEMBRESÍA,
 * fijando el contexto con `withTenantContext`, en vez de esquivar la política.
 *
 * Y eso tiene una consecuencia que se declara en la respuesta y no se esconde:
 * si a la persona le revocaron la membresía en una institución, sus datos allí
 * quedan FUERA de esta exportación. El derecho de acceso no caduca con una
 * membresía, así que esto es un hueco real —`alcanceLimitadoA`— y no una
 * decisión cerrada.
 *
 * ──────────────────────────────────────────────────────────────── NADA LEGAL AQUÍ
 *
 * Este archivo no dice que se cumpla la ley. Reúne y entrega; el juicio de
 * cumplimiento es de un abogado (P-04), y `data/privacidad.md` avisa por qué
 * importa la distinción: «un mapeo legal hecho por el agente puede dar falsa
 * seguridad».
 */
import type { Tx } from "@vt/auth";
import { withIdentityContext, withTenantContext } from "@vt/auth";
import type { RequestContext } from "@vt/contracts";
import { INVENTARIO, COLUMNAS_DE_AUTORIA } from "./inventario-personal";

const filas = <T>(r: unknown): T[] =>
  Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []);

/**
 * Las columnas que esta exportación sirve de verdad, escritas para que una
 * prueba pueda compararlas con el inventario.
 *
 * No se derivan del inventario en tiempo de ejecución a propósito: si se
 * derivaran, la exportación «cubriría» automáticamente cualquier columna nueva
 * sin que nadie escribiera la consulta, y el hueco sería invisible. Aquí la
 * omisión se paga con una prueba roja.
 */
export const COLUMNAS_SERVIDAS: readonly string[] = [
  "person.full_name",
  "vt_identity.person_id",
  "authentication_identity.vt_identity_id",
  "authentication_identity.email",
  "authentication_identity.email_verified",
  "authentication_identity.subject",
  "membership.vt_identity_id",
  "role_grant.vt_identity_id",
  "platform_admin.vt_identity_id",
  "capability.subject_person_id",
  "training_enrollment.person_id",
  "internship_application.applicant_person_id",
  "student_enrollment.person_id",
  "student_enrollment.consent_recorded_by",
  "identity_link_request.candidate_vt_identity_id",
  "session.vt_identity_id",
  "vt_session.vt_identity_id",
  "auth_event.vt_identity_id",
  "privacy_request.vt_identity_id",
];

/** Tope de filas por sección. Un rastro de acceso puede ser enorme. */
export const TOPE_POR_SECCION = 500;

export interface DatosPersonales {
  generadoEn: string;
  /** La identidad desde la que se pidió. Sirve para que nadie dude de a quién es. */
  identidad: string;
  persona: Record<string, unknown> | null;
  accesos: Record<string, unknown>[];
  membresias: Record<string, unknown>[];
  concesionesDeRol: Record<string, unknown>[];
  administraLaPlataforma: Record<string, unknown>[];
  capacidades: Record<string, unknown>[];
  formacion: Record<string, unknown>[];
  practicas: Record<string, unknown>[];
  /** B2 · D19: inscripciones universitarias de la persona. */
  inscripcionesPractica: Record<string, unknown>[];
  /** Consentimientos que esta identidad selló como gestora. */
  consentimientosRegistrados: Record<string, unknown>[];
  sesiones: Record<string, unknown>[];
  eventosDeAcceso: Record<string, unknown>[];
  solicitudesDeVinculacion: Record<string, unknown>[];
  /** Las veces que esta persona ejercio un derecho, y cuando se le respondio. */
  solicitudesDeDerechos: Record<string, unknown>[];
  /** Las secciones que se cortaron por el tope, por nombre. Nunca en silencio. */
  cortadas: string[];
  /** Las organizaciones en cuyo contexto se pudo leer lo protegido por RLS. */
  alcanceLimitadoA: string[];
  pendientes: {
    /**
     * Los NOMBRES de columna que significan «aquí figuras como quien lo hizo»,
     * en cualquier tabla. Se da la regla y no la lista de columnas porque el
     * inventario las cubre por regla: enumerarlas exigiría consultar el esquema
     * en cada petición, y la lista quedaría vieja entre dos migraciones.
     */
    columnasDeAutoria: string[];
    /** Columnas con datos personales que ninguna identidad alcanza. */
    sinIdentidadQueLasAlcance: string[];
    porque: string;
  };
}

/** Recorta y avisa. Un listado cortado en silencio se lee como completo. */
function recortar<T>(nombre: string, xs: T[], cortadas: string[]): T[] {
  if (xs.length <= TOPE_POR_SECCION) return xs;
  cortadas.push(`${nombre} (${xs.length} filas, se devuelven ${TOPE_POR_SECCION})`);
  return xs.slice(0, TOPE_POR_SECCION);
}

/**
 * Reúne todo lo de una identidad.
 *
 * `identidad` es SIEMPRE el `vt_identity.id` de quien pide, tomado de la sesión
 * y nunca de un parámetro de la petición: una ruta que acepta «de quién» lo dice
 * es una ruta por la que cualquiera se lleva los datos de otro.
 */
export async function reunirDatosPersonales(tx: Tx, identidad: string): Promise<DatosPersonales> {
  const cortadas: string[] = [];

  const personas = filas<Record<string, unknown>>(
    await tx.query(
      `SELECT p.id, p.full_name, p.created_at, p.deactivated_at
         FROM person p
         JOIN vt_identity i ON i.person_id = p.id
        WHERE i.id = $1`,
      [identidad],
    ),
  );

  /*
   * MÁS DE UNA FILA ES IMPOSIBLE, y por eso se comprueba.
   *
   * `vt_identity.id` es clave primaria: esta consulta devuelve una fila o
   * ninguna. Quedarse con `[0]` sin mirar cuántas vinieron parece inofensivo y no
   * lo es — medido el 19-09-2026: se saboteó el WHERE a `i.id = $1 OR true`, la
   * consulta empezó a devolver a TODAS las personas, y los once tests siguieron
   * en VERDE porque la primera fila resultó ser la correcta por azar del orden.
   * Una fuga que depende del orden de las filas es una fuga que aparece el día
   * que la tabla crece.
   *
   * Así que si vienen dos, se rompe en voz alta en vez de entregar a cualquiera.
   */
  if (personas.length > 1) {
    throw new Error(
      `reunirDatosPersonales: la consulta por identidad devolvio ${personas.length} personas. ` +
        "Es imposible con la clave primaria puesta: hay un filtro roto y NO se entrega nada.",
    );
  }
  const persona = personas[0] ?? null;

  /*
   * Sin fila en `person` no hay nada que reunir, y eso NO es un error: puede ser
   * una identidad recién creada. Se devuelve la estructura vacía y se dice.
   */
  const personaId = persona ? String(persona.id) : null;

  const accesos = filas<Record<string, unknown>>(
    await tx.query(
      `SELECT provider, subject, email, email_verified, linked_at, connection,
              last_authenticated_at
         FROM authentication_identity
        WHERE vt_identity_id = $1
        ORDER BY linked_at`,
      [identidad],
    ),
  );

  /*
   * Las membresías del titular están en VARIAS organizaciones, y la exportación
   * corre con el inquilino de una sola. Desde la 0075 (#263, ADR-077) la
   * autoridad para verlas todas es la identidad: `identidad` es la de la
   * sesión (`ctx.identityId` en el controlador), no un dato del cliente. El
   * GUC queda fijado hasta el final de la transacción: sólo añade las
   * membresías propias, que son justo lo que esta exportación reúne.
   */
  const membresias = filas<Record<string, unknown>>(
    await withIdentityContext(tx, identidad, (t) =>
      t.query(
        `SELECT m.id, m.organization_id, o.legal_name AS organizacion, m.role, m.status,
                m.valid_from, m.valid_until, m.last_used_at
           FROM membership m
           JOIN organization o ON o.id = m.organization_id
          WHERE m.vt_identity_id = $1
          ORDER BY m.valid_from`,
        [identidad],
      ),
    ),
  );

  const concesionesDeRol = filas<Record<string, unknown>>(
    await tx.query(
      `SELECT role, scope_type, scope_id, effect, valid_from, valid_until, status,
              reason, created_at
         FROM role_grant
        WHERE vt_identity_id = $1
        ORDER BY created_at`,
      [identidad],
    ),
  );

  const administraLaPlataforma = filas<Record<string, unknown>>(
    await tx.query(`SELECT granted_at FROM platform_admin WHERE vt_identity_id = $1`, [identidad]),
  );

  /*
   * `sid` NO sale. Es la credencial de la sesión, no información sobre la
   * persona: devolverla convertiría esta exportación en la forma más cómoda de
   * robar una sesión que existe en el producto.
   */
  const sesionesVigentes = filas<Record<string, unknown>>(
    await tx.query(
      `SELECT created_at, expires_at, last_seen_at, organization_id, role
         FROM session
        WHERE vt_identity_id = $1
        ORDER BY created_at DESC`,
      [identidad],
    ),
  );
  const sesionesDurables = filas<Record<string, unknown>>(
    await tx.query(
      `SELECT created_at, last_seen_at, idle_expires_at, absolute_expires_at,
              revoked_at, revoked_reason, connection, organization_id
         FROM vt_session
        WHERE vt_identity_id = $1
        ORDER BY created_at DESC`,
      [identidad],
    ),
  );

  const eventosDeAcceso = filas<Record<string, unknown>>(
    await tx.query(
      `SELECT event_type, connection, outcome_code, occurred_at
         FROM auth_event
        WHERE vt_identity_id = $1
        ORDER BY occurred_at DESC`,
      [identidad],
    ),
  );

  const solicitudesDeVinculacion = filas<Record<string, unknown>>(
    await tx.query(
      `SELECT provider, email, email_verified, reason, status, requested_at, resolved_at
         FROM identity_link_request
        WHERE candidate_vt_identity_id = $1
        ORDER BY requested_at`,
      [identidad],
    ),
  );

  /*
   * Sus propias solicitudes de derechos. Que la exportacion del derecho de acceso
   * incluya las veces que lo ejercio no es recursion tonta: es como una persona
   * comprueba que su solicitud anterior quedo registrada.
   *
   * `responder_antes_de` viaja aunque hoy sea siempre NULL. Que salga vacio es la
   * respuesta honesta a «cuando teniais que contestarme»: nadie ha fijado el plazo.
   */
  const solicitudesDeDerechos = filas<Record<string, unknown>>(
    await tx.query(
      `SELECT derecho, canal, estado, solicitada_en, respondida_en, responder_antes_de
         FROM privacy_request
        WHERE vt_identity_id = $1
        ORDER BY solicitada_en DESC`,
      [identidad],
    ),
  );

  // ─────────────────── Lo que RLS protege: una vuelta por cada organización
  const capacidades: Record<string, unknown>[] = [];
  const formacion: Record<string, unknown>[] = [];
  const practicas: Record<string, unknown>[] = [];
  const inscripcionesPractica: Record<string, unknown>[] = [];
  const consentimientosRegistrados: Record<string, unknown>[] = [];
  const alcanceLimitadoA: string[] = [];

  if (personaId) {
    const organizaciones = [...new Set(membresias.map((m) => String(m.organization_id)))];
    for (const organizationId of organizaciones) {
      alcanceLimitadoA.push(organizationId);
      await withTenantContext(tx, { organizationId } as RequestContext, async (t) => {
        capacidades.push(
          ...filas<Record<string, unknown>>(
            await t.query(
              `SELECT id, organization_id, title, description, validation_status,
                      validated_at, visibility, availability, created_at
                 FROM capability
                WHERE subject_person_id = $1`,
              [personaId],
            ),
          ),
        );
        formacion.push(
          ...filas<Record<string, unknown>>(
            await t.query(
              `SELECT id, organization_id, offer_id, status, completed_on, result,
                      result_note, created_at
                 FROM training_enrollment
                WHERE person_id = $1`,
              [personaId],
            ),
          ),
        );
        practicas.push(
          ...filas<Record<string, unknown>>(
            await t.query(
              `SELECT id, opportunity_id, applicant_organization_id, motivation, status,
                      selected_at, rejected_reason, created_at
                 FROM internship_application
                WHERE applicant_person_id = $1`,
              [personaId],
            ),
          ),
        );
        // B2 · D19: inscripción universitaria de la persona.
        inscripcionesPractica.push(
          ...filas<Record<string, unknown>>(
            await t.query(
              `SELECT id, organization_id, program_id, period, status,
                      consent_recorded_at, created_at
                 FROM student_enrollment
                WHERE person_id = $1`,
              [personaId],
            ),
          ),
        );
        // Quién selló consentimientos (actuación de la identidad exportada).
        consentimientosRegistrados.push(
          ...filas<Record<string, unknown>>(
            await t.query(
              `SELECT id, organization_id, person_id, program_id, period, status,
                      consent_recorded_at
                 FROM student_enrollment
                WHERE consent_recorded_by = $1`,
              [identidad],
            ),
          ),
        );
      });
    }
  }

  const sinIdentidad = INVENTARIO.filter((e) => e.alcance === "sin-identidad");

  return {
    generadoEn: new Date().toISOString(),
    identidad,
    persona,
    accesos: recortar("accesos", accesos, cortadas),
    membresias: recortar("membresias", membresias, cortadas),
    concesionesDeRol: recortar("concesionesDeRol", concesionesDeRol, cortadas),
    administraLaPlataforma,
    capacidades: recortar("capacidades", capacidades, cortadas),
    formacion: recortar("formacion", formacion, cortadas),
    practicas: recortar("practicas", practicas, cortadas),
    inscripcionesPractica: recortar("inscripcionesPractica", inscripcionesPractica, cortadas),
    consentimientosRegistrados: recortar(
      "consentimientosRegistrados",
      consentimientosRegistrados,
      cortadas,
    ),
    sesiones: recortar("sesiones", [...sesionesVigentes, ...sesionesDurables], cortadas),
    eventosDeAcceso: recortar("eventosDeAcceso", eventosDeAcceso, cortadas),
    solicitudesDeVinculacion: recortar(
      "solicitudesDeVinculacion",
      solicitudesDeVinculacion,
      cortadas,
    ),
    solicitudesDeDerechos: recortar("solicitudesDeDerechos", solicitudesDeDerechos, cortadas),
    cortadas,
    alcanceLimitadoA,
    pendientes: {
      columnasDeAutoria: [...COLUMNAS_DE_AUTORIA],
      sinIdentidadQueLasAlcance: sinIdentidad.map((e) => `${e.tabla}.${e.columna}`),
      porque:
        "Donde figuras como autora, el contenido es de la organización (privacidad.md §2.4: " +
        "jamás datos de otras organizaciones). Y las columnas sin identidad guardan " +
        "nombres o correos en texto libre que ninguna consulta por identidad alcanza. " +
        "Qué hacer con ambas es una decisión con validación legal pendiente (P-04).",
    },
  };
}
