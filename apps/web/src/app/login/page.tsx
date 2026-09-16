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
import { TriangleAlert } from 'lucide-react';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';

/**
 * La «G» de Google, en sus cuatro colores oficiales.
 *
 * Es la ÚNICA excepción a «cero literales de color» del producto, y no es
 * negociable en ninguna de las dos direcciones: las normas de marca de Google
 * exigen esos hexadecimales exactos, y un token semántico nuestro los cambiaría
 * con el tema. Por lo mismo no se pinta con `currentColor`.
 */
function MarcaGoogle() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.81.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z" />
      <path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33Z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z" />
    </svg>
  );
}

/** Espejo de los códigos del BFF. Qué pasó y qué hacer, sin nombrar servicios. */
const MOTIVOS: Record<string, { titulo: string; mensaje: string }> = {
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

  const motivo = leer('reason');
  // Logout voluntario: nunca reanudar la ruta protegida de la que se salió.
  const destino =
    motivo === 'cerrada' ? null : rutaInterna(leer('redirect_to'));
  const { disponible, desarrollo } = await estadoDeAcceso();

  if (disponible && !motivo) {
    // El caso normal: nada que decir, se entra.
    redirect(rutaDeAcceso(destino));
  }

  const aviso = motivo ? MOTIVOS[motivo] : undefined;

  return (
    <main className={styles.pagina}>
      {/*
        * EL AVISO VA ARRIBA Y FUERA DE LA TARJETA — dirección 40.
        *
        * Antes el motivo («tu sesión caducó») SUSTITUÍA al título, así que la
        * pantalla de entrar dejaba de decir «Entrar» y pasaba a decir lo que
        * había fallado. Son dos cosas distintas: una explica qué pasó, la otra
        * es la puerta. `role="status"` y no `alert`: caducar una sesión es
        * información, no un error de la persona.
        */}
      {aviso && (
        <p className={styles.avisoBanda} role="status">
          <TriangleAlert className={styles.avisoIcono} aria-hidden="true" focusable="false" />
          <span>
            <strong>{aviso.titulo}.</strong> {aviso.mensaje}
          </span>
        </p>
      )}

      <div className={styles.split}>
        {/*
          * Panel de marca. Existe porque el acceso es lo PRIMERO que ve alguien
          * de Ñuble, y una tarjeta suelta en mitad de un lienzo gris no dice de
          * qué va esto. Lo que se promete aquí es exactamente la regla que el
          * producto cumple: privado por defecto y permisos que se recalculan.
          */}
        <aside className={styles.marcaPanel}>
          <span className={styles.marca}>
            <span className={styles.marcaCuadro} aria-hidden="true" />
            VinculaTerritorio
          </span>

          <div className={styles.promesa}>
            <h2 className={styles.promesaTitulo}>
              Una necesidad nace privada. Tú decides cuándo deja de serlo.
            </h2>
            <p className={styles.promesaTexto}>
              Lo que ves y haces lo define la membresía que te asigna tu organización.
              Cambiar de contexto recalcula tus permisos; nunca otorga nuevos.
            </p>
          </div>

          {/* El territorio es un contexto del producto, no su marca. */}
          <p className={styles.piloto}>Plataforma multi-territorio · Piloto en curso: Ñuble</p>
        </aside>

        <div className={styles.acceso}>
          {!disponible ? (
            <div className={styles.encabezado}>
              <h1 className={styles.titulo}>El acceso todavía no está habilitado</h1>
              <p className={styles.subtitulo}>
                Este entorno aún no tiene configurado el acceso con cuenta
                institucional. Avisa a quien administra la plataforma.
              </p>
            </div>
          ) : (
            <>
              <div className={styles.encabezado}>
                <h1 className={styles.titulo}>Entrar</h1>
                <p className={styles.subtitulo}>Usa la cuenta que tu organización registró.</p>
              </div>

              {/*
                * El rótulo dice CON QUÉ se entra, no «Entrar» a secas: quien llega
                * necesita saber qué cuenta le van a pedir antes de pulsar. Es un
                * <a> y no un <button> porque navega al proveedor.
                */}
              <a href={rutaDeAcceso(destino)} className={styles.google}>
                <MarcaGoogle />
                Continuar con Google
              </a>

              <p className={styles.nota}>
                Te llevamos a la página de acceso y volvemos aquí. No guardamos tu contraseña.
              </p>

              {/*
                * Esto evita el desconcierto más caro del primer día: entrar bien y
                * no ver NADA. Sin membresía la sesión es válida y la plataforma
                * está vacía, y sin esta línea parece que el acceso falló.
                */}
              <p className={styles.sinMembresia}>
                <strong>¿Sin membresía?</strong> Podrás entrar, pero no verás datos de
                ninguna organización hasta que la tuya te asigne un rol.
              </p>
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
                    {persona.contextos === 1 ? '1 contexto' : `${persona.contextos} contextos`}
                  </span>
                </a>
              ))}
            </section>
          )}
        </div>
      </div>

      <p className={styles.pie}>
        Entrar no te da acceso a ninguna organización por sí solo: después eliges con cuál
        trabajar, entre aquellas donde tienes una membresía vigente.
      </p>
    </main>
  );
}
