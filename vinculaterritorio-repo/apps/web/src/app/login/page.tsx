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
  VT_AUTH_FORBIDDEN: {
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
  const base = '/api/v1/auth/login';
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
  falloComprobacion: boolean;
}

async function estadoDeAcceso(): Promise<EstadoAcceso> {
  // La disponibilidad la dice Nest (Google vs mock), no un IdP copiado en Next.
  // Un ECONNREFUSED no significa «IdP no configurado»: es la API caída un momento.
  try {
    const cabeceras = await headers();
    const host = cabeceras.get('host');
    const esquema = cabeceras.get('x-forwarded-proto') ?? 'http';
    const origenApi = process.env.API_ORIGIN?.replace(/\/+$/, '');
    const base = origenApi || `${esquema}://${host}`;
    const respuesta = await fetch(`${base}/api/v1/auth/providers`, {
      cache: 'no-store',
    });
    if (!respuesta.ok) return { disponible: false, desarrollo: [], falloComprobacion: true };
    const estado = (await respuesta.json()) as Partial<EstadoAcceso> & { mode?: string };
    return {
      disponible: estado.disponible === true || estado.mode === 'google',
      desarrollo: estado.desarrollo ?? [],
      falloComprobacion: false,
    };
  } catch {
    return { disponible: false, desarrollo: [], falloComprobacion: true };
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
  const { disponible, desarrollo, falloComprobacion } = await estadoDeAcceso();

  if (disponible && !motivo && !falloComprobacion) {
    // El caso normal: nada que decir, se entra.
    redirect(rutaDeAcceso(destino));
  }

  const aviso = motivo ? MOTIVOS[motivo] : undefined;
  const mostrarEntrar = Boolean(motivo) || falloComprobacion || disponible;

  return (
    <main className={styles.pagina}>
      <div className={styles.tarjeta}>
        <span className={styles.marca}>VinculaTerritorio</span>

        {aviso ? (
          <>
            <h1 className={styles.titulo}>{aviso.titulo}</h1>
            <p className={styles.aviso} role="alert">
              {aviso.mensaje}
            </p>
          </>
        ) : falloComprobacion ? (
          <>
            <h1 className={styles.titulo}>No pudimos comprobar el acceso</h1>
            <p className={styles.aviso} role="alert">
              El servicio no respondió. Vuelve a intentarlo; si sigue igual, avisa a quien
              administra la plataforma.
            </p>
          </>
        ) : !disponible ? (
          <>
            <h1 className={styles.titulo}>El acceso todavía no está habilitado</h1>
            <p className={styles.aviso} role="alert">
              Este entorno aún no tiene configurado el acceso con cuenta institucional.
              Avisa a quien administra la plataforma.
            </p>
          </>
        ) : (
          <>
            <h1 className={styles.titulo}>Vuelve a entrar</h1>
            <p className={styles.aviso} role="alert">
              Necesitamos que inicies sesión de nuevo para continuar.
            </p>
          </>
        )}

        {mostrarEntrar && (
          <a href={rutaDeAcceso(destino)} className={styles.boton}>
            Entrar
          </a>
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
