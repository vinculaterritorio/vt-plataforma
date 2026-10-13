/**
 * Session context — manages authentication and active context
 * Reads vt_sid cookie; revalidates on context change
 */

'use client';

import {
  createContext,
  useContext,
  ReactNode,
  useCallback,
  useRef,
  useState,
  useEffect,
} from 'react';
import { usePathname } from 'next/navigation';
import type { Session } from '@/services/session';
import {
  getSession,
  getContexts,
  activateContext as activateContextApi,
} from '@/services/session';
import { actAsOrganization as actAsOrganizationApi } from '@/services/platform';
import { marcarRotacionDeSesion } from '@/services/api';
import { esRutaPublica } from '@/rutas-publicas';

/**
 * Por qué la sesión está sin contexto y la aplicación no abrió uno sola (#337):
 *
 *   · `ya-no-disponible`: al LLEGAR, hubo un último contexto y esa membresía ya
 *     no está vigente (revocada, suspendida o vencida). No se abre otro en su
 *     lugar.
 *   · `no-se-pudo-abrir`: al LLEGAR, estaba disponible y abrirlo falló.
 *   · `contexto-perdido`: la pestaña TENÍA un contexto y lo perdió a mitad de
 *     sesión —la membresía en la que estaba dejó de estar vigente—. No se abre
 *     ninguno, tampoco el último que el servidor recuerde: abrir sola un
 *     contexto es cosa de la llegada, no de mitad del trabajo.
 */
export type MotivoSinAbrir = 'ya-no-disponible' | 'no-se-pudo-abrir' | 'contexto-perdido';

interface SessionContextType {
  session: Session | null;
  loading: boolean;
  /**
   * La sesión llegó SIN contexto y la aplicación está activando sola el último
   * que la persona usó (B-04). Mientras sea true no se le pide que elija: se
   * está eligiendo por ella. Pasa a false cuando ese intento termina, salga
   * como salga.
   *
   * Sólo es true si el SERVIDOR dijo que ese último contexto sigue disponible
   * (#337): «Abriendo tu último contexto…» no se anuncia cuando no se va a
   * abrir ninguno.
   */
  eligiendoContexto: boolean;
  /**
   * La sesión está sin contexto y la aplicación NO abrió uno por un motivo que
   * la persona tiene que saber (#337): al llegar, el último no estaba o no se
   * pudo abrir; o a mitad de sesión perdió el que tenía. `null` si lo abrió, si
   * todavía lo intenta, o si no había ninguno que abrir —quien nunca activó un
   * contexto no ha perdido nada: sólo elige—.
   */
  ultimoContextoSinAbrir: MotivoSinAbrir | null;
  error: Error | null;
  /** Devuelve la sesión recargada para poder decidir sin esperar al re-render. */
  refreshSession: () => Promise<Session | null>;
  activateContext: (_membershipId: string) => Promise<void>;
  actAsOrganization: (_organizationId: string) => Promise<void>;
}

export const SessionContext = createContext<SessionContextType | null>(null);

export function useOptionalSession(): SessionContextType | null {
  return useContext(SessionContext);
}

/**
 * ¿Dijo el SERVIDOR que hay un último contexto y que sigue disponible? (#337)
 *
 * Las dos cosas las afirma `GET /session`; aquí no se deduce nada. Hasta el
 * 13-10-2026 la pregunta era «¿hay una última ORGANIZACIÓN y algún contexto
 * disponible?», y con eso la aplicación abría la primera membresía de esa
 * organización: quien tenía dos volvía con el rol de la otra.
 *
 * Con un API que no manda estos campos la respuesta es «no»: no se sabe, y con
 * «no se sabe» se pide elegir.
 */
function hayUltimoContextoQueAbrir(session: Session): boolean {
  return Boolean(session.lastMembershipId) && session.lastMembershipAvailable === true;
}

/**
 * Pantallas donde el contexto lo decide LA PANTALLA y el proveedor no abre
 * ninguno por su cuenta: dos dueños para una misma decisión es una carrera.
 *
 *   · `/contexto` ofrece las membresías y espera (con una sola, la activa ella).
 *   · `/auth/callback` —el retorno del acceso— lee la sesión y, si llega sin
 *     contexto, entrega la decisión a `/contexto`. Hasta el 13-10-2026 no estaba
 *     aquí (H4 del CONTRA de #337): el proveedor veía la sesión sin contexto y
 *     abría el último MIENTRAS la pantalla navegaba al selector. Medido en
 *     `__tests__/ultimo-contexto.test.tsx`: un `POST …/activate` y un
 *     `router.replace('/contexto?…')` a la vez.
 */
function laPantallaDecideElContexto(pathname: string | null): boolean {
  if (!pathname) return false;
  return pathname.startsWith('/contexto') || pathname.startsWith('/auth/callback');
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  /*
   * Candado de la auto-activacion — el bucle de ingreso en local salia de aqui.
   *
   * `next.config.js` tiene `reactStrictMode: true`, asi que EN DESARROLLO React
   * invoca cada efecto DOS veces a proposito. Las dos invocaciones veian el
   * mismo `session.activeContext` nulo -el estado no ha cambiado todavia- y las
   * dos mandaban `POST /contexts/actions/activate` con el MISMO sid.
   *
   * Activar rota el identificador, que es la defensa contra fijacion de sesion.
   * La primera llamada rotaba; la segunda llegaba con un sid ya muerto y
   * recibia 401; el `apiClient` traduce cualquier 401 a «tu sesion caduco» y te
   * manda a /login. Es decir: ENTRAR TE EXPULSABA, y solo en local, porque en
   * produccion StrictMode no duplica nada.
   *
   * Medido en el log de la API el 16-09-2026:
   *   13:45:19.460  sesion creada (la rotacion salio bien)
   *   13:45:19.485  POST /contexts/actions/activate -> 401  (25 ms despues)
   *
   * Un `useRef` y no un `useState`: tiene que ser sincrono. Con estado, las dos
   * invocaciones leen el valor viejo antes del re-render y el candado no cierra.
   *
   * La cabecera de `context.controller.ts` ya habia medido esta carrera con dos
   * peticiones simultaneas del mismo sid y la atribuyo a un doble clic. No hacia
   * falta doble clic: la mandaba el front solo.
   */
  const autoActivacionIntentada = useRef(false);
  /** El intento terminó —activó, no había a cuál volver o falló—. */
  const [autoActivacionResuelta, setAutoActivacionResuelta] = useState(false);
  /**
   * Cómo terminó ese intento cuando NO abrió nada y hay algo que contar (#337).
   * Se borra en cuanto hay un contexto activo: es el aviso de una llegada, no
   * un estado de la sesión.
   */
  const [ultimoSinAbrir, setUltimoSinAbrir] = useState<MotivoSinAbrir | null>(null);
  /*
   * ¿Ha tenido esta pestaña un contexto activo alguna vez? (H2 del CONTRA de #337)
   *
   * LA AUTO-ACTIVACIÓN ES SÓLO PARA LA LLEGADA SIN CONTEXTO. El candado de
   * arriba no bastaba para decirlo: sólo se cierra cuando la pestaña llega sin
   * contexto. Si llegaba CON uno, seguía abierto; y si después se lo revocaban
   * —habiendo usado la persona otra membresía en otra sesión—, el servidor
   * ofrecía esa otra como «la última» y esta pestaña decía «Abriendo tu último
   * contexto…» y la pasaba sola, sin decirle que la suya ya no estaba.
   *
   * Estado y no `ref`: lo leen `eligiendoContexto` y el aviso, que se DERIVAN
   * en el render, y tiene que valer en el mismo render en que llega la sesión
   * sin contexto. Se enciende junto con `setSession`, en la misma tanda, y sólo
   * se apaga si la pestaña pasa a ser de otra identidad (abajo).
   *
   * RECARGAR ES LLEGAR (N2 del CONTRA; decisión abierta, va al concilio). Esto
   * es memoria de la PESTAÑA y no sobrevive a una recarga. Quien perdió su
   * contexto y ve «no abrimos otro por ti», si pulsa F5 LLEGA: la sesión viene
   * sin contexto, el servidor ofrece como último el que usó en otra sesión, y
   * se le abre. Hoy es así a propósito —no hay dónde recordar entre cargas que
   * ese contexto se perdió sin guardarlo fuera de la pestaña o sin que lo diga
   * el servidor— y está fijado en `__tests__/ultimo-contexto.test.tsx` («N2 ·
   * recargar es llegar»), para que cambiarlo sea una decisión y no un descuido.
   */
  const [tuvoContexto, setTuvoContexto] = useState(false);
  /*
   * DE QUIÉN es la llegada que esta pestaña recuerda (N3 del CONTRA de #337).
   *
   * Los cuatro de arriba —el candado, cómo terminó el intento, el aviso y si
   * tuvo contexto— cuentan lo que le pasó a UNA persona al llegar, y ninguno
   * decía a cuál. La pestaña sobrevive a la sesión: si en otra pestaña del
   * mismo navegador se cierra la sesión y entra otra persona, la siguiente
   * lectura de ésta trae a alguien distinto, y se le decía «el contexto en el
   * que estabas ya no está disponible: la membresía con la que estabas
   * trabajando dejó de estar vigente». Nunca estuvo en ninguno.
   *
   * La identidad —no la persona— porque las membresías, y con ellas «el último
   * contexto», son de la identidad (`membership.vt_identity_id`).
   *
   * Cuando la sesión que llega es de OTRA identidad es una LLEGADA, entera: se
   * olvida todo lo de la anterior y vale la regla de quien llega, incluida la
   * de abrirle SU último contexto. Se guarda la última identidad VISTA, no la
   * de la sesión de ahora, para que un 401 de por medio no la borre.
   */
  const identidadDeLaLlegada = useRef<string | null>(null);

  /*
   * ────────────── LA SESIÓN ES DEL SERVIDOR: QUIÉN PUEDE ESCRIBIRLA, Y CUÁNDO (#321)
   *
   * Este estado vive POR ENCIMA de la `key` con la que el `Shell` remonta el
   * contenido, así que remontar no lo limpia: una respuesta que llega tarde se
   * queda. Hasta el 05-10-2026 cada operación hacía `setSession` con lo que le
   * llegara y cuando le llegara, y eso daba cuatro defectos, los cuatro
   * reproducidos con promesas controladas en
   * `__tests__/cambiar-contexto-respuestas-tardias.test.tsx`:
   *
   *   1. Un `GET /session` lanzado ANTES de activar y entregado DESPUÉS devolvía
   *      la barra al contexto anterior con el servidor ya en el nuevo: el
   *      contenido se remontaba con la clave vieja y pintaba datos del contexto
   *      nuevo rotulados con el anterior.
   *   2. Si esa lectura volvía como 401 —voló con el sid que la activación
   *      rotó—, `setSession(null)` y `SessionGuard` expulsaba a /login a alguien
   *      que acababa de cambiar de contexto.
   *   3. Dos activaciones solapadas (A→B→A): ganaba la respuesta que llegara la
   *      última, que no es necesariamente la última que el servidor aplicó.
   *   4. `loading` era un booleano: una lectura que terminaba lo ponía en false
   *      con una activación todavía en vuelo, y el selector volvía a habilitar
   *      sus opciones para un segundo clic.
   *
   * Tres reglas, y ninguna es un temporizador:
   *
   *   · LAS ESCRITURAS VAN EN FILA. Activar rota el sid; dos a la vez con el
   *     mismo sid son la carrera que `context.controller.ts` ya midió. La
   *     segunda sale cuando la primera volvió, así que el orden en el servidor
   *     es el orden en que la persona pulsó, y la última respuesta es la verdad.
   *   · UNA LECTURA QUE SE CRUZÓ CON UNA ESCRITURA NO SE CREE, ni si trae
   *     sesión ni si trae 401: no se sabe si el servidor la atendió antes o
   *     después del cambio. Se tira y se vuelve a preguntar cuando la fila de
   *     escrituras se vació.
   *   · `loading` ES UN CONTADOR: sólo baja a false cuando no queda nada en
   *     vuelo.
   */
  /** Sube al empezar y al terminar cada escritura: «época» de la sesión. */
  const epoca = useRef(0);
  /** La última lectura lanzada: una más vieja no pisa a una más nueva. */
  const ultimaLectura = useRef(0);
  /** La fila de escrituras. Nunca rechaza: cada eslabón traga su fallo. */
  const filaDeEscrituras = useRef<Promise<void>>(Promise.resolve());
  const enVuelo = useRef(0);
  /*
   * Para quien YA volaba cuando el mundo cambió (H3 del CONTRA de #337). La
   * auto-activación pregunta por los contextos y, a la vuelta, tiene que saber
   * dos cosas que su `session` —la del render en que nació— no le dice:
   *
   *   · qué fue lo ÚLTIMO que contestó el servidor sobre la sesión;
   *   · si la persona INTENTÓ elegir a mano, haya vuelto su petición o no. Una
   *     activación a mano que todavía vuela no ha cambiado la sesión, y sin
   *     saberlo la del «último» se encolaba detrás de ella y ganaba.
   *
   * Son `ref` porque se leen desde una función en vuelo, no desde el render.
   */
  const sesionAlDia = useRef<Session | null>(null);
  /*
   * ¿Intentó la persona elegir a mano en ESTA llegada? (H3 y N6 del CONTRA)
   *
   * REGLA: cualquier intento de elegir a mano, salga bien o mal, cancela la
   * auto-activación de esa llegada. Quien eligió —o lo intentó— ya está
   * decidiendo; abrirle después «el último» es decidir por ella.
   *
   * Hasta el 13-10-2026 esto era una cuenta de escrituras pedidas, que la
   * auto-activación comparaba con la que había AL PREGUNTAR por los contextos.
   * Sólo veía lo que pasaba mientras la lista volaba. Un intento ANTERIOR
   * —cuando el efecto todavía no había arrancado: otra lectura de la sesión en
   * vuelo, o la persona en `/contexto`, donde decide la pantalla— ya estaba
   * dentro de esa línea base; y si además había fallado, la sesión seguía sin
   * contexto y el efecto abría «el último» después (N6).
   *
   * No cuenta la activación que manda la propia auto-activación: por eso ella
   * usa `activar` y lo que se expone a las pantallas es `activateContext`.
   */
  const eligioAMano = useRef(false);

  /**
   * El único sitio donde se escribe la sesión: estado y `ref`, a la vez. Y por
   * eso el único donde se ve entrar a OTRA identidad (`identidadDeLaLlegada`).
   */
  const fijarSesion = useCallback((data: Session | null) => {
    if (data) {
      const anterior = identidadDeLaLlegada.current;
      identidadDeLaLlegada.current = data.identityId;
      if (anterior !== null && anterior !== data.identityId) {
        // Llegada nueva. Va en la misma tanda que `setSession`: no hay ningún
        // render con la sesión de una persona y la memoria de la otra.
        autoActivacionIntentada.current = false;
        eligioAMano.current = false;
        setAutoActivacionResuelta(false);
        setUltimoSinAbrir(null);
        setTuvoContexto(false);
      }
    }
    sesionAlDia.current = data;
    setSession(data);
  }, []);

  const empezar = useCallback(() => {
    enVuelo.current += 1;
    setLoading(true);
  }, []);
  const terminar = useCallback(() => {
    enVuelo.current = Math.max(0, enVuelo.current - 1);
    if (enVuelo.current === 0) setLoading(false);
  }, []);

  const refreshSession = useCallback(async (): Promise<Session | null> => {
    const turno = ++ultimaLectura.current;
    empezar();
    try {
      for (;;) {
        // Con una escritura en la fila no se pregunta: lo que conteste el
        // servidor ahora puede ser de antes o de después del cambio.
        let fila: Promise<void>;
        do {
          fila = filaDeEscrituras.current;
          await fila;
        } while (fila !== filaDeEscrituras.current);

        const epocaAlSalir = epoca.current;
        let data: Session | null = null;
        let fallo: Error | null = null;
        try {
          data = await getSession();
        } catch (err) {
          fallo = err instanceof Error ? err : new Error('Failed to load session');
        }
        // Se cruzó con una escritura: lo que trajo —sesión o 401— no vale. Se
        // vuelve arriba, a esperar la fila y a preguntar con la cookie definitiva.
        if (epoca.current !== epocaAlSalir) continue;

        if (turno === ultimaLectura.current) {
          fijarSesion(data);
          setError(fallo);
          if (data?.activeContext) {
            // Con un contexto activo, lo que pasó al llegar ya no es noticia.
            setUltimoSinAbrir(null);
            setTuvoContexto(true);
          }
        }
        return data;
      }
    } finally {
      terminar();
    }
  }, [empezar, terminar, fijarSesion]);

  /** Mete una escritura en la fila y deja en la sesión lo que el servidor contestó. */
  const escribir = useCallback(
    async (operacion: () => Promise<Session>, mensajeDeFallo: string): Promise<void> => {
      empezar();
      const anterior = filaDeEscrituras.current;
      const esta = (async () => {
        await anterior;
        epoca.current += 1;
        try {
          const data = await operacion();
          fijarSesion(data);
          setError(null);
          // La persona ya está en un contexto: el aviso de la llegada sobra.
          setUltimoSinAbrir(null);
          if (data.activeContext) setTuvoContexto(true);
        } finally {
          epoca.current += 1;
        }
      })();
      // El eslabón de la fila no rechaza: el fallo de una no bloquea a la siguiente.
      filaDeEscrituras.current = esta.then(
        () => undefined,
        () => undefined,
      );
      try {
        await esta;
      } catch (err) {
        setError(err instanceof Error ? err : new Error(mensajeDeFallo));
        throw err;
      } finally {
        terminar();
      }
    },
    [empezar, terminar, fijarSesion],
  );

  /** Activa una membresía, la pida quien la pida. La auto-activación usa ÉSTA. */
  const activar = useCallback(
    async (membershipId: string) => {
      // Activar rota el sid: las peticiones que ya volaban con la cookie
      // anterior van a recibir 401, y ese 401 no es una sesion caducada. La
      // ventana se abre YA —también mientras espera su turno en la fila— y se
      // cierra cuando esta activación terminó.
      const cerrarVentana = marcarRotacionDeSesion();
      try {
        await escribir(() => activateContextApi(membershipId), 'Failed to activate context');
      } finally {
        cerrarVentana();
      }
    },
    [escribir],
  );

  /**
   * Alguien de fuera del proveedor —la persona en el selector, o la pantalla
   * `/contexto`, que decide por su cuenta— toma la decisión del contexto (N6).
   * Se apunta AL PEDIRLO, antes de saber cómo sale, y deja la auto-activación
   * de esta llegada cancelada de las tres maneras en que alguien la mira:
   *
   *   · el candado cerrado: si el efecto todavía no arrancó, ya no arranca;
   *   · `eligioAMano`: si ya vuela, a la vuelta de la lista no activa nada;
   *   · resuelta: la pantalla no dice «Abriendo tu último contexto…», que
   *     sería falso —nadie lo está abriendo— y, con el candado cerrado, no
   *     dejaría de decirlo nunca.
   */
  const tomaLaDecision = useCallback(() => {
    autoActivacionIntentada.current = true;
    eligioAMano.current = true;
    setAutoActivacionResuelta(true);
  }, []);

  const activateContext = useCallback(
    async (membershipId: string) => {
      tomaLaDecision();
      await activar(membershipId);
    },
    [activar, tomaLaDecision],
  );

  const actAsOrganization = useCallback(
    async (organizationId: string) => {
      tomaLaDecision();
      await escribir(() => actAsOrganizationApi(organizationId), 'Failed to act as organization');
    },
    [escribir, tomaLaDecision],
  );

  // Load session on mount
  /*
   * En una ruta pública NO se pregunta.
   *
   * Este proveedor vive en el layout RAÍZ, así que envuelve también la landing.
   * Preguntar ahí devuelve 401 a un visitante anónimo y el navegador lo escribe
   * en la consola —un error que no se puede capturar: lo emite la capa de red,
   * no la promesa—. Lo cazó `pantallas.spec.ts > / monta sin errores`.
   *
   * `loading` pasa a false en el mismo golpe: si se dejara en true, cualquier
   * componente público que mire ese estado se quedaría esperando para siempre.
   */
  useEffect(() => {
    if (esRutaPublica(pathname)) {
      fijarSesion(null);
      setLoading(false);
      return;
    }
    refreshSession();
  }, [refreshSession, fijarSesion, pathname]);

  /**
   * B-04 y #337: al llegar sin contexto, abrir el ÚLTIMO que la persona usó.
   *
   * ──────────────────────────── CUÁL ES «EL ÚLTIMO» LO DICE EL SERVIDOR (#337)
   *
   * Un contexto es una membresía. Hasta el 13-10-2026 esto buscaba, en la lista
   * de contextos, el primero cuya ORGANIZACIÓN fuera la última usada
   * (`lastOrganizationId`). Con dos membresías en la misma organización «la
   * primera» no es la que se usó: medido en navegador el 05-10 (#321), María
   * salió como gestora institucional y volvió como representante empresarial,
   * tres corridas de tres, con la pantalla diciendo «Abriendo tu último
   * contexto…». El orden de esa lista, además, lo podía mover la propia
   * activación (ver `membresiasVigentes` en `context.controller.ts`).
   *
   * Ahora no se deduce nada aquí:
   *
   *   · `GET /session` dice si hay una última membresía y si sigue disponible;
   *     sin eso no se intenta.
   *   · `GET /contexts` marca cuál es (`lastUsed`), y se abre ESA.
   *   · Si la última ya no está vigente no se abre ninguna —tampoco otra de la
   *     misma organización— y se dice (`ultimoContextoSinAbrir`).
   *   · Si la marca no es exactamente una, no se elige entre ellas.
   *
   * Lo que se manda a activar es el identificador que el servidor acaba de
   * marcar, y el servidor lo revalida contra las membresías activas de la
   * identidad (ADR-026).
   *
   * ──────────────────────────────────── Y SÓLO AL LLEGAR, NUNCA A MITAD DE SESIÓN
   *
   * Una pestaña que ya tuvo un contexto y lo pierde —le revocan la membresía en
   * la que estaba— no abre otro, aunque el servidor ofrezca un «último»
   * disponible que la persona usó en otra sesión (`tuvoContexto`). Cambiarle el
   * contexto a alguien en mitad de su trabajo sin que lo pida es justo lo que
   * #337 vino a quitar; se le dice qué pasó y elige.
   *
   * ───────────────────────────────── NI SI LA PERSONA YA INTENTÓ ELEGIR A MANO
   *
   * Cualquier intento de elegir a mano, salga bien o mal, cancela la
   * auto-activación de esa llegada: antes de que arranque, o mientras vuela
   * (`eligioAMano`, `tomaLaDecision`). Quien intentó abrir un contexto y no
   * pudo no quiere que la aplicación le abra otro.
   *
   * ─────────────────────────── SALVO EN LA PANTALLA QUE ELIGE CONTEXTO
   *
   * `/contexto` activa por su cuenta: si sólo hay una membresía la enciende
   * sola, y si hay varias las ofrece y espera. Dejar que esto corra ahí a la
   * vez rompía las dos mitades, y las dos se midieron el 09-09-2026 en la
   * suite de navegador:
   *
   *   · CON UNA SOLA MEMBRESÍA, los dos mecanismos mandaban el MISMO
   *     `POST /contexts/actions/activate` con el MISMO sid, a la vez. Activar
   *     rota el identificador —defensa contra fijación de sesión—, así que el
   *     segundo llegaba con un sid ya muerto, recibía 401 y la aplicación lo
   *     leía como sesión caducada: **abrir la aplicación te echaba a la
   *     pantalla de acceso**. La propia cabecera de `context.controller.ts` ya
   *     había medido esta carrera con dos peticiones simultáneas del mismo
   *     sid; aquí las dos las mandaba el front solo, sin doble clic de nadie.
   *
   *   · CON VARIAS, la pantalla no elige a propósito —«ofrece y no elige por
   *     su cuenta»— y esto elegía por ella y se la saltaba. La pantalla cuyo
   *     trabajo es preguntar, no preguntaba.
   *
   * No se arregla serializando ni reintentando: son dos dueños para una misma
   * decisión, y en esa pantalla el dueño es la pantalla.
   *
   * Lo mismo vale para `/auth/callback`, que es quien manda a `/contexto`
   * cuando la sesión llega sin contexto: ver `laPantallaDecideElContexto`.
   */
  useEffect(() => {
    if (loading || !session || session.activeContext) {
      // Still loading, no session, or already has active context
      return;
    }
    // Sólo en la LLEGADA sin contexto. Si esta pestaña ya tuvo uno y lo perdió,
    // no se abre otro: se avisa (`contexto-perdido`) y elige la persona.
    if (tuvoContexto) return;
    if (laPantallaDecideElContexto(pathname)) return;
    // El candado se cierra ANTES de cualquier await: entre el `return` de
    // arriba y la primera peticion no puede colarse la segunda invocacion.
    if (autoActivacionIntentada.current) return;
    autoActivacionIntentada.current = true;

    const autoActivate = async () => {
      /*
       * Este intento es de QUIEN LLEGÓ (N3). Si mientras vuela la pestaña pasa
       * a ser de otra identidad, lo que traiga ya no es de nadie que esté
       * aquí: ni se activa la membresía que marcaba su lista —iría con la
       * sesión de otra persona, el servidor la rechazaría y se le diría «tu
       * último contexto ya no está disponible»—, ni se le avisa de su fallo, ni
       * se da por resuelta una llegada que es de la otra y tiene su propio
       * intento.
       */
      const deQuien = session.identityId;
      const sigueSiendoSuLlegada = () => identidadDeLaLlegada.current === deQuien;
      try {
        // Sin último contexto, o con uno que ya no está disponible, no hay
        // nada que abrir. Lo segundo se le dice a la persona; sale de la
        // sesión misma (`ultimoContextoSinAbrir`), sin esperar a nada.
        if (!hayUltimoContextoQueAbrir(session)) return;

        const contexts = await getContexts();
        if (!sigueSiendoSuLlegada()) return;
        /*
         * H3 del CONTRA de #337: lo que era cierto al preguntar puede no serlo
         * al volver. Mientras la lista volaba la persona pudo elegir OTRO
         * contexto a mano —el chip de la barra sigue ahí—. Si ya hay contexto,
         * o si lo intentó y todavía viene de camino, no se activa el «último»:
         * se encolaría detrás de su elección y la sacaría de ella. Tampoco se
         * avisa de nada: no falló nada, eligió la persona.
         *
         * Las dos comprobaciones hacen falta, y cada una tapa un camino que la
         * otra no ve (medido quitándolas de una en una):
         *   · la sesión al día: el contexto ya está, lo eligiera aquí o llegara
         *     por una lectura —lo activó en otra pestaña—;
         *   · `eligioAMano`: lo eligió aquí y su activación todavía vuela, así
         *     que la sesión sigue sin contexto.
         */
        const ahora = sesionAlDia.current;
        if (!ahora || ahora.activeContext) return;
        if (eligioAMano.current) return;

        const marcadas = contexts.filter((ctx) => ctx.lastUsed === true);
        if (marcadas.length !== 1) {
          // Ninguna: dejó de estar vigente entre una respuesta y la otra.
          // Más de una: el servidor se contradice, y entre dos no se elige.
          setUltimoSinAbrir(marcadas.length === 0 ? 'ya-no-disponible' : 'no-se-pudo-abrir');
          return;
        }

        // `activar`, no `activateContext`: ésta la pide la aplicación, no la persona.
        await activar(marcadas[0]!.membershipId);
      } catch (err) {
        // El servidor la revalida al activar: si en ese instante ya no vale,
        // responde VT_CONTEXT_INVALID. Cualquier otro fallo es «no se pudo».
        // En los dos casos la persona elige a mano, y se le dice por qué.
        if (sigueSiendoSuLlegada()) {
          setUltimoSinAbrir(
            (err as { code?: string } | null)?.code === 'VT_CONTEXT_INVALID'
              ? 'ya-no-disponible'
              : 'no-se-pudo-abrir',
          );
        }
      } finally {
        if (sigueSiendoSuLlegada()) setAutoActivacionResuelta(true);
      }
    };

    autoActivate();
  }, [session, loading, activar, pathname, tuvoContexto]);

  /**
   * Revalidar al volver a la pestaña. Una sesión puede caducar o revocarse mientras
   * la persona estaba en otro sitio; sin esto, la primera acción después de volver
   * falla con un 401 en lugar de avisar antes.
   */
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === 'visible') void refreshSession();
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, [refreshSession]);

  /*
   * DERIVADO, no un estado que se enciende en un efecto (#321): tiene que ser
   * true en el MISMO render en que llega la sesión sin contexto. Con un efecto
   * habría un render intermedio, y en ese render la pantalla pintaba «Elige un
   * contexto con el botón…» mientras la aplicación lo elegía sola. Medido en el
   * navegador el 05-10-2026: 108 ms con esa instrucción falsa en local, y todo
   * lo que tarde `activate` con la red lenta.
   *
   * Las condiciones son las del efecto de auto-activación, una a una: si aquél
   * no va a intentar nada, esto es false desde el primer render.
   */
  const sinContexto = session !== null && !session.activeContext;
  const enPantallaDeContexto = laPantallaDecideElContexto(pathname);
  const eligiendoContexto =
    sinContexto &&
    // La misma regla que el efecto: una pestaña que ya tuvo contexto no abre otro.
    !tuvoContexto &&
    !enPantallaDeContexto &&
    !autoActivacionResuelta &&
    hayUltimoContextoQueAbrir(session);

  /*
   * DERIVADO también, por el mismo motivo (#337): si el servidor ya dijo que
   * el último contexto no está disponible, el aviso sale en el MISMO render en
   * que llega la sesión. Con un estado encendido en un efecto habría un render
   * con «Elige un contexto…» a secas y el aviso entraría después, empujando la
   * pantalla.
   *
   * EL ORDEN IMPORTA. Primero, lo que le pasó a ESTA pestaña: si tenía un
   * contexto y ya no, eso es lo que hay que decir —«el contexto en el que
   * estabas»—, diga lo que diga el servidor de cuál fue el último: puede ser
   * otro, usado en otra sesión, y estar disponible. Después, lo que el servidor
   * dice de la llegada; y sólo al final, cómo terminó el intento de abrirlo.
   */
  const ultimoContextoSinAbrir: MotivoSinAbrir | null =
    !sinContexto || enPantallaDeContexto || eligiendoContexto
      ? null
      : tuvoContexto
        ? 'contexto-perdido'
        : session.lastMembershipId && session.lastMembershipAvailable === false
          ? 'ya-no-disponible'
          : ultimoSinAbrir;

  return (
    <SessionContext.Provider
      value={{
        session,
        loading,
        eligiendoContexto,
        ultimoContextoSinAbrir,
        error,
        refreshSession,
        activateContext,
        actAsOrganization,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error('useSession must be used within SessionProvider');
  }
  return context;
}
