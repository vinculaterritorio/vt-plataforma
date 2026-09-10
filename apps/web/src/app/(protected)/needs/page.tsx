/**
 * Needs page — lists all needs (S-005)
 * T-04: el Shell lo provee (protected)/layout.tsx — no se duplica aquí.
 */

'use client';

import { NeedsList } from '@/components/NeedsList';
import { ClaimPlatformBlock } from '@/components/ClaimPlatformBlock';
import { useSession } from '@/contexts/SessionContext';
import { canRegisterNeed } from '@/services/roles';
import { workingOrganization } from '@/services/session';
import styles from './page.module.css';

export default function NeedsPage() {
  const { session, loading } = useSession();

  if (loading) {
    return <div className={styles.loading}>Cargando necesidades...</div>;
  }

  if (!session) {
    return (
      <div className={styles.error} role="alert">
        No se pudo iniciar sesión.
      </div>
    );
  }

  const org = workingOrganization(session);
  if (!org) {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>Necesidades</h1>
          <p className={styles.subtitle}>
            Elige un contexto con el botón «Elegir contexto» de la barra superior
            para ver las necesidades de tu organización. Entrar no otorga membresía.
            Guardar no publica.
          </p>
        </div>
        <ClaimPlatformBlock />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>
          {`${org.organizationName} · Necesidades`}
        </p>
        <h1 className={styles.title}>Necesidades</h1>
      </div>

      <NeedsList canRegister={canRegisterNeed(org.role, session.platformAdmin)} />
    </div>
  );
}
