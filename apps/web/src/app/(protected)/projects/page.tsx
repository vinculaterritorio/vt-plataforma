/**
 * Proyectos — M05. Lista GET /projects del tenant del contexto.
 */

'use client';

import { ProjectsList } from '@/components/ProjectsList';
import { EnlaceAccion } from '@/components/EnlaceAccion';
import { PageHeader } from '@/components/PageHeader';
import { SinContexto } from '@/components/SinContexto';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import styles from './page.module.css';
import { Cargando } from '@/components/Cargando';

export default function ProjectsPage() {
  const { session, loading } = useSession();

  // Sólo la PRIMERA carga de sesión tapa (#311). Cambiar de contexto vuelve a
  // poner `loading` en true con la sesión ya presente, y tapar entonces
  // desmontaría la pantalla entera. Mismo criterio que `SessionGuard`.
  if (loading && !session) {
    return <Cargando>Cargando proyectos…</Cargando>;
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
        titulo="Proyectos"
        descripcion="Un proyecto pertenece a una organización. Elige el contexto en el que trabajas y verás los suyos, con su estado y su última actividad."
      />
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={org.organizationName}
        titulo="Proyectos"
        bajada="Nacen de un desafío o se crean directos. Empiezan en revisión y avanzan hasta el cierre, que pide una nota de cómo terminó."
        accion={
          <EnlaceAccion href="/projects/new" variante="secundario">
            Crear un proyecto
          </EnlaceAccion>
        }
      />
      <ProjectsList />
    </div>
  );
}
