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
import { esRutaPublica } from '@/rutas-publicas';

interface SessionContextType {
  session: Session | null;
  loading: boolean;
  error: Error | null;
  /** Devuelve la sesión recargada para poder decidir sin esperar al re-render. */
  refreshSession: () => Promise<Session | null>;
  activateContext: (_membershipId: string) => Promise<void>;
  actAsOrganization: (_organizationId: string) => Promise<void>;
}

const SessionContext = createContext<SessionContextType | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const refreshSession = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getSession();
      setSession(data);
      setError(null);
      return data;
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Failed to load session'));
      setSession(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const activateContext = useCallback(
    async (membershipId: string) => {
      try {
        setLoading(true);
        const data = await activateContextApi(membershipId);
        setSession(data);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err : new Error('Failed to activate context'));
        throw err;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const actAsOrganization = useCallback(
    async (organizationId: string) => {
      try {
        setLoading(true);
        const data = await actAsOrganizationApi(organizationId);
        setSession(data);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err : new Error('Failed to act as organization'));
        throw err;
      } finally {
        setLoading(false);
      }
    },
    []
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

    const autoActivate = async () => {
      if (!session.lastOrganizationId || !session.availableContexts || session.availableContexts === 0) {
        // No last context recorded, or no available contexts to switch to
        return;
      }

      try {
        // Fetch available contexts and find one matching lastOrganizationId
        const contexts = await getContexts();
        const targetContext = contexts.find(
          (ctx) => ctx.organizationId === session.lastOrganizationId
        );

        if (!targetContext) {
          // Last context was revoked or no longer available
          return;
        }

        // Auto-activate silently
        await activateContext(targetContext.membershipId);
      } catch (_err) {
        // If auto-activation fails, let user manually select context (safe fallback)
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

  return (
    <SessionContext.Provider
      value={{
        session,
        loading,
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
