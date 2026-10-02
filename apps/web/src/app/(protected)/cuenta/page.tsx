/**
 * Cuenta y sesión — la única pantalla del producto que habla de la persona.
 *
 * ─────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Medido el 14-09-2026 sobre el producto en marcha con las tres personas del
 * corpus: el menú tenía entre trece y diecisiete destinos y NINGUNO era cuenta,
 * sesión ni seguridad. Quien opera el SaaS no tenía dónde ver con qué identidad
 * entró, en qué organización está actuando ni cuándo caduca lo que tiene abierto.
 *
 * ────────────────────────────────────── QUÉ NO HACE, Y ES LA MITAD DEL DISEÑO
 *
 * No guarda nada. No pide NINGÚN endpoint nuevo: todo sale de `GET /session`
 * —que el proveedor de sesión ya trajo para poder pintar el menú— y de
 * `GET /auth/providers`, que es público. La única acción es cerrar sesión.
 *
 * Y no enseña `identityId`. Es un identificador interno y CLAUDE.md lo prohíbe
 * en superficie de producto: no le sirve a nadie que esté mirando esta pantalla
 * y sí le sirve a quien esté mirando por encima del hombro.
 *
 * ────────────────────────────── LOS CAMPOS QUE PUEDEN FALTAR SE DICEN, NO SE
 *                                RELLENAN
 *
 * `expiresAt` y `absoluteExpiresAt` son opcionales en el tipo `Session`. Cuando
 * no vienen, el bloque lo dice con esas palabras. Un guion mudo se lee como «no
 * caduca», y una fecha calculada en el cliente sería una afirmación que el
 * servidor no ha hecho.
 *
 * Lo mismo con el segundo factor: el texto que hay más abajo dice que esta
 * plataforma no sabe si lo tienes activo. Es incómodo y es verdad; la
 * alternativa —callarlo— deja que la ausencia se lea como «no hace falta».
 */

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Building2,
  Clock,
  Download,
  KeyRound,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
} from 'lucide-react';
import { Button } from '@vt/ui';
import { EnlaceAccion } from '@/components/EnlaceAccion';
import { useSession } from '@/contexts/SessionContext';
import { getAuthStatus, logout, type EstadoDeAcceso } from '@/services/session';
import { canManageMemberships, getRoleLabel } from '@/services/roles';
import styles from './page.module.css';
import { Cargando } from '@/components/Cargando';

/**
 * Hora local legible. Devuelve `null` —no una cadena— cuando no hay nada que
 * formatear, para que quien la use tenga que decidir qué escribir en su lugar.
 */
function enHoraLocal(iso: string | undefined): string | null {
  if (!iso) return null;
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return null;
  return new Intl.DateTimeFormat('es-CL', {
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(fecha);
}

export default function CuentaPage() {
  const { session, loading } = useSession();
  const [saliendo, setSaliendo] = useState(false);
  const [acceso, setAcceso] = useState<EstadoDeAcceso | null>(null);
  /** `null` = todavía no se sabe; una cadena = se preguntó y no se pudo. */
  const [accesoError, setAccesoError] = useState<string | null>(null);
  const [accesoConsultado, setAccesoConsultado] = useState(false);

  useEffect(() => {
    let vigente = true;
    getAuthStatus()
      .then((estado) => {
        if (!vigente) return;
        setAcceso(estado);
        setAccesoError(null);
      })
      .catch(() => {
        if (!vigente) return;
        // El motivo técnico no le dice nada a quien lee: lo que importa es que
        // el bloque no desaparezca en silencio fingiendo que no había nada.
        setAccesoError(
          'No se pudo consultar cómo entras a la plataforma. Vuelve a cargar la página; si sigue igual, avisa a quien administra la plataforma.',
        );
      })
      .finally(() => {
        if (vigente) setAccesoConsultado(true);
      });
    return () => {
      vigente = false;
    };
  }, []);

  /**
   * Idéntico al de la barra superior a propósito: son dos cierres, el del portal
   * y el del proveedor. Si sólo se hiciera el primero, volver a «Entrar»
   * reingresaría sin pedir nada y la persona creería que cerró y no cerró.
   */
  const cerrarSesion = async () => {
    setSaliendo(true);
    try {
      const { logoutUrl } = await logout();
      window.location.replace(logoutUrl);
    } catch {
      setSaliendo(false);
      window.location.replace('/login?reason=cerrada');
    }
  };

  // Sólo la PRIMERA carga de sesión tapa (#311). Cambiar de contexto vuelve a
  // poner `loading` en true con la sesión ya presente, y tapar entonces
  // desmontaría la pantalla entera. Mismo criterio que `SessionGuard`.
  if (loading && !session) {
    return <Cargando />;
  }

  if (!session) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Cuenta y sesión</h1>
        <p className={styles.caption}>
          No hay una sesión que mostrar. Vuelve a entrar desde la pantalla de
          acceso.
        </p>
      </div>
    );
  }

  const ctx = session.activeContext;
  const actuando = session.actingOrganization;
  const caducaPorInactividad = enHoraLocal(session.expiresAt);
  const caducaSiempre = enHoraLocal(session.absoluteExpiresAt);
  const sinCaducidades = !caducaPorInactividad && !caducaSiempre;
  const esPruebas = acceso?.mode === 'mock';
  const esGoogle =
    acceso?.mode === 'google' ||
    (acceso?.mecanismos ?? []).some((m) => m.id === 'google');

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Cuenta y sesión</h1>
        <p className={styles.caption}>
          Esta pantalla no guarda nada: es lo que el servidor ya sabe de tu
          sesión. Cerrar sesión es lo único que actúa desde aquí.
        </p>
      </div>

      <div className={styles.bloques}>
        <section className={styles.bloque} aria-labelledby="cuenta-quien">
          <h2 id="cuenta-quien" className={styles.bloqueTitulo}>
            <UserRound
              className={styles.bloqueIcono}
              aria-hidden="true"
              focusable="false"
            />
            Quién eres
          </h2>
          <p className={styles.dato}>{session.displayName}</p>
          <p className={styles.nota}>
            Es el nombre con el que te conoce el proveedor de identidad. Si está
            mal escrito, se corrige allí: esta plataforma lo lee, no lo edita.
          </p>
        </section>

        <section className={styles.bloque} aria-labelledby="cuenta-donde">
          <h2 id="cuenta-donde" className={styles.bloqueTitulo}>
            <Building2
              className={styles.bloqueIcono}
              aria-hidden="true"
              focusable="false"
            />
            Dónde estás trabajando
          </h2>

          {ctx ? (
            <dl className={styles.datos}>
              <dt>Organización</dt>
              <dd>{ctx.organizationName}</dd>
              <dt>Tu rol aquí</dt>
              {/* La etiqueta del catálogo, nunca el id snake_case
                  (data/roles.md §4.4 punto 3). */}
              <dd>{getRoleLabel(ctx.role)}</dd>
              {ctx.ecosystemName ? (
                <>
                  <dt>Ecosistema</dt>
                  <dd>{ctx.ecosystemName}</dd>
                </>
              ) : null}
            </dl>
          ) : actuando ? (
            <p className={styles.dato}>
              Estás actuando en {actuando.organizationName} como administración
              de plataforma. No tienes membresía ahí y no se te finge ningún rol.
            </p>
          ) : (
            <p className={styles.dato}>
              Todavía no has elegido contexto. Sin contexto no hay organización
              en la que trabajar, y la mayoría de las pantallas no tienen nada
              que enseñarte.
            </p>
          )}

          {typeof session.availableContexts === 'number' ? (
            <p className={styles.nota}>
              {session.availableContexts === 0
                ? 'No tienes ningún contexto disponible: nadie te ha dado todavía una membresía.'
                : session.availableContexts === 1
                  ? 'Tienes 1 contexto disponible.'
                  : `Tienes ${session.availableContexts} contextos disponibles.`}
            </p>
          ) : null}

          <p className={styles.nota}>
            Cambiar de contexto recalcula los permisos que ya tienes; no te da
            ninguno nuevo.
          </p>
          <p className={styles.nota}>
            <Link href="/contexto">Cambiar de contexto</Link>
          </p>
        </section>

        <section className={styles.bloque} aria-labelledby="cuenta-sesion">
          <h2 id="cuenta-sesion" className={styles.bloqueTitulo}>
            <Clock
              className={styles.bloqueIcono}
              aria-hidden="true"
              focusable="false"
            />
            Tu sesión
          </h2>

          {sinCaducidades ? (
            <p className={styles.ausente}>
              El servidor no informó la caducidad de esta sesión. No se muestra
              ninguna fecha porque calcularla aquí sería inventarla.
            </p>
          ) : (
            <dl className={styles.datos}>
              <dt>Por inactividad</dt>
              <dd>
                {caducaPorInactividad ?? 'El servidor no informó esta caducidad.'}
                {caducaPorInactividad ? (
                  <span className={styles.destinoQue}>
                    Se empuja hacia adelante con cada cosa que haces.
                  </span>
                ) : null}
              </dd>
              <dt>Caducidad absoluta</dt>
              <dd>
                {caducaSiempre ?? 'El servidor no informó esta caducidad.'}
                {caducaSiempre ? (
                  <span className={styles.destinoQue}>
                    Ésta no se empuja: llegada la hora hay que volver a entrar,
                    estés trabajando o no.
                  </span>
                ) : null}
              </dd>
            </dl>
          )}

          {/*
            * Cuando el servidor manda el MISMO instante en las dos, se dice.
            *
            * Medido el 14-09-2026 contra la API en marcha: `expiresAt` y
            * `absoluteExpiresAt` venían idénticos, aunque el panel de seguridad
            * declara una hora de inactividad y doce absolutas. Pintar dos
            * rótulos distintos con la misma fecha y callarlo haría creer que hay
            * dos plazos cuando sólo hay uno. Aquí no se corrige el dato —esto no
            * es asunto de una pantalla— pero tampoco se disimula.
            */}
          {caducaPorInactividad &&
          caducaSiempre &&
          session.expiresAt === session.absoluteExpiresAt ? (
            <p className={styles.ausente}>
              El servidor informó el mismo instante para las dos. Cuando eso
              pasa, la caducidad por inactividad no añade nada: la que manda es
              la absoluta.
            </p>
          ) : null}

          <p className={styles.nota}>
            Cerrar sesión cierra las dos: la de este portal y la de tu proveedor
            de identidad.
          </p>
          <div className={styles.acciones}>
            <Button
              variant="secondary"
              onClick={cerrarSesion}
              loading={saliendo}
            >
              {saliendo ? 'Cerrando…' : 'Cerrar sesión'}
            </Button>
          </div>
        </section>

        <section className={styles.bloque} aria-labelledby="cuenta-como">
          <h2 id="cuenta-como" className={styles.bloqueTitulo}>
            <KeyRound
              className={styles.bloqueIcono}
              aria-hidden="true"
              focusable="false"
            />
            Cómo entras
          </h2>

          {accesoError ? (
            <p className={styles.ausente}>{accesoError}</p>
          ) : !accesoConsultado ? (
            <Cargando variante="linea">Consultando cómo entras…</Cargando>
          ) : esPruebas ? (
            <p className={styles.dato}>
              Entorno de pruebas: entras con un proveedor local. No uses una
              contraseña real.
            </p>
          ) : esGoogle ? (
            <p className={styles.dato}>
              Entras con Google, a través del proveedor de identidad. Esta
              plataforma nunca ve ni guarda tu contraseña.
            </p>
          ) : (
            <p className={styles.ausente}>
              El servidor no dijo con qué mecanismo se entra a este despliegue,
              así que aquí no se afirma ninguno.
            </p>
          )}

          {/*
            * Este párrafo es deliberadamente incómodo y no se reescribe.
            *
            * Un panel de cuenta que calla el segundo factor deja que la ausencia
            * se lea como «no hace falta», y uno que pusiera «MFA: activo» estaría
            * afirmando algo que no puede comprobar: el factor lo guarda el
            * proveedor y no viaja en el token de esta plataforma.
            */}
          <p className={styles.aviso}>
            El segundo factor, si lo tienes, lo gestionas en tu cuenta del
            proveedor de identidad. Esta plataforma no lo administra y no sabe si
            lo tienes activo, así que no te va a decir que sí.
          </p>
        </section>

        {/*
          * TUS DATOS — el derecho de acceso de la Ley 21.719, con una puerta.
          *
          * Va aquí y no en una pantalla propia porque esta es, según su propia
          * cabecera, «la única pantalla del producto que habla de la persona».
          * Un derecho que hay que buscar no se ejerce.
          *
          * Es un <a> y no un fetch a propósito: el archivo lo sirve el API con
          * `Content-Disposition: attachment`, y una navegación normal lleva la
          * cookie de sesión. Pasarlo por `apiClient` obligaría a construir un
          * blob en memoria para acabar descargando lo mismo.
          */}
        <section className={styles.bloque} aria-labelledby="cuenta-datos">
          <h2 id="cuenta-datos" className={styles.bloqueTitulo}>
            <ShieldCheck
              className={styles.bloqueIcono}
              aria-hidden="true"
              focusable="false"
            />
            Tus datos personales
          </h2>

          <p className={styles.dato}>
            Puedes llevarte lo que esta plataforma sabe de ti: tu nombre, con qué
            correo entras, en qué organizaciones tienes membresía, tus accesos y
            las veces que has pedido esto mismo.
          </p>

          <div className={styles.acciones}>
            {/*
              * `EnlaceAccion` con `descarga`, y no un <a> con CSS propio: el
              * aspecto de botón ya vivía ahí y su cabecera dice que dos copias
              * eran demasiadas. Esta habría sido la tercera.
              */}
            <EnlaceAccion href="/api/v1/mis-datos-personales" descarga>
              <Download aria-hidden="true" focusable="false" />
              Descargar mis datos (JSON)
            </EnlaceAccion>
          </div>

          {/*
            * Este párrafo es deliberadamente incómodo, como el del segundo factor,
            * y por el mismo motivo: el archivo NO lo trae todo, y una pantalla que
            * dijera «aquí está todo» sería una afirmación falsa sobre un derecho.
            *
            * No se repite aquí la lista de lo que falta: viaja DENTRO del archivo,
            * en su sección `pendientes`, que es donde no se puede desincronizar de
            * lo que el servidor realmente hizo.
            */}
          <p className={styles.aviso}>
            El archivo dice también qué NO incluye y por qué. Quedan fuera los
            contenidos que creaste para una institución —esos son de ella— y los
            datos de personas sin cuenta, que no se pueden encontrar partiendo de
            una identidad. Si necesitas algo de eso, escríbelo en tu solicitud: hoy
            se atiende a mano.
          </p>
        </section>

        {/*
          * Sólo para quien administra membresías. No se pinta deshabilitado ni
          * con un «no tienes permiso»: quien tiene un rol que no gestiona ya sabe
          * dónde está y no hay salida que explicarle, así que un bloque apagado
          * sería ruido con forma de promesa.
          */}
        {canManageMemberships(ctx?.role) && ctx ? (
          <section className={styles.bloque} aria-labelledby="cuenta-config">
            <h2 id="cuenta-config" className={styles.bloqueTitulo}>
              <SlidersHorizontal
                className={styles.bloqueIcono}
                aria-hidden="true"
                focusable="false"
              />
              Configuración de tu organización
            </h2>
            <ul className={styles.destinos}>
              <li>
                <Link href="/memberships" className={styles.destinoTitulo}>
                  Membresías
                </Link>
                <span className={styles.destinoQue}>
                  Quién pertenece a tu organización y con qué rol.
                </span>
              </li>
              <li>
                <Link href="/units" className={styles.destinoTitulo}>
                  Estructura
                </Link>
                <span className={styles.destinoQue}>
                  La estructura interna: facultades, departamentos, laboratorios.
                </span>
              </li>
              <li>
                <Link
                  href={`/organizations/${ctx.organizationId}`}
                  className={styles.destinoTitulo}
                >
                  Ficha de {ctx.organizationName}
                </Link>
                <span className={styles.destinoQue}>
                  La ficha de tu organización en el directorio del ecosistema.
                </span>
              </li>
            </ul>
            <p className={styles.nota}>
              Guardar en cualquiera de esas pantallas no publica nada: cada una
              dice quién puede ver lo que se guarda.
            </p>
          </section>
        ) : null}
      </div>
    </div>
  );
}
