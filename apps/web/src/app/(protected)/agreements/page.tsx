/**
 * Convenios — M06.
 */

'use client';

import { AgreementsList } from '@/components/AgreementsList';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import styles from '../capabilities/page.module.css';

export default function AgreementsPage() {
  const { session, loading } = useSession();

  if (loading) {
    return <div className={styles.loading}>Cargando convenios…</div>;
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
          <h1 className={styles.title}>Convenios</h1>
          <p className={styles.subtitle}>
            Elige un contexto con «Elegir contexto» para ver los convenios de tu
            organización.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>{`${org.organizationName} · Convenios`}</p>
        <h1 className={styles.title}>Convenios</h1>
        <p className={styles.subtitle}>
          Lo que ampara formalmente el trabajo con otras instituciones. Un convenio
          se registra primero y se pone en vigencia después, con sus fechas; a
          partir de ahí el sistema sabe solo cuándo venció.
        </p>
      </div>
      <AgreementsList />
    </div>
  );
}
