/**
 * Repositorio de conocimiento — M11.
 */

'use client';

import { KnowledgeRepository } from '@/components/KnowledgeRepository';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import { PageHeader } from '@/components/PageHeader';
import styles from '../capabilities/page.module.css';
import { SinContexto } from '@/components/SinContexto';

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
      <SinContexto
        titulo="Conocimiento"
        descripcion="El repositorio muestra lo que tu organización guarda y lo que el ecosistema publica. Elige el contexto para saber cuál es la tuya."
      />
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={org.organizationName}
        titulo="Conocimiento"
        bajada="Lo que queda de un proyecto cuando el proyecto termina. Un activo nace en borrador y no se publica solo: publicarlo pide decir quién autorizó y qué se revisó, porque casi siempre lleva dentro información de la empresa."
      />
      <KnowledgeRepository organizationId={org.organizationId} />
    </div>
  );
}
