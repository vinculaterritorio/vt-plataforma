/**
 * Prácticas y tesis — M07.
 *
 * La pantalla necesita saber de qué organización es quien mira: casi todo lo
 * que ofrece o deja de ofrecer depende de si la oportunidad es propia. Sin
 * contexto elegido no hay nada que mostrar, y decirlo es mejor que una lista
 * vacía que parece un error.
 */

'use client';

import { InternshipsList } from '@/components/InternshipsList';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import styles from '../capabilities/page.module.css';

export default function InternshipsPage() {
  const { session, loading } = useSession();

  if (loading) {
    return <div className={styles.loading}>Cargando prácticas…</div>;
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
          <h1 className={styles.title}>Prácticas y tesis</h1>
          <p className={styles.subtitle}>
            Elige un contexto con «Elegir contexto»: qué se puede hacer con cada
            oportunidad depende de quién la publicó.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>{`${org.organizationName} · Prácticas y tesis`}</p>
        <h1 className={styles.title}>Prácticas y tesis</h1>
        <p className={styles.subtitle}>
          Las oportunidades que publica tu organización y las que publicaron las
          demás. Publicar exige un plazo; después de esa fecha ya no se postula.
          Seleccionar es de quien publicó, verla es también de quien acompaña.
        </p>
      </div>
      <InternshipsList organizationId={org.organizationId} />
    </div>
  );
}
