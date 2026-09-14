/**
 * Convenios — M06.
 */

'use client';

import { AgreementsList } from '@/components/AgreementsList';
import { PageHeader } from '@/components/PageHeader';
import { SinContexto } from '@/components/SinContexto';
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
      <SinContexto
        titulo="Convenios"
        descripcion="Un convenio pertenece a una organización. Elige el contexto en el que trabajas y verás los suyos, con sus fechas y su vigencia."
      />
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={org.organizationName}
        titulo="Convenios"
        bajada="Lo que ampara formalmente el trabajo con otras instituciones. Un convenio se registra primero y se pone en vigencia después, con sus fechas; a partir de ahí el sistema sabe solo cuándo venció."
      />
      <AgreementsList />
    </div>
  );
}
