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

  // Sólo la PRIMERA carga tapa la pantalla. Cada mutación que pasa por
  // SessionContext —«actuar aquí», activar contexto— vuelve a poner `loading`
  // en true, y tapar entonces DESMONTA a los hijos: la pantalla vuelve montada
  // de cero y el `setError` del catch se pierde por el camino. Medido: «Actuar
  // aquí» responde 403 con su mensaje y quien lo pulsa no ve absolutamente
  // nada. Con la sesión ya cargada, refrescar no debe tapar nada.
  if (loading && !session) {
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
