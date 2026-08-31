/**
 * Needs page — lists all needs (S-005)
 */

'use client';

import { Shell } from '@/components/Shell';
import { NeedsList } from '@/components/NeedsList';
import { useSession } from '@/contexts/SessionContext';
import styles from './page.module.css';

export default function NeedsPage() {
  const { session, loading } = useSession();

  if (loading) {
    return (
      <Shell>
        <div className={styles.loading}>Cargando necesidades...</div>
      </Shell>
    );
  }

  if (!session) {
    return (
      <Shell>
        <div className={styles.error} role="alert">
          No se pudo iniciar sesión.
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className={styles.page}>
        <div className={styles.header}>
          <p className={styles.breadcrumb}>
            {session.activeContext.organizationName} · Necesidades
          </p>
          <h1 className={styles.title}>Necesidades</h1>
        </div>

        <NeedsList />
      </div>
    </Shell>
  );
}
