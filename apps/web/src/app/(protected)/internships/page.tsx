/**
 * Prácticas y tesis — M07.
 *
 * La pantalla necesita saber de qué organización es quien mira: casi todo lo
 * que ofrece o deja de ofrecer depende de si la oportunidad es propia. Sin
 * contexto elegido no hay nada que mostrar, y decirlo es mejor que una lista
 * vacía que parece un error.
 */

'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { InternshipsList } from '@/components/InternshipsList';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import { PageHeader } from '@/components/PageHeader';
import styles from '../capabilities/page.module.css';
import { SinContexto } from '@/components/SinContexto';
import { Cargando } from '@/components/Cargando';

function InternshipsConAncla({ organizationId }: { organizationId: string }) {
  const search = useSearchParams();
  const subjectTypeRaw = search.get('subjectType');
  const subjectId = search.get('subjectId');
  let anclaInicial: { subjectType: 'challenge' | 'project'; subjectId: string } | undefined;
  if (
    (subjectTypeRaw === 'challenge' || subjectTypeRaw === 'project') &&
    subjectId
  ) {
    anclaInicial = { subjectType: subjectTypeRaw, subjectId };
  }

  return <InternshipsList organizationId={organizationId} anclaInicial={anclaInicial} />;
}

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
        bajada="Las oportunidades del ecosistema, la oferta universitaria (carreras y cupos) y, si eres universidad, las estudiantes inscritas con consentimiento. Publicar exige un plazo. Postular es un acto de la universidad a nombre de su estudiante."
      />
      <Suspense fallback={<Cargando>Cargando prácticas…</Cargando>}>
        <InternshipsConAncla organizationId={org.organizationId} />
      </Suspense>
    </div>
  );
}
