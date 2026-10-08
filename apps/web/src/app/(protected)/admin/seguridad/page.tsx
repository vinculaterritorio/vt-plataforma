/**
 * Seguridad — la postura de acceso del despliegue, y lo que NO se puede afirmar.
 *
 * ────────────────────────────────────────────────────── QUÉ ES Y QUÉ NO ES
 *
 * Es una pantalla de LECTURA. No configura el proveedor de identidad, no cambia
 * la duración de una sesión y no enciende ni apaga nada. Todo eso vive en
 * variables de entorno del despliegue, y un interruptor aquí sería un mando
 * desconectado: se movería y no pasaría nada.
 *
 * Por eso el bloque del segundo factor no tiene ni un control. Es la tentación
 * evidente —un panel de seguridad «tiene que» traer su casilla de MFA— y es
 * justo lo que convierte estas pantallas en teatro: una casilla que no puede
 * hacer nada, o peor, un «MFA: activo» que nadie ha comprobado. El factor lo
 * guarda el proveedor de identidad y no viaja hasta aquí; lo único honesto es
 * decir que no se sabe, decir por qué, y decir qué haría falta para saberlo.
 *
 * ─────────────────────────────────────── EL COLOR NO ES EL ÚNICO PORTADOR
 *
 * Cada bloque lleva tono en el borde izquierdo, un icono de forma distinta y la
 * palabra escrita. Quien no distinga el ámbar del rojo sigue viendo dos barras
 * distintas y sigue leyendo dos palabras distintas (CLAUDE.md, accesibilidad).
 *
 * ──────────────────────────────────────── LO QUE NO SE MUESTRA, Y ES ADREDE
 *
 * Ni un valor de configuración: de las variables sólo aparece el NOMBRE de las
 * que faltan. Y de las sesiones abiertas, sólo el conteo — quién las tiene
 * abiertas no es asunto de un panel de postura, y listarlas sería vigilancia.
 */

'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  DoorOpen,
  Fingerprint,
  Info,
  KeyRound,
  MapPin,
  ShieldAlert,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import { useSession } from '@/contexts/SessionContext';
import {
  getPosturaDeSeguridad,
  listarIncidentes,
  type PosturaDeSeguridad,
  type Incidente,
} from '@/services/security';
import styles from './page.module.css';
import { Cargando } from '@/components/Cargando';

type Tono = 'info' | 'aviso' | 'peligro' | 'neutro';

const CLASE_TONO: Record<Tono, string> = {
  info: styles.tonoInfo,
  aviso: styles.tonoAviso,
  peligro: styles.tonoPeligro,
  neutro: styles.tonoNeutro,
};

const CLASE_ICONO: Record<Tono, string> = {
  info: styles.iconoInfo,
  aviso: styles.iconoAviso,
  peligro: styles.iconoPeligro,
  neutro: styles.iconoNeutro,
};

/** La palabra que acompaña al tono. Sin ella el tono sería sólo color. */
const PALABRA_TONO: Record<Tono, string> = {
  info: 'Informativo',
  aviso: 'Atención',
  peligro: 'Riesgo',
  neutro: 'Estado',
};

/**
 * El estado del segundo factor, traducido a tono y a forma.
 *
 * `no_aplicable` es informativo: no hay nada roto. Los otros dos son avisos —no
 * peligros—: significan que hay una pregunta sin respuesta, no un agujero
 * confirmado. Llamarlos «riesgo» sería tan deshonesto como llamarlos «activo».
 */
const TONO_MFA: Record<PosturaDeSeguridad['segundoFactor']['estado'], Tono> = {
  no_aplicable: 'info',
  no_gestionable: 'aviso',
  no_verificable: 'aviso',
};

const ICONO_MFA: Record<
  PosturaDeSeguridad['segundoFactor']['estado'],
  LucideIcon
> = {
  no_aplicable: Info,
  no_gestionable: Fingerprint,
  no_verificable: AlertTriangle,
};

const MODO_IDP: Record<
  PosturaDeSeguridad['proveedorDeIdentidad']['modo'],
  string
> = {
  mock: 'Simulado (entorno de pruebas)',
  oidc: 'OpenID Connect',
  sin_configurar: 'Sin configurar',
};

/**
 * Segundos a unidades humanas. «43 200 segundos» no es una duración que nadie
 * pueda juzgar; «12 horas» sí. Se redondea hacia abajo a la unidad exacta y sólo
 * cuando divide justo: 5 400 segundos son «1 hora 30 minutos», no «1 hora».
 */
export function enUnidadesHumanas(segundos: number): string {
  if (!Number.isFinite(segundos) || segundos < 0) return 'No informada';
  if (segundos === 0) return 'Sin duración: caduca de inmediato';

  const dias = Math.floor(segundos / 86400);
  const horas = Math.floor((segundos % 86400) / 3600);
  const minutos = Math.floor((segundos % 3600) / 60);
  const restoSegundos = segundos % 60;

  const partes: string[] = [];
  if (dias) partes.push(dias === 1 ? '1 día' : `${dias} días`);
  if (horas) partes.push(horas === 1 ? '1 hora' : `${horas} horas`);
  if (minutos) partes.push(minutos === 1 ? '1 minuto' : `${minutos} minutos`);
  if (restoSegundos && !dias && !horas)
    partes.push(
      restoSegundos === 1 ? '1 segundo' : `${restoSegundos} segundos`,
    );

  return partes.join(' ');
}

function Bloque({
  id,
  tono,
  icono: Icono,
  titulo,
  estado,
  children,
}: {
  id: string;
  tono: Tono;
  icono: LucideIcon;
  titulo: string;
  /**
   * El estado crudo que devolvió el servidor, publicado como `data-estado`.
   *
   * No lo lee ninguna hoja de estilos: lo lee la prueba de navegador. El titular
   * del bloque lo escribe el API y puede cambiar de redacción sin avisar; el
   * estado es del contrato y no cambia sin que cambie el contrato. Sin este
   * enganche, comprobar «que nadie vea MFA activo» acabaría siendo una búsqueda
   * de subcadenas en prosa, que es una prueba decorativa.
   */
  estado?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={`${styles.bloque} ${CLASE_TONO[tono]}`}
      aria-labelledby={id}
      data-estado={estado}
    >
      <h2 id={id} className={styles.bloqueTitulo}>
        <Icono
          className={`${styles.bloqueIcono} ${CLASE_ICONO[tono]}`}
          aria-hidden="true"
          focusable="false"
        />
        {titulo}
      </h2>
      {children}
    </section>
  );
}

export default function SeguridadPage() {
  const { session, loading } = useSession();
  const [postura, setPostura] = useState<PosturaDeSeguridad | null>(null);
  /*
   * `null` es «no se pudo preguntar» y `[]` es «no hay ninguno». Son cosas
   * distintas y la pantalla dice cuál: un registro de incidentes que enseña una
   * lista vacía cuando la consulta falló afirma que no ha pasado nada.
   */
  const [incidentes, setIncidentes] = useState<Incidente[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [consultando, setConsultando] = useState(true);

  useEffect(() => {
    if (!session?.platformAdmin) {
      setConsultando(false);
      return;
    }
    let vigente = true;
    setConsultando(true);
    void listarIncidentes()
      .then(setIncidentes)
      .catch(() => setIncidentes(null));
    getPosturaDeSeguridad()
      .then((datos) => {
        if (!vigente) return;
        setPostura(datos);
        setError(null);
      })
      .catch(() => {
        if (!vigente) return;
        /*
         * Un mensaje que dice qué pasó y qué hacer, sin código ni nombre de
         * servicio: el de la excepción habla de rutas y de HTTP, y eso no le
         * dice a nadie qué hacer a continuación.
         */
        setError(
          'No se pudo leer la postura de seguridad: el servidor no respondió a esta consulta. ' +
            'Vuelve a cargar la página. Si sigue igual, es que este despliegue todavía no publica ' +
            'esa información, y hasta entonces esta pantalla no puede afirmar nada.',
        );
        setPostura(null);
      })
      .finally(() => {
        if (vigente) setConsultando(false);
      });
    return () => {
      vigente = false;
    };
  }, [session?.platformAdmin]);

  // Sólo la PRIMERA carga de sesión tapa (#311). Cambiar de contexto vuelve a
  // poner `loading` en true con la sesión ya presente, y tapar entonces
  // desmontaría la pantalla entera. Mismo criterio que `SessionGuard`.
  if (loading && !session) {
    return <Cargando />;
  }

  if (!session?.platformAdmin) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Seguridad</h1>
        <p className={styles.caption}>
          Esta pantalla es de quien administra la plataforma: informa de cómo se
          autentica el despliegue entero, no de tu organización. Si buscabas tu
          propia sesión, está en{' '}
          <Link href="/cuenta">Cuenta y sesión</Link>. Si necesitas este
          acceso, pídeselo a quien administra la plataforma.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Seguridad</h1>
        <p className={styles.caption}>
          Postura de acceso de la plataforma: cómo se autentica, cuánto dura una
          sesión y qué NO puede afirmar este panel. Aquí no se configura el
          proveedor de identidad; se informa de él.
        </p>
      </div>

      {consultando ? (
        <Cargando variante="linea">Consultando la postura de seguridad…</Cargando>
      ) : error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : postura ? (
        <div className={styles.bloques}>
          <Bloque
            id="seg-mfa"
            tono={TONO_MFA[postura.segundoFactor.estado]}
            icono={ICONO_MFA[postura.segundoFactor.estado]}
            titulo={postura.segundoFactor.titular}
            estado={postura.segundoFactor.estado}
          >
            <p className={styles.parrafo}>{postura.segundoFactor.detalle}</p>
            <p className={styles.rotulo}>Qué haría falta</p>
            <p className={styles.parrafo}>
              {postura.segundoFactor.queHaceFalta}
            </p>
            <p className={styles.nota}>
              {PALABRA_TONO[TONO_MFA[postura.segundoFactor.estado]]}. Este
              bloque no tiene controles porque no hay nada que esta plataforma
              pueda encender: el segundo factor lo administra el proveedor de
              identidad.
            </p>
          </Bloque>

          <Bloque
            id="seg-idp"
            tono={
              postura.proveedorDeIdentidad.modo === 'sin_configurar'
                ? 'aviso'
                : 'neutro'
            }
            icono={KeyRound}
            titulo="Proveedor de identidad"
          >
            <dl className={styles.datos}>
              <dt>Modo</dt>
              <dd>{MODO_IDP[postura.proveedorDeIdentidad.modo]}</dd>
              <dt>Emisor</dt>
              <dd>{postura.proveedorDeIdentidad.emisor || 'No informado'}</dd>
              <dt>Conexión</dt>
              <dd>{postura.proveedorDeIdentidad.conexion || 'No informada'}</dd>
              <dt>Alta automática</dt>
              <dd>
                {postura.proveedorDeIdentidad.altaAutomatica
                  ? 'Sí: la primera vez que alguien entra, su identidad se crea sola.'
                  : 'No: una identidad tiene que existir antes de que su persona pueda entrar.'}
              </dd>
            </dl>

            {postura.proveedorDeIdentidad.modo === 'sin_configurar' ? (
              <>
                <p className={styles.rotulo}>Configuración que falta</p>
                {postura.proveedorDeIdentidad.faltan.length > 0 ? (
                  <ul className={styles.faltan}>
                    {postura.proveedorDeIdentidad.faltan.map((v) => (
                      <li key={v} className={styles.variable}>
                        {v}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.parrafo}>
                    El servidor dice que el proveedor está sin configurar y no
                    nombró ninguna variable. Sin ese detalle, esta pantalla no
                    puede decirte cuál falta.
                  </p>
                )}
              </>
            ) : null}

            <p className={styles.nota}>
              Ahí arriba están los NOMBRES de las variables, nunca sus valores.
              Esta pantalla no muestra secretos y tampoco los pide: la
              configuración se cambia en el despliegue, no desde aquí.
            </p>
          </Bloque>

          <Bloque id="seg-sesion" tono="neutro" icono={Timer} titulo="Sesión">
            <dl className={styles.datos}>
              <dt>Por inactividad</dt>
              <dd>
                {enUnidadesHumanas(postura.sesion.inactividadSegundos)}
                <span className={styles.que}>
                  Se empuja hacia adelante con cada petición.
                </span>
              </dd>
              <dt>Duración absoluta</dt>
              <dd>
                {enUnidadesHumanas(postura.sesion.absolutaSegundos)}
                <span className={styles.que}>
                  Ésta no se empuja: cumplido el plazo hay que volver a entrar.
                </span>
              </dd>
              <dt>Cookie HttpOnly</dt>
              <dd>
                {postura.sesion.cookieHttpOnly ? 'Sí' : 'No'}
                <span className={styles.que}>
                  Impide que un script de la página lea la cookie de sesión, que
                  es como se roba una sesión con un XSS.
                  {postura.sesion.cookieHttpOnly
                    ? null
                    : ' Aquí está apagada, así que esa protección no está puesta.'}
                </span>
              </dd>
              <dt>Cookie SameSite</dt>
              <dd>
                {postura.sesion.cookieSameSite || 'No informado'}
                <span className={styles.que}>
                  Impide que otro sitio provoque peticiones con tu sesión puesta
                  (CSRF).
                </span>
              </dd>
              <dt>Cookie Secure</dt>
              <dd>
                {postura.sesion.cookieSecure ? 'Sí' : 'No'}
                <span className={styles.que}>
                  Impide que la cookie viaje por una conexión sin cifrar, donde
                  cualquiera en la red la vería.
                  {postura.sesion.cookieSecure
                    ? null
                    : ' Aquí está apagada. En un despliegue servido por HTTPS tiene que estar encendida; con HTTP no puede estarlo, y por eso en local sale así.'}
                </span>
              </dd>
            </dl>
            <p className={styles.nota}>
              Sesiones abiertas ahora mismo: {postura.sesion.abiertasAhora}. Es
              un conteo, no un listado de personas: aquí no se identifica a
              nadie ni se puede cerrar la sesión de otro.
            </p>
          </Bloque>

          <Bloque
            id="seg-dev"
            tono={postura.accesoDeDesarrollo.habilitado ? 'peligro' : 'neutro'}
            icono={
              postura.accesoDeDesarrollo.habilitado ? ShieldAlert : DoorOpen
            }
            titulo={
              postura.accesoDeDesarrollo.habilitado
                ? 'Acceso de desarrollo: ENCENDIDO'
                : 'Acceso de desarrollo'
            }
          >
            {postura.accesoDeDesarrollo.habilitado ? (
              <p className={styles.parrafo}>
                La variable{' '}
                <span className={styles.variable}>
                  {postura.accesoDeDesarrollo.variable}
                </span>{' '}
                está encendida en este despliegue: permite iniciar sesión sin
                autenticarse. En producción tiene que estar apagada.
              </p>
            ) : (
              <p className={styles.parrafo}>
                <span className={styles.variable}>
                  {postura.accesoDeDesarrollo.variable}
                </span>{' '}
                está apagada. No hay atajo de acceso sin autenticación.
              </p>
            )}
          </Bloque>

          <Bloque
            id="seg-donde"
            tono="neutro"
            icono={MapPin}
            titulo="Dónde se opera"
          >
            <ul className={styles.destinos}>
              <li>
                <Link href="/admin/users" className={styles.destinoTitulo}>
                  Personas
                </Link>
                <span className={styles.que}>
                  El directorio de identidades: quién existe y a quién se ha
                  desactivado.
                </span>
              </li>
              <li>
                <Link href="/admin" className={styles.destinoTitulo}>
                  Plataforma
                </Link>
                <span className={styles.que}>
                  Alta de organizaciones y modo soporte: actuar en un tenant sin
                  inventarse una membresía.
                </span>
              </li>
              <li>
                <Link href="/admin/dashboard" className={styles.destinoTitulo}>
                  Panel de plataforma
                </Link>
                <span className={styles.que}>
                  Cifras del despliegue y auditoría de organizaciones y
                  membresías.
                </span>
              </li>
              <li>
                <Link href="/admin#consumo-ia" className={styles.destinoTitulo}>
                  Consumo de IA
                </Link>
                <span className={styles.que}>
                  Cuánto se ha gastado en los agentes, por agente, desde el
                  registro de interacciones.
                </span>
              </li>
              <li>
                <Link href="/memberships" className={styles.destinoTitulo}>
                  Membresías
                </Link>
                <span className={styles.que}>
                  Quién pertenece al contexto activo y con qué rol. Necesita
                  contexto y un rol que administre; la capacidad de plataforma
                  no lo sustituye.
                </span>
              </li>
            </ul>
          </Bloque>

          {/*
            EL REGISTRO DE INCIDENTES — VT-SEC-IR-001, y la obligación de
            notificación de la Ley 21.719.

            Las tres rutas de `/admin/incidents` existían desde la migración 0043 y
            NINGUNA pantalla las alcanzaba: medido el 19-09-2026, cero archivos del
            front mencionaban `incidents`. Un registro que sólo se opera con `curl`
            no es un registro: es una tabla.

            Va aquí y no en pantalla propia porque es la página de seguridad de la
            plataforma, que es donde alguien mira cuando algo pasó.
          */}
          <Bloque
            id="seg-incidentes"
            tono={
              incidentes === null
                ? 'neutro'
                : incidentes.some(
                      (i) => i.status !== 'cerrado' && i.notificationDecision === 'pendiente',
                    )
                  ? 'aviso'
                  : 'neutro'
            }
            icono={ShieldAlert}
            titulo="Incidentes de seguridad"
          >
            {incidentes === null ? (
              <p className={styles.nota}>
                No se pudo consultar el registro de incidentes. Que no se vea no
                significa que no haya: vuelve a cargar antes de darlo por vacío.
              </p>
            ) : incidentes.length === 0 ? (
              <p className={styles.nota}>
                Ninguno registrado. Se registran desde el API; esta pantalla los lee.
              </p>
            ) : (
              <ul className={styles.destinos}>
                {incidentes.slice(0, 10).map((i) => (
                  <li key={i.id}>
                    <span className={styles.destinoTitulo}>{i.title}</span>
                    <span className={styles.que}>
                      {`${i.severity} · ${i.status}`}
                      {/*
                        LO QUE ESTA PANTALLA EXISTE PARA DECIR.

                        Un incidente abierto sin decidir si hay que notificarlo es
                        exactamente el hueco que `data/privacidad.md` §4 señalaba.
                        Decirlo aquí es la diferencia entre tener el dato y que
                        alguien lo mire.
                      */}
                      {i.notificationDecision === 'pendiente'
                        ? ' · sin decidir si hay que notificar a la Agencia'
                        : i.notificationDecision === 'notificada'
                          ? ' · notificada a la Agencia'
                          : ' · se decidió que no corresponde notificar'}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {/*
              El plazo legal NO se pinta calculado. Está sin decidir (P-04) y
              enseñar una fecha inventada sería afirmar cuándo vence algo que nadie
              ha fijado.
            */}
            <p className={styles.nota}>
              El plazo para notificar a la Agencia no está fijado en este producto:
              es una cifra de la norma y su validación es legal. Lo que sí impide el
              sistema es cerrar un incidente sin haber decidido.
            </p>
          </Bloque>
        </div>
      ) : null}
    </div>
  );
}
