/**
 * ¿Se puede entrar? — la pregunta que `/login` le hace al API antes de pintar.
 *
 * Vive fuera de `page.tsx` por lo mismo que `motivos.ts`: un fichero `page` del
 * enrutador de Next sólo admite un juego cerrado de exportaciones, y esto
 * necesita una prueba.
 *
 * ─── «No responde» no es «no está configurado» (#310) ───────────────────────
 *
 * Hasta el 01-10-2026 las tres salidas malas —la red caída, un 5xx, un 404 del
 * proxy— devolvían lo mismo que un entorno sin acceso configurado, y la
 * pantalla decía «El acceso todavía no está habilitado… avisa a quien
 * administra la plataforma». Con el API caído eso es FALSO: el acceso sí está
 * configurado, lo que no hay es quien conteste. Y manda a la persona a pedir
 * una configuración que ya existe, en vez de a esperar y reintentar.
 *
 *   · `sinRespuesta: true`  → no se pudo preguntar. No se sabe si se puede entrar.
 *   · `disponible: false`   → el API contestó, y dijo que no hay proveedor.
 */

export interface EntradaDesarrollo {
  identityId: string;
  displayName: string;
  contextos: number;
  ruta: string;
}

export interface EstadoAcceso {
  disponible: boolean;
  /** El servicio de acceso no contestó (red, 5xx, proxy). Distinto de «no configurado». */
  sinRespuesta: boolean;
  desarrollo: EntradaDesarrollo[];
}

const SIN_RESPUESTA: EstadoAcceso = { disponible: false, sinRespuesta: true, desarrollo: [] };

/**
 * Pregunta a `GET {base}/api/v1/auth/providers`, la única ruta que responde
 * esto sin sesión (`/auth/status` exige sesión y su 401 se leía como «acceso no
 * habilitado»).
 *
 * `pedir` entra por argumento para que la prueba no toque la red.
 */
export async function consultarEstadoDeAcceso(
  base: string,
  pedir: typeof fetch = fetch,
): Promise<EstadoAcceso> {
  try {
    const respuesta = await pedir(`${base}/api/v1/auth/providers`, { cache: 'no-store' });
    // Cualquier no-2xx es «no contestó lo que se le preguntó»: un 5xx es el
    // servicio caído y un 404 es la firma de que el proxy no resuelve el API.
    if (!respuesta.ok) return SIN_RESPUESTA;
    const estado = (await respuesta.json()) as Partial<EstadoAcceso> & { mode?: string };
    return {
      disponible: estado.disponible === true || estado.mode === 'google',
      sinRespuesta: false,
      desarrollo: estado.desarrollo ?? [],
    };
  } catch {
    // Sin red, o una respuesta que no es JSON (el HTML de un proxy).
    return SIN_RESPUESTA;
  }
}

/** Lo que la tarjeta dice cuando no se puede entrar. Qué pasó y qué hacer. */
export function textoSinAcceso(estado: Pick<EstadoAcceso, 'sinRespuesta'>): {
  titulo: string;
  mensaje: string;
  reintentar: boolean;
} {
  if (estado.sinRespuesta) {
    return {
      titulo: 'El servicio de acceso no responde',
      mensaje:
        'No pudimos comprobar si se puede entrar. No es un problema de tu cuenta: espera un momento y vuelve a intentarlo. Si sigue igual, avisa a quien administra la plataforma.',
      reintentar: true,
    };
  }
  return {
    titulo: 'El acceso todavía no está habilitado',
    mensaje:
      'Este entorno aún no tiene configurado el acceso con cuenta institucional. Avisa a quien administra la plataforma.',
    reintentar: false,
  };
}
