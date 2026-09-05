/**
 * Formación continua — M08.
 *
 * Dos secciones porque son dos preguntas distintas: qué no se sabe hacer
 * (brechas) y qué se está enseñando (oferta). Juntarlas en una sola lista
 * escondería que la mitad de las brechas no tiene todavía oferta que las
 * atienda, que es justo lo que hay que ver.
 */

'use client';

import { TrainingGaps } from '@/components/TrainingGaps';
import { TrainingOffers } from '@/components/TrainingOffers';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import styles from '../capabilities/page.module.css';

export default function TrainingPage() {
  const { session, loading } = useSession();

  if (loading) {
    return <div className={styles.loading}>Cargando formación…</div>;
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
          <h1 className={styles.title}>Formación continua</h1>
          <p className={styles.subtitle}>
            Elige un contexto con «Elegir contexto»: qué se puede agrupar y quién
            se inscribe dependen de la organización.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>{`${org.organizationName} · Formación continua`}</p>
        <h1 className={styles.title}>Formación continua</h1>
        <p className={styles.subtitle}>
          Qué no se sabe hacer, y qué se está enseñando. Una brecha se agrupa con
          las de otras instituciones sólo si su dueña la compartió: agrupar es
          decir en voz alta que existe.
        </p>
      </div>

      <h2 className={styles.title} style={{ fontSize: '1.15rem' }}>
        Brechas formativas
      </h2>
      <TrainingGaps organizationId={org.organizationId} />

      <h2 className={styles.title} style={{ fontSize: '1.15rem' }}>
        Oferta formativa
      </h2>
      <TrainingOffers organizationId={org.organizationId} />
    </div>
  );
}
