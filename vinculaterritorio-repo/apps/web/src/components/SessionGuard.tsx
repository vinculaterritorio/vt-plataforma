/**
 * SessionGuard — protects routes that require authentication (S-001)
 * Usage: wrap children components that need session
 * If not authenticated, redirects to /login
 */

'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/contexts/SessionContext';

interface SessionGuardProps {
  children: React.ReactNode;
}

export function SessionGuard({ children }: SessionGuardProps) {
  const router = useRouter();
  const { session, loading, error } = useSession();

  useEffect(() => {
    // Don't redirect while loading
    if (loading) {
      return;
    }

    // If no session and not loading, redirect to login
    if (!session && !loading) {
      router.push('/login');
    }
  }, [session, loading, router]);

  // Show loading state while checking authentication
  if (loading) {
    return (
      <div style={{ padding: '20px', textAlign: 'center' }}>
        Cargando sesión...
      </div>
    );
  }

  // Show error state if session check failed
  if (error && !session) {
    return (
      <div style={{ padding: '20px', textAlign: 'center', color: 'red' }}>
        Error al cargar sesión. Por favor, intenta de nuevo.
      </div>
    );
  }

  // Render children only if authenticated
  if (!session) {
    return null; // Will redirect before this renders
  }

  return <>{children}</>;
}
