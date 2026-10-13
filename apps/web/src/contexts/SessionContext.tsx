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
 * Por qué la aplicación no abrió sola el último contexto (#337):
 *
 *   · `ya-no-disponible`: hubo un último contexto y esa membresía ya no está
 *     vigente (revocada, suspendida o vencida). No se abre otro en su lugar.
 *   · `no-se-pudo-abrir`: estaba disponible y abrirlo falló.
 */
export type MotivoSinAbrir = 'ya-no-disponible' | 'no-se-pudo-abrir';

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
   * La sesión está sin contexto y la aplicación NO abrió el último por un
   * motivo que la persona tiene que saber (#337). `null` si lo abrió, si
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
          setSession(data);
          setError(fallo);
          // Con un contexto activo, lo que pasó al llegar ya no es noticia.
          if (data?.activeContext) setUltimoSinAbrir(null);
        }
        return data;
      }
    } finally {
      terminar();
    }
  }, [empezar, terminar]);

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
          setSession(data);
          setError(null);
          // La persona ya está en un contexto: el aviso de la llegada sobra.
          setUltimoSinAbrir(null);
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
    [empezar, terminar],
  );

  const activateContext = useCallback(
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

  const actAsOrganization = useCallback(
    (organizationId: string) =>
      escribir(() => actAsOrganizationApi(organizationId), 'Failed to act as organization'),
    [escribir],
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
      setSession(null);
      setLoading(false);
      return;
    }
    refreshSession();
  }, [refreshSession, pathname]);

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
   */
  useEffect(() => {
    if (loading || !session || session.activeContext) {
      // Still loading, no session, or already has active context
      return;
    }
    if (pathname?.startsWith('/contexto')) return;
    // El candado se cierra ANTES de cualquier await: entre el `return` de
    // arriba y la primera peticion no puede colarse la segunda invocacion.
    if (autoActivacionIntentada.current) return;
    autoActivacionIntentada.current = true;

    const autoActivate = async () => {
      try {
        // Sin último contexto, o con uno que ya no está disponible, no hay
        // nada que abrir. Lo segundo se le dice a la persona; sale de la
        // sesión misma (`ultimoContextoSinAbrir`), sin esperar a nada.
        if (!hayUltimoContextoQueAbrir(session)) return;

        const contexts = await getContexts();
        const marcadas = contexts.filter((ctx) => ctx.lastUsed === true);
        if (marcadas.length !== 1) {
          // Ninguna: dejó de estar vigente entre una respuesta y la otra.
          // Más de una: el servidor se contradice, y entre dos no se elige.
          setUltimoSinAbrir(marcadas.length === 0 ? 'ya-no-disponible' : 'no-se-pudo-abrir');
          return;
        }

        await activateContext(marcadas[0]!.membershipId);
      } catch (err) {
        // El servidor la revalida al activar: si en ese instante ya no vale,
        // responde VT_CONTEXT_INVALID. Cualquier otro fallo es «no se pudo».
        // En los dos casos la persona elige a mano, y se le dice por qué.
        setUltimoSinAbrir(
          (err as { code?: string } | null)?.code === 'VT_CONTEXT_INVALID'
            ? 'ya-no-disponible'
            : 'no-se-pudo-abrir',
        );
      } finally {
        setAutoActivacionResuelta(true);
      }
    };

    autoActivate();
  }, [session, loading, activateContext, pathname]);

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
  const enPantallaDeContexto = Boolean(pathname?.startsWith('/contexto'));
  const eligiendoContexto =
    sinContexto &&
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
   * Lo que el servidor dice AHORA manda sobre lo que pasó al llegar: si la
   * persona pierde su contexto a mitad de sesión —le revocan la membresía en
   * la que estaba— esa membresía es su última usada y ya no está disponible, y
   * se le dice lo mismo sin haber intentado abrir nada.
   */
  const ultimoContextoSinAbrir: MotivoSinAbrir | null =
    !sinContexto || enPantallaDeContexto || eligiendoContexto
      ? null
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
