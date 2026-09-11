/**
 * Repositorio de conocimiento — M11.
 */

'use client';

import { KnowledgeRepository } from '@/components/KnowledgeRepository';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import styles from '../capabilities/page.module.css';

export default function KnowledgePage() {
  const { session, loading } = useSession();

  if (loading) {
    return <div className={styles.loading}>Cargando conocimiento…</div>;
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
          <h1 className={styles.title}>Conocimiento</h1>
          <p className={styles.subtitle}>
            Elige un contexto con «Elegir contexto»: publicar o retirar un activo
            depende de qué organización lo tiene.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>{`${org.organizationName} · Conocimiento`}</p>
        <h1 className={styles.title}>Conocimiento</h1>
        <p className={styles.subtitle}>
          Lo que queda de un proyecto cuando el proyecto termina. Un activo nace en
          borrador y no se publica solo: publicarlo pide decir quién autorizó y qué
          se revisó, porque casi siempre lleva dentro información de la empresa.
        </p>
      </div>
      <KnowledgeRepository organizationId={org.organizationId} />
    </div>
  );
}
