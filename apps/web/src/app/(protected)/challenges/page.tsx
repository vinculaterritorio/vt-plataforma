/**
 * Desafíos — S-007. Lista GET /challenges del tenant del contexto.
 */

'use client';

import { ChallengesList } from '@/components/ChallengesList';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import styles from './page.module.css';

export default function ChallengesPage() {
  const { session, loading } = useSession();

  if (loading) {
    return <div className={styles.loading}>Cargando desafíos…</div>;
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
          <h1 className={styles.title}>Desafíos</h1>
          <p className={styles.subtitle}>
            Elige un contexto con «Elegir contexto» para ver los desafíos de tu
            organización.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>
          {`${org.organizationName} · Desafíos`}
        </p>
        <h1 className={styles.title}>Desafíos</h1>
        <p className={styles.subtitle}>
          Nacen de una necesidad convertida. Guardar un borrador no publica.
        </p>
      </div>
      <ChallengesList />
    </div>
  );
}
