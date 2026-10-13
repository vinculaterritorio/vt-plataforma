/**
 * Los motivos con los que `/login` explica un acceso fallido.
 *
 * Vive fuera de `page.tsx` porque un fichero `page` del enrutador de Next sólo
 * admite un juego cerrado de exportaciones —`default`, `metadata`, la
 * configuración del segmento— y esto necesita salir del módulo para que haya
 * una prueba que lo ejerza. Una tabla de textos sin prueba es justo donde se
 * cuela el motivo que nadie pintó.
 */
/** Espejo de los códigos del BFF. Qué pasó y qué hacer, sin nombrar servicios. */
export const MOTIVOS: Record<string, { titulo: string; mensaje: string }> = {
  /**
   * Cierre voluntario (POST /auth/logout). Distinto de `expirada`: la persona
   * pulsó «Cerrar sesión»; no se le dice que la sesión «caducó».
   */
  cerrada: {
    titulo: 'Has cerrado la sesión',
    mensaje: 'Puedes volver a entrar cuando quieras.',
  },
  expirada: {
    titulo: 'Tu sesión caducó',
    mensaje:
      'Vuelve a entrar; tu trabajo en borrador no se perdió.',
  },
  VT_AUTH_STATE_INVALID: {
    titulo: 'El enlace de acceso caducó',
    mensaje: 'Se usó una sola vez o pasó demasiado tiempo. Vuelve a intentarlo.',
  },
  VT_AUTH_FAILED: {
    titulo: 'No pudimos verificar tus credenciales',
    mensaje: 'Vuelve a intentarlo con la cuenta de tu institución.',
  },
  VT_AUTH_PROVIDER_ERROR: {
    titulo: 'El acceso no se completó',
    /*
     * Decía sólo «Vuelve a intentarlo.», y eso deja sin salida a quien lo ve
     * dos veces: la mitad «qué hacer» se acababa en el primer intento. Es el
     * motivo más frecuente de los siete —lo emite el callback cuando el
     * proveedor devuelve un error y cuando faltan `code` o `state`—, así que es
     * justo el que más falta hacía que dijera cómo salir del bucle.
     */
    mensaje:
      'Vuelve a intentarlo desde aquí. Si vuelve a pasar, avisa a quien administra tu institución.',
  },
  /*
   * Los dos de abajo mandan a la administración de la PLATAFORMA. Desde L-196
   * (decisión del dueño, 07-10-2026) ningún rol de organización da membresías
   * ni resuelve vinculaciones, así que mandar a la persona a su institución era
   * mandarla a alguien que no puede hacerlo (N4 del CONTRA de #337). Lo vigila
   * `__tests__/quien-da-acceso.test.ts` en todo el árbol.
   */
  VT_AUTH_LINK_PENDING: {
    titulo: 'Tu cuenta necesita revisión',
    mensaje:
      'Coincide con una identidad que ya existe. Escribe a quien administra la plataforma para completar la vinculación.',
  },
  VT_AUTH_NO_MEMBERSHIP: {
    titulo: 'Todavía no perteneces a ninguna organización',
    mensaje:
      'Tu cuenta es válida, pero nadie te ha dado acceso aún. Pídeselo a quien administra la plataforma.',
  },
  /**
   * Los dos de abajo entraron el 16-09-2026, cuando los fallos del callback
   * dejaron de salir como envelope JSON y pasaron a volver aquí (ADR-070).
   * Antes, quien tenía la cuenta deshabilitada o pillaba la base caída leía
   * `{"error":{"code":"VT_VALIDATION_FAILED",...,"correlationId":"…"}}` en la
   * pestaña del navegador.
   */
  VT_AUTH_CUENTA_DESHABILITADA: {
    titulo: 'Tu cuenta está deshabilitada',
    mensaje:
      'No es un error de credenciales. Quien administra la plataforma tiene que volver a habilitarla.',
  },
  VT_AUTH_SERVICIO_NO_DISPONIBLE: {
    titulo: 'No pudimos completar el ingreso',
    mensaje:
      'El servicio no está disponible en este momento. Vuelve a intentarlo en unos minutos; no es culpa de tu cuenta.',
  },
  VT_AUTH_ERROR_INESPERADO: {
    titulo: 'El acceso no se completó',
    mensaje:
      'Vuelve a intentarlo. Si sigue ocurriendo, avisa a quien administra tu institución.',
  },
};

/**
 * Lo que se enseña cuando llega un motivo que esta pantalla no conoce.
 *
 * Sin esto, un `reason` desconocido daba `undefined` y la banda no se pintaba:
 * la persona veía la pantalla de entrar como si no hubiera pasado nada, después
 * de que el ingreso fallara. Es el mismo defecto que el envelope JSON del
 * 16-09-2026 —el sistema sabe qué pasó y no lo dice— sólo que más callado, y por
 * eso peor de encontrar.
 *
 * Y es un escenario real, no hipotético: los motivos los emite la API
 * (`MotivoDeIngreso` en `auth.controller.ts`) y los pinta esta tabla, que vive
 * en otro paquete. Añadir uno allí sin añadirlo aquí es un despiste de una línea.
 * Con este respaldo, ese despiste degrada a un mensaje genérico en vez de al
 * silencio. El código nunca se enseña: sólo sirve para elegir el texto.
 */
const MOTIVO_DESCONOCIDO = {
  titulo: 'El acceso no se completó',
  mensaje: 'Vuelve a intentarlo. Si sigue ocurriendo, avisa a quien administra tu institución.',
};

/** Forma de los motivos de acceso fallido que emite la API. */
const FORMA_DE_MOTIVO = /^VT_AUTH_[A-Z_]+$/;

/**
 * El texto del aviso, o `undefined` si no hay motivo que avisar.
 *
 * Un `reason` que no tiene forma de motivo nuestro NO pinta nada: llega en la
 * URL y cualquiera puede escribir lo que quiera ahí. Que no se muestre el
 * parámetro es justo lo que impide que esa URL sirva para poner un texto
 * inventado en nuestra pantalla de acceso.
 */
export function avisoDe(motivo: string | undefined) {
  if (!motivo) return undefined;
  return MOTIVOS[motivo] ?? (FORMA_DE_MOTIVO.test(motivo) ? MOTIVO_DESCONOCIDO : undefined);
}
