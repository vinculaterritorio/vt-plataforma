/**
 * Needs page — lists all needs (S-005)
 */

'use client';

import { Shell } from '@/components/Shell';
import { NeedsList } from '@/components/NeedsList';
import { useSession } from '@/contexts/SessionContext';
import { AccesoRequerido, ContextoRequerido } from '@/components/AccesoRequerido';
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
            {session.activeContext.organizationName} · Necesidades
          </p>
          <h1 className={styles.title}>Necesidades</h1>
        </div>

        <NeedsList />
      </div>
    </Shell>
  );
}
