/**
 * Indicadores del contexto — C-17. Snapshot operacional con tablero ECharts.
 * El catálogo M-0x / PROPUESTA vive en `/admin/indicadores`, no aquí.
 */

'use client';

import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import { TableroDeRol } from '@/components/TableroDeRol';
import { Cargando } from '@/components/Cargando';
import { PageHeader } from '@/components/PageHeader';
import styles from '../needs/page.module.css';

export default function IndicatorsPage() {
  const { session, loading: sessionLoading } = useSession();
  const org = workingOrganization(session);

  if (sessionLoading && !session) {
    return <Cargando />;
  }

  if (!org) {
    return (
      <div className={styles.page}>
        <PageHeader
          titulo="Cifras de operación"
          bajada="Elige un contexto. Los números son de esa organización, no del ecosistema."
        />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={org.organizationName}
        titulo="Cifras de operación"
        bajada="Cifras de la organización seleccionada, actualizadas al consultarlas. Sirven para seguir el trabajo del mes en curso."
      />

      <TableroDeRol />
    </div>
  );
}
