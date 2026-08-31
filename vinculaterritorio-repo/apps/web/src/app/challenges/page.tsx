/**
 * Challenges page — placeholder for S-007
 */

'use client';

import { Shell } from '@/components/Shell';
import { useSession } from '@/contexts/SessionContext';
import { AccesoRequerido, ContextoRequerido } from '@/components/AccesoRequerido';
import styles from './page.module.css';

export default function ChallengesPage() {
  const { session, loading } = useSession();

  if (loading) {
    return (
      <Shell>
        <div className={styles.loading}>Cargando desafíos...</div>
      </Shell>
    );
  }

  if (!session) {
    return (
      <Shell>
        <AccesoRequerido />
      </Shell>
    );
  }

  if (!session.activeContext) {
    return (
      <Shell>
        <ContextoRequerido />
      </Shell>
    );
  }

  return (
    <Shell>
      <div className={styles.page}>
        <div className={styles.header}>
          <p className={styles.breadcrumb}>
            {session.activeContext.organizationName} · Desafíos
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
    </Shell>
  );
}
