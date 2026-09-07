/**
 * Puerta única del portal — S-001, WF-01.
 *
 * `/login` no es una pantalla con botones: es **el punto de entrada nombrado**. Quien
 * llega aquí sin nada que decirle sale de inmediato hacia la pantalla de acceso del
 * proveedor, que está pintada con la marca de la plataforma. Poner aquí un botón
 * «Continuar» sería una segunda puerta delante de la puerta: dos pantallas para un
 * solo acto.
 *
 * Sólo se dibuja algo cuando hay **algo que decir**: que la sesión caducó, que el
 * acceso falló, o que el entorno todavía no tiene el acceso habilitado. Es lo que
 * pide S-001: «expiración dirige a WF-01 con mensaje de sesión expirada».
 *
 * Server component a propósito: la redirección ocurre antes de pintar un solo píxel.
 */

import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';

/** Espejo de los códigos del BFF. Qué pasó y qué hacer, sin nombrar servicios. */
const MOTIVOS: Record<string, { titulo: string; mensaje: string }> = {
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
    mensaje: 'Vuelve a intentarlo.',
  },
  VT_AUTH_LINK_PENDING: {
    titulo: 'Tu cuenta necesita revisión',
    mensaje:
      'Coincide con una identidad que ya existe. Escribe a quien administra tu institución para completar la vinculación.',
  },
  VT_AUTH_NO_MEMBERSHIP: {
    titulo: 'Todavía no perteneces a ninguna organización',
    mensaje:
      'Tu cuenta es válida, pero nadie te ha dado acceso aún. Pídeselo a quien administra tu institución.',
  },
};

/** Sólo rutas internas: un parámetro de la URL no es autoridad de nada. */
function rutaInterna(destino: string | undefined): string | null {
  if (!destino || !destino.startsWith('/') || destino.startsWith('//')) return null;
  if (destino.includes('\\') || destino.startsWith('/login')) return null;
  return destino;
}

function rutaDeAcceso(destino: string | null): string {
  const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').trim();
  const base = apiBase
    ? `${apiBase.replace(/\/+$/, '').replace(/\/api\/v1$/, '')}/api/v1/auth/login`
    : '/api/v1/auth/login';
  return destino ? `${base}?redirect_to=${encodeURIComponent(destino)}` : base;
}

interface EntradaDesarrollo {
  identityId: string;
  displayName: string;
  contextos: number;
  ruta: string;
}

interface EstadoAcceso {
  disponible: boolean;
  desarrollo: EntradaDesarrollo[];
}

async function estadoDeAcceso(): Promise<EstadoAcceso> {
  /*
   * SE PREGUNTA SIEMPRE. El atajo de aquí se quitó el 07-09-2026.
   *
   * El merge traía un `if (oidcListoEnEsteProceso()) return { disponible: true }`
   * antes de esta consulta, y su motivo escrito era que «el BFF de acceso vive en
   * este mismo origen cuando las credenciales están en el proceso». Eso dejó de
   * ser verdad en este mismo merge: los cuatro manejadores de ruta que el remoto
   * metía en `apps/web/src/app/api/v1/auth/` se borraron —tapaban por precedencia
   * la reescritura de `/api/v1` hacia la API y su callback nunca acuñaba sesión—,
   * así que no hay ningún BFF en el proceso web.
   *
   * Con el atajo puesto, tener `AUTH0_*` exportadas bastaba para pintar el botón
   * aunque la API estuviera caída: la pantalla afirmaba «se puede entrar» sin
   * haber preguntado a nadie, y quien pulsaba se encontraba el error después.
   * Se borra con el atajo la función `oidcListoEnEsteProceso()`, que sólo existía
   * para alimentarlo: nadie más la llamaba.
   *
   * Tampoco se pregunta a `/auth/status`: exige sesión, y su 401 se leía como
   * «acceso no habilitado». La que responde esto sin sesión es `/auth/providers`.
   */
  try {
    const cabeceras = await headers();
    const host = cabeceras.get('host');
    const esquema = cabeceras.get('x-forwarded-proto') ?? 'http';
    const origenApi = process.env.API_ORIGIN?.replace(/\/+$/, '');
    const base = origenApi || `${esquema}://${host}`;
    const respuesta = await fetch(`${base}/api/v1/auth/providers`, {
      cache: 'no-store',
    });
    if (!respuesta.ok) return { disponible: false, desarrollo: [] };
    const estado = (await respuesta.json()) as Partial<EstadoAcceso> & { mode?: string };
    return {
      disponible: estado.disponible === true || estado.mode === 'google',
      desarrollo: estado.desarrollo ?? [],
    };
  } catch {
    return { disponible: false, desarrollo: [] };
  }
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parametros = await searchParams;
  const leer = (clave: string) => {
    const valor = parametros[clave];
    return Array.isArray(valor) ? valor[0] : valor;
  };

  const destino = rutaInterna(leer('redirect_to'));
  const motivo = leer('reason');
  const { disponible, desarrollo } = await estadoDeAcceso();

  if (disponible && !motivo) {
    // El caso normal: nada que decir, se entra.
    redirect(rutaDeAcceso(destino));
  }

  const aviso = motivo ? MOTIVOS[motivo] : undefined;

  return (
    <main className={styles.pagina}>
      <div className={styles.tarjeta}>
        <span className={styles.marca}>VinculaTerritorio</span>

        {!disponible ? (
          <>
            <h1 className={styles.titulo}>El acceso todavía no está habilitado</h1>
            <p className={styles.aviso} role="alert">
              Este entorno aún no tiene configurado el acceso con cuenta institucional.
              Avisa a quien administra la plataforma.
            </p>
          </>
        ) : (
          <>
            <h1 className={styles.titulo}>{aviso?.titulo ?? 'Vuelve a entrar'}</h1>
            <p className={styles.aviso} role="alert">
              {aviso?.mensaje ?? 'Necesitamos que inicies sesión de nuevo para continuar.'}
            </p>
            <a href={rutaDeAcceso(destino)} className={styles.boton}>
              Entrar
            </a>
          </>
        )}

        {desarrollo.length > 0 && (
          /*
           * Puerta de servicio. Va rotulada y separada del acceso real a propósito:
           * quien la vea tiene que saber que no está autenticándose.
           */
          <section className={styles.desarrollo} aria-labelledby="entrada-desarrollo">
            <h2 id="entrada-desarrollo" className={styles.desarrolloTitulo}>
              Entrada de desarrollo
            </h2>
            <p className={styles.desarrolloAviso}>
              Sin verificación de identidad. Existe sólo mientras no hay acceso real
              configurado y desaparece cuando lo haya.
            </p>
            {desarrollo.map((persona) => (
              <a key={persona.identityId} href={persona.ruta} className={styles.botonSecundario}>
                Entrar como {persona.displayName}
                <span className={styles.contextos}>
                  {persona.contextos === 1
                    ? '1 contexto'
                    : `${persona.contextos} contextos`}
                </span>
              </a>
            ))}
          </section>
        )}
      </div>

      <p className={styles.pie}>
        Entrar no te da acceso a ninguna organización por sí solo: después eliges con cuál
        trabajar, entre aquellas donde tienes una membresía vigente.
      </p>
    </main>
  );
}
