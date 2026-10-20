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
import { canApplyToInternships } from '@/services/roles';
import { PageHeader } from '@/components/PageHeader';
import styles from '../capabilities/page.module.css';
import { SinContexto } from '@/components/SinContexto';
import { Cargando } from '@/components/Cargando';

export default function InternshipsPage() {
  const { session, loading } = useSession();

  // Sólo la PRIMERA carga de sesión tapa (#311). Cambiar de contexto vuelve a
  // poner `loading` en true con la sesión ya presente, y tapar entonces
  // desmontaría la pantalla entera. Mismo criterio que `SessionGuard`.
  if (loading && !session) {
    return <Cargando>Cargando prácticas…</Cargando>;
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
        titulo="Prácticas y tesis"
        descripcion="Las prácticas y tesis se publican desde una organización. Elige el contexto para ver las suyas y las que el ecosistema comparte."
      />
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={org.organizationName}
        titulo="Prácticas y tesis"
        bajada="Las oportunidades que publica tu organización y las que publicaron las demás. Publicar exige un plazo. A una oportunidad publicada postula la universidad de la persona estudiante; quien la publicó ve su nombre sólo si la selecciona."
      />
      <InternshipsList
        organizationId={org.organizationId}
        puedePostular={canApplyToInternships(org.role, org.organizationKind)}
      />
    </div>
  );
}
