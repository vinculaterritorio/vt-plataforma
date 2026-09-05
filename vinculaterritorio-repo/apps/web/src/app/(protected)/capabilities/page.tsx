/**
 * Capacidades — M02. Busca en la organización propia Y en lo que otras han
 * compartido con el ecosistema: es la única pantalla del sistema que cruza el
 * tenant a propósito.
 */

'use client';

import Link from 'next/link';
import { CapabilitiesSearch } from '@/components/CapabilitiesSearch';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import styles from './page.module.css';

export default function CapabilitiesPage() {
  const { session, loading } = useSession();

  if (loading) {
    return <div className={styles.loading}>Cargando capacidades…</div>;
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
          <h1 className={styles.title}>Capacidades</h1>
          <p className={styles.subtitle}>
            Elige un contexto con «Elegir contexto» para buscar capacidades.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>{`${org.organizationName} · Capacidades`}</p>
        <h1 className={styles.title}>Capacidades</h1>
        <p className={styles.subtitle}>
          Lo que cada institución sabe hacer. Aquí se ven las tuyas y las que otras
          han compartido con el ecosistema; el nombre de una persona de otra
          institución no se muestra.{' '}
          <Link href="/capabilities/new">Registrar una capacidad</Link>
        </p>
      </div>
      <CapabilitiesSearch />
    </div>
  );
}
