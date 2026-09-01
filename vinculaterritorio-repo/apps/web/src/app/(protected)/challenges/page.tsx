/**
 * Challenges page — placeholder for S-007
 * T-04: el Shell lo provee (protected)/layout.tsx — no se duplica aquí.
 */

'use client';

import { useSession } from '@/contexts/SessionContext';
import styles from './page.module.css';

export default function ChallengesPage() {
  const { session, loading } = useSession();

  if (loading) {
    return <div className={styles.loading}>Cargando desafíos...</div>;
  }

  if (!session) {
    return (
      <div className={styles.error} role="alert">
        No se pudo iniciar sesión.
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>
          {session.activeContext
            ? `${session.activeContext.organizationName} · Desafíos`
            : 'Desafíos'}
        </p>
        <h1 className={styles.title}>Desafíos</h1>
        <p className={styles.subtitle}>
          Desafíos creados a partir de necesidades estructuradas.
        </p>
      </div>

      <div className={styles.empty}>
        <p>Funcionalidad disponible próximamente</p>
      </div>
    </div>
  );
}
