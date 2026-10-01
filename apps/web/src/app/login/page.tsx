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
import Image from 'next/image';
import { TriangleAlert } from 'lucide-react';
import { Marca } from '@/components/Marca';
import styles from './page.module.css';
/*
 * Los motivos salen de `motivos.ts`, que tiene prueba y respaldo para un
 * `VT_AUTH_*` desconocido. El merge de diseno/40-login (2bc019e, 24-09-2026)
 * volvió a poner aquí una tabla vieja SIN `cerrada` y sin respaldo: tras
 * «Cerrar sesión» esta pantalla no decía nada, y la tabla probada quedó muerta.
 * Lo midió logout-vs-expiracion.spec.ts en #234.
 */
import { avisoDe } from './motivos';
import { consultarEstadoDeAcceso, textoSinAcceso, type EstadoAcceso } from './estado-de-acceso';

export const dynamic = 'force-dynamic';

/**
 * La «G» de Google, en sus cuatro colores oficiales.
 *
 * Es la ÚNICA excepción a «cero literales de color» de todo el producto, y no es
 * negociable en ninguna de las dos direcciones: las normas de marca de Google
 * exigen esos hexadecimales exactos, y un token semántico nuestro los cambiaría
 * con el tema. No se pinta con `currentColor` por lo mismo.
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
  const cabeceras = await headers();
  const host = cabeceras.get('host');
  const esquema = cabeceras.get('x-forwarded-proto') ?? 'http';
  const origenApi = process.env.API_ORIGIN?.replace(/\/+$/, '');
  const base = origenApi || `${esquema}://${host}`;
  // La consulta, y la diferencia entre «no responde» y «no está configurado»,
  // viven en `estado-de-acceso.ts`, que tiene prueba (#310).
  return consultarEstadoDeAcceso(base);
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
  const estado = await estadoDeAcceso();
  const { disponible, desarrollo } = estado;
  const sinAcceso = textoSinAcceso(estado);

  if (disponible && !motivo) {
    // El caso normal: nada que decir, se entra.
    redirect(rutaDeAcceso(destino));
  }

  const aviso = avisoDe(motivo);

  return (
    <main className={styles.pagina}>
      {/*
        * EL AVISO VA ARRIBA Y FUERA DE LA TARJETA — dirección 40.
        *
        * Antes el motivo («tu sesión caducó») SUSTITUÍA al título de la tarjeta,
        * así que la pantalla de entrar dejaba de decir «Entrar» y pasaba a decir
        * lo que había fallado. Son dos cosas distintas: una explica qué pasó, la
        * otra es la puerta. `role="status"` y no `alert`: caducar una sesión es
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
          * Panel de marca. Existe porque la pantalla de acceso es lo PRIMERO que
          * ve alguien de Ñuble, y una tarjeta suelta en mitad de un lienzo gris
          * no dice de qué va esto. Lo que se promete aquí es exactamente la
          * regla que el producto cumple: privado por defecto y permisos que se
          * recalculan al cambiar de contexto.
          */}
        <aside className={styles.marcaPanel}>
          {/*
            * La fotografía de territorio de la landing (orden del dueño,
            * 01-10-2026): el mismo volcán de su portada, para que quien llega
            * desde vinculaterritorio.cl reconozca dónde está.
            *
            * DECORATIVA, y por eso `alt=""`: nada de lo que hay que entender
            * vive en ella. A sangre y con borde nítido: la landing la funde con
            * una máscara degradada y una bruma, y aquí no, porque CLAUDE.md
            * prohíbe los gradientes decorativos. Por la misma razón ningún texto
            * va encima: la promesa va debajo, sobre superficie sólida, y su
            * contraste no depende de la zona de la foto que toque.
            *
            * `fetchPriority` y `loading="eager"` y no `priority`, que Next 16
            * da por obsoleto: es la imagen más grande de la pantalla (LCP).
            */}
          <div className={styles.foto}>
            <Image
              src="/brand/territorio-volcan.jpg"
              alt=""
              fill
              sizes="(max-width: 1023px) 100vw, 584px"
              loading="eager"
              fetchPriority="high"
              className={styles.fotoImagen}
            />
          </div>

          <div className={styles.marcaContenido}>
            <Marca tamano="acceso" />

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
          </div>
        </aside>

        <div className={styles.acceso}>
          {!disponible ? (
            <>
              <div className={styles.encabezado}>
                <h1 className={styles.titulo}>{sinAcceso.titulo}</h1>
                <p className={styles.subtitulo}>{sinAcceso.mensaje}</p>
              </div>
              {/* Reintentar es volver a pedir esta misma página: la pregunta
                  al API se hace en el servidor, antes de pintar. Es un enlace
                  porque navega. */}
              {sinAcceso.reintentar && (
                <a
                  href={
                    destino ? `/login?redirect_to=${encodeURIComponent(destino)}` : '/login'
                  }
                  className={styles.botonSecundario}
                >
                  Volver a intentarlo
                </a>
              )}
            </>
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
                    {persona.contextos === 1
                      ? '1 contexto'
                      : `${persona.contextos} contextos`}
                  </span>
                </a>
              ))}
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
