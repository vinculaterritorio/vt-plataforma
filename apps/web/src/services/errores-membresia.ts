/**
 * Qué decirle a una persona cuando una operación de membresías falla — #255.
 *
 * CLAUDE.md: «Los errores dicen qué pasó y qué hacer. Nunca stack traces,
 * identificadores internos, nombres de servicio ni códigos sin traducción».
 *
 * Hasta #255 las dos pantallas de membresías pintaban `err.message` tal cual.
 * Con un 500 eso era «Error interno del servidor.», que no dice qué se intentó
 * ni qué hacer, y con un fallo de red o una respuesta que no es JSON era el
 * mensaje del `SyntaxError` del navegador. Medido por QA en #252.
 *
 * Criterio, por familia de respuesta:
 *
 *  · 5xx y respuestas ilegibles: NO se enseña el texto del servidor. Se dice
 *    qué se intentaba, que el resultado no está confirmado y qué hacer.
 *    «No está confirmado» y no «no se cambió nada»: la transacción del API se
 *    deshace si falla, pero un 502 del proxy puede llegar DESPUÉS de que el
 *    cambio entrara. Afirmar que no pasó nada sería inventarlo.
 *  · 400 y 409: el API ya redacta esos mensajes para personas, en castellano
 *    (`admin-memberships.controller.ts`). Se usan, y si no traen qué hacer se
 *    les añade uno.
 *  · 401, 403, 404 y 429: texto propio. Los del API para esos casos son
 *    genéricos o hablan de «contexto» sin decir cómo salir.
 */

export type AccionDeMembresia =
  | 'cargar'
  | 'otorgar'
  | 'revocar'
  | 'reactivar'
  | 'cambiar el rol de'
  | 'sustituir'
  | 'invitar'
  | 'retirar la invitación de';

/** Qué se intentó, dicho como una persona lo diría. */
const QUE_SE_INTENTABA: Record<AccionDeMembresia, string> = {
  cargar: 'No se pudieron cargar las membresías',
  otorgar: 'No se pudo otorgar la membresía',
  revocar: 'No se pudo revocar la membresía',
  reactivar: 'No se pudo reactivar la membresía',
  'cambiar el rol de': 'No se pudo cambiar el rol',
  sustituir: 'No se pudo hacer la sustitución',
  invitar: 'No se pudo crear la invitación',
  'retirar la invitación de': 'No se pudo retirar la invitación',
};

/** Un mensaje del servidor que ya dice qué hacer no necesita otra instrucción. */
const YA_DICE_QUE_HACER = /\b(pide|pídeselo|elige|vuelve|recarga|escribe|usa|selecciona|espera)\b/i;

const RECARGA = 'Recarga la página para ver el estado actual.';

interface ErrorConEstado {
  status?: unknown;
  code?: unknown;
  message?: unknown;
}

export function mensajeDeErrorDeMembresia(
  err: unknown,
  accion: AccionDeMembresia,
): string {
  const que = QUE_SE_INTENTABA[accion];
  const e = (err ?? {}) as ErrorConEstado;
  const status = typeof e.status === 'number' ? e.status : null;
  const delServidor =
    typeof e.message === 'string' ? e.message.trim() : '';

  // Sin estado HTTP: no hubo respuesta, o la respuesta no se pudo leer.
  if (status === null) {
    return accion === 'cargar'
      ? `${que}: no llegó una respuesta válida del servidor. Comprueba tu conexión y recarga la página.`
      : `${que}: no llegó una respuesta válida del servidor, así que no se sabe si el cambio se aplicó. ${RECARGA} Si no se aplicó, vuelve a intentarlo.`;
  }

  if (status >= 500) {
    return `${que}: el servidor tuvo un fallo y el resultado no está confirmado. ${RECARGA} Si el problema se repite, avisa a quien administra la plataforma e indica la hora del intento.`;
  }

  if (status === 401) {
    return `${que}: tu sesión terminó. Vuelve a entrar para continuar.`;
  }

  if (status === 403) {
    // #342 (L-196): administrar membresías no es de ningún rol de organización.
    // Es de la administración de la plataforma, con una membresía en ESTA
    // organización como contexto; sin contexto el API responde 403 también.
    return `${que}: en el contexto activo ya no puedes administrar membresías. Las administra la administración de la plataforma, desde un contexto con membresía en esta organización. Si la administras y cambiaste de contexto en otra pestaña, vuelve a elegir el contexto de esta organización y recarga la página; si no, pídeselo a la administración de VinculaTerritorio.`;
  }

  if (status === 404) {
    return `${que}: esa membresía ya no existe en esta organización o no está disponible. ${RECARGA}`;
  }

  if (status === 429) {
    return `${que}: se hicieron demasiados intentos seguidos. Espera un minuto y vuelve a intentarlo.`;
  }

  if ((status === 400 || status === 409) && delServidor) {
    const conPunto = /[.!?]$/.test(delServidor) ? delServidor : `${delServidor}.`;
    return YA_DICE_QUE_HACER.test(conPunto) ? conPunto : `${conPunto} ${RECARGA}`;
  }

  return `${que}. ${RECARGA} Si el problema se repite, avisa a quien administra la plataforma.`;
}
