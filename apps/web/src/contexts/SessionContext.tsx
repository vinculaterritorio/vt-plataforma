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
import type { Session, ContextOption } from '@/services/session';
import {
  getSession,
  getContexts,
  activateContext as activateContextApi,
} from '@/services/session';
import { actAsOrganization as actAsOrganizationApi } from '@/services/platform';
import { marcarRotacionDeSesion } from '@/services/api';
import { esRutaPublica } from '@/rutas-publicas';

interface SessionContextType {
  session: Session | null;
  loading: boolean;
  /**
   * La sesión llegó SIN contexto y la aplicación está activando sola el último
   * que la persona usó (B-04). Mientras sea true no se le pide que elija: se
   * está eligiendo por ella. Pasa a false cuando ese intento termina, salga
   * como salga.
   */
  eligiendoContexto: boolean;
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
   * B-04: Auto-activate lastOrganizationId if available and not revoked.
   * Triggered after initial session load completes.
   * If activation fails, falls back to context selector (current behavior).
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
        if (!session.lastOrganizationId || !session.availableContexts || session.availableContexts === 0) {
          // No last context recorded, or no available contexts to switch to
          return;
        }

        // Fetch available contexts and find one matching lastMembershipId / lastOrganizationId
        const contexts = await getContexts();

        // #337: Buscar la membresía exacta que se usó por última vez.
        // Si session.lastMembershipId está definido, buscarla; si fue revocada o suspendida,
        // no auto-activar ninguna y permitir al usuario elegir en el selector.
        let targetContext: ContextOption | undefined;
        if (session.lastMembershipId) {
          targetContext = contexts.find((ctx) => ctx.membershipId === session.lastMembershipId);
        } else {
          targetContext = contexts.find((ctx) => ctx.lastUsed) ??
            contexts.find((ctx) => ctx.organizationId === session.lastOrganizationId);
        }

        if (!targetContext) {
          // Last context was revoked or no longer available
          return;
        }

        // Auto-activate silently
        await activateContext(targetContext.membershipId);
      } catch (_err) {
        // If auto-activation fails, let user manually select context (safe fallback)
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
  const eligiendoContexto = Boolean(
    session &&
      !session.activeContext &&
      session.lastOrganizationId &&
      session.availableContexts &&
      !autoActivacionResuelta &&
      !pathname?.startsWith('/contexto'),
  );

  return (
    <SessionContext.Provider
      value={{
        session,
        loading,
        eligiendoContexto,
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
