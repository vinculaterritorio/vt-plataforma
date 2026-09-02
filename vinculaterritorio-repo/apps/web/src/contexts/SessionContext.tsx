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
import type { Session } from '@/services/session';
import { getSession, activateContext as activateContextApi } from '@/services/session';
import { actAsOrganization as actAsOrganizationApi } from '@/services/platform';

interface SessionContextType {
  session: Session | null;
  loading: boolean;
  error: Error | null;
  refreshSession: () => Promise<void>;
  activateContext: (_membershipId: string) => Promise<void>;
  actAsOrganization: (_organizationId: string) => Promise<void>;
}

const SessionContext = createContext<SessionContextType | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const refreshSession = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getSession();
      setSession(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Failed to load session'));
      setSession(null);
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

  const actAsOrganization = useCallback(async (organizationId: string) => {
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
  }, []);

  // Load session on mount
  useEffect(() => {
    refreshSession();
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
