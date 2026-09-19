/**
 * Incidentes de seguridad — VT-SEC-IR-001 (P0).
 *
 * «Registrar incidentes de seguridad relevantes con alcance, impacto, acciones
 * y cierre». El motor impone lo que no puede faltar (migración 0043); aquí se
 * traduce a mensajes que se entienden y se decide lo poco que no es del motor.
 *
 * Va en el módulo de auditoría y no en uno propio porque es lo mismo que hace:
 * dejar constancia de algo que pasó, para que se pueda mirar después. La
 * diferencia es quién escribe —aquí una persona, allí el producto— y que esto
 * no es de un tenant, sino de la plataforma.
 */
import { DomainError, ErrorCodes, type RequestContext } from "@vt/contracts";
import type { Tx } from "@vt/auth";

type Fila = Record<string, unknown>;
const filas = (r: unknown): Fila[] => (Array.isArray(r) ? (r as Fila[]) : []);

export const SEVERIDADES = ["baja", "media", "alta", "critica"] as const;
export const ESTADOS = ["abierto", "contenido", "cerrado"] as const;

/**
 * Qué se decidió sobre notificar el incidente (Ley 21.719, migración 0059).
 *
 * El sistema NO decide si hay que notificar --depende de si hubo datos personales,
 * de cuántos, de qué categoría y del riesgo para las personas, y es juicio
 * jurídico: P-04--. Sólo registra la decisión de alguien, y hace cumplir una cosa
 * que no necesita abogado: que no se pueda CERRAR sin haberla tomado.
 */
export const DECISIONES = ["pendiente", "no_corresponde", "notificada"] as const;

/** El mismo listón que la nota de cierre: un motivo de tres palabras no es un motivo. */
const MINIMO_MOTIVO = 20;

/** El mismo mínimo que el CHECK de la 0043, para poder decir cuál falta. */
const MINIMO = 8;
const MINIMO_CIERRE = 20;

export interface IncidenteInput {
  detectedAt?: string;
  severity?: string;
  title?: string;
  scope?: string;
  impact?: string;
  actions?: string;
  affectedOrganizations?: string[];
}

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

const texto = (valor: unknown) => String(valor ?? "").trim();

/**
 * El RAISE del trigger trae su mensaje ya escrito para leerse. Sin traducirlo
 * salía como 500 «Error interno del servidor», que es mentira: la petición
 * estaba mal, no el servidor.
 *
 * La condición mira que NO haya `constraint`, y eso es lo que separa los dos
 * casos: un CHECK violado trae el nombre de la restricción y su texto es SQL
 * crudo que no puede salir de aquí; un RAISE EXCEPTION no trae ninguno y su
 * texto lo escribió una persona para que alguien lo lea. Medido: el trigger de
 * la 0043 usa `ERRCODE = 'check_violation'`, o sea 23514 y no P0001, así que
 * mirar sólo el código no bastaba.
 */
/**
 * Los CHECK con NOMBRE, traducidos a algo que se pueda arreglar.
 *
 * El traductor de abajo sólo cubría errores SIN `constraint`, así que un CHECK
 * nombrado salía como «Error interno del servidor». Medido al añadir los de la
 * migración 0059: cerrar un incidente sin decidir la notificación devolvía 500, y
 * desde una pantalla eso se lee como «el producto está roto» en vez de «te falta
 * un paso».
 *
 * La regla la impone el MOTOR y estos mensajes no la repiten: la explican. Si
 * alguien llama por otra puerta, el CHECK sigue ahí.
 */
const MENSAJE_POR_CHECK: Record<string, string> = {
  incidente_notificacion_resuelta:
    "No se puede cerrar un incidente sin decidir antes si había que notificarlo a la Agencia. Se puede decidir que no corresponde —queda anotado con su motivo—, pero no se puede cerrar sin mirarlo.",
  incidente_decision_con_respaldo:
    "La decisión necesita respaldo: si se notificó, la fecha en que se avisó; si no corresponde, el motivo.",
  incidente_decision_conocida:
    "Esa decisión no está en el catálogo: pendiente, no_corresponde o notificada.",
};

const conTraduccion = async <T>(fn: () => Promise<T>): Promise<T> => {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof DomainError) throw error;
    const e = error as { code?: string; message?: string; constraint?: string };
    const explicado = e?.constraint ? MENSAJE_POR_CHECK[e.constraint] : undefined;
    if (explicado) throw new DomainError(ErrorCodes.VALIDATION_FAILED, explicado);
    if (!e?.constraint && e?.message && (e.code === "P0001" || e.code === "23514")) {
      throw new DomainError(ErrorCodes.CONFLICT, e.message);
    }
    throw error;
  }
};

export const registrarIncidente = async (
  tx: Tx,
  ctx: RequestContext,
  input: IncidenteInput,
): Promise<Fila> => {
  const severidad = texto(input.severity);
  if (!(SEVERIDADES as readonly string[]).includes(severidad)) {
    validacion(`La severidad debe ser una de: ${SEVERIDADES.join(", ")}.`);
  }

  // Los cuatro que el requisito nombra, uno por uno y con su nombre. El CHECK
  // los impide todos juntos y no distingue cuál falta; desde una pantalla, «uno
  // de los cuatro campos es muy corto» no sirve para arreglarlo.
  const campos: [keyof IncidenteInput, string][] = [
    ["title", "el título"],
    ["scope", "el alcance: a qué sistemas y datos llegó"],
    ["impact", "el impacto: qué pudo verse o cambiarse"],
    ["actions", "las acciones tomadas"],
  ];
  for (const [clave, nombre] of campos) {
    if (texto(input[clave]).length < MINIMO) {
      validacion(`Falta ${nombre}, con al menos ${MINIMO} caracteres.`);
    }
  }

  /*
   * Sin fecha, la pone la BASE y no Node, y no es un detalle.
   *
   * `created_at` vale `now()`, que en PostgreSQL es el instante en que empezó
   * la TRANSACCIÓN. Un `new Date()` de Node se toma después, así que
   * «detectado ahora» salía posterior a «registrado ahora» y el CHECK
   * `incidente_detectado_antes_de_registrarse` lo rechazaba. Medido: cuatro
   * pruebas en 500 por dos relojes que se creían el mismo.
   */
  const detectado = texto(input.detectedAt);
  let cuando: string | null = null;
  if (detectado !== "") {
    const fecha = new Date(detectado);
    if (Number.isNaN(fecha.getTime())) validacion("La fecha de detección no es una fecha.");
    if (fecha.getTime() > Date.now()) {
      validacion("La detección no puede ser futura: es cuándo se detectó, no cuándo se teme que pase.");
    }
    cuando = fecha.toISOString();
  }

  return filas(
    await tx.query(
      `INSERT INTO security_incident
         (detected_at, severity, title, scope, impact, actions,
          affected_organizations, reported_by)
       VALUES (COALESCE($1::timestamptz, now()), $2, $3, $4, $5, $6, $7::uuid[], $8)
       RETURNING *`,
      [
        cuando,
        severidad,
        texto(input.title),
        texto(input.scope),
        texto(input.impact),
        texto(input.actions),
        input.affectedOrganizations ?? [],
        ctx.identityId,
      ],
    ),
  )[0]!;
};

export const listarIncidentes = async (tx: Tx): Promise<Fila[]> =>
  filas(
    await tx.query(
      `SELECT * FROM security_incident ORDER BY detected_at DESC, created_at DESC`,
    ),
  );

/**
 * Cambia el estado. Cerrar exige nota; el motor lo impone y aquí se dice cuál
 * de las dos cosas falta. Y un incidente cerrado no se toca: eso lo impide el
 * trigger, y este servicio no lo repite —repetirlo daría a entender que la
 * regla vive aquí, y quien la esquive llamando por otra puerta se la salta—.
 */
/**
 * Registra qué se decidió sobre notificar, y con qué respaldo.
 *
 * Los tres controles los impone el MOTOR (migración 0059) y aquí se traducen a
 * mensajes que dicen cuál falta: un CHECK violado llega como «error interno del
 * servidor» y quien rellena el formulario concluye que el producto está roto en
 * vez de que le falta el motivo.
 *
 * No se repite la regla de «cerrado no se toca»: eso lo impide el trigger, y
 * repetirlo aquí daría a entender que la regla vive en este servicio --y quien la
 * esquive llamando por otra puerta se la saltaría--.
 */
export const decidirNotificacion = async (
  tx: Tx,
  id: string,
  decision: string,
  motivo: string,
  notificadaEn: string | null,
): Promise<Fila> => {
  if (!(DECISIONES as readonly string[]).includes(decision)) {
    validacion(`La decisión debe ser una de: ${DECISIONES.join(", ")}.`);
  }
  const limpio = texto(motivo);
  if (decision === "no_corresponde" && limpio.length < MINIMO_MOTIVO) {
    validacion(
      `Decir que no corresponde notificar exige un motivo de al menos ${MINIMO_MOTIVO} ` +
        `caracteres: «no corresponde» sin motivo es indistinguible de «nadie lo miró».`,
    );
  }
  if (decision === "notificada" && !notificadaEn) {
    validacion(
      "Decir que se notificó exige la fecha en que se avisó a la Agencia: sin ella no " +
        "se puede demostrar nada.",
    );
  }

  const resultado = filas(
    await conTraduccion(() =>
      tx.query(
        `UPDATE security_incident
            SET decision_de_notificar  = $2,
                motivo_de_la_decision  = CASE WHEN $3 = '' THEN NULL ELSE $3 END,
                notificada_agencia_en  = $4::timestamptz
          WHERE id = $1
        RETURNING *`,
        [id, decision, limpio, notificadaEn],
      ),
    ),
  )[0];

  if (!resultado) {
    throw new DomainError(ErrorCodes.NOT_FOUND, "Ese incidente no existe.");
  }
  return resultado;
};

export const cambiarEstado = async (
  tx: Tx,
  id: string,
  estado: string,
  nota: string,
): Promise<Fila> => {
  if (!(ESTADOS as readonly string[]).includes(estado)) {
    validacion(`El estado debe ser uno de: ${ESTADOS.join(", ")}.`);
  }

  const limpia = texto(nota);
  if (estado === "cerrado" && limpia.length < MINIMO_CIERRE) {
    validacion(
      `Cerrar un incidente exige una nota de al menos ${MINIMO_CIERRE} caracteres que diga cómo terminó.`,
    );
  }

  const resultado = filas(
    await conTraduccion(() =>
      tx.query(
      `UPDATE security_incident
          SET status = $2,
              closed_at    = CASE WHEN $2 = 'cerrado' THEN now() ELSE NULL END,
              closure_note = CASE WHEN $2 = 'cerrado' THEN $3 ELSE NULL END
        WHERE id = $1
      RETURNING *`,
      [id, estado, limpia],
      ),
    ),
  )[0];

  if (!resultado) {
    throw new DomainError(ErrorCodes.NOT_FOUND, "Ese incidente no existe.");
  }
  return resultado;
};
