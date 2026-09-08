/**
 * Proyectos — M05. Lista GET /projects del tenant del contexto.
 */

'use client';

import Link from 'next/link';
import { ProjectsList } from '@/components/ProjectsList';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import styles from './page.module.css';

export default function ProjectsPage() {
  const { session, loading } = useSession();

  if (loading) {
    return <div className={styles.loading}>Cargando proyectos…</div>;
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
          <h1 className={styles.title}>Proyectos</h1>
          <p className={styles.subtitle}>
            Elige un contexto con «Elegir contexto» para ver los proyectos de tu
            organización.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>{`${org.organizationName} · Proyectos`}</p>
        <h1 className={styles.title}>Proyectos</h1>
        <p className={styles.subtitle}>
          Nacen de un desafío o se crean directos. Empiezan en revisión y avanzan
          hasta el cierre, que pide una nota de cómo terminó.{' '}
          <Link href="/projects/new">Crear un proyecto</Link>
        </p>
      </div>
      <ProjectsList />
    </div>
  );
}
