/**
 * SessionGuard — protects routes that require authentication (S-001)
 * If not authenticated, redirects to /login
 */

'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/contexts/SessionContext';
import styles from './SessionGuard.module.css';

interface SessionGuardProps {
  children: React.ReactNode;
}

export function SessionGuard({ children }: SessionGuardProps) {
  const router = useRouter();
  const { session, loading, error } = useSession();

  useEffect(() => {
    if (loading) {
      return;
    }
    if (!session && !loading) {
      router.push('/login');
    }
  }, [session, loading, router]);

  if (loading) {
    return <div className={styles.frame}>Cargando sesión…</div>;
  }

  if (error && !session) {
    return (
      <div className={styles.danger} role="alert">
        No se pudo cargar la sesión. Vuelve a ingresar e intenta de nuevo.
      </div>
    );
  }

  if (!session) {
    return null;
  }

  return <>{children}</>;
}
