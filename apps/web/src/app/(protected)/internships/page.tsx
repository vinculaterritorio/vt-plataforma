/**
 * Prácticas y tesis — M07.
 *
 * La pantalla necesita saber de qué organización es quien mira: casi todo lo
 * que ofrece o deja de ofrecer depende de si la oportunidad es propia. Sin
 * contexto elegido no hay nada que mostrar, y decirlo es mejor que una lista
 * vacía que parece un error.
 *
 * Oleada A: `?subjectType=&subjectId=` prellena el ancla al venir desde la
 * ficha de un desafío o proyecto.
 */

'use client';

import { Suspense, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { InternshipsList } from '@/components/InternshipsList';
import { TableroDePracticas } from '@/components/TableroDePracticas';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import { PageHeader } from '@/components/PageHeader';
import styles from '../capabilities/page.module.css';
import { SinContexto } from '@/components/SinContexto';
import { Cargando } from '@/components/Cargando';

function InternshipsPageInner() {
  const { session, loading } = useSession();
  const search = useSearchParams();

  const anclaInicial = useMemo(():
    | { subjectType: 'challenge' | 'project'; subjectId: string }
    | null => {
    const subjectType = search.get('subjectType');
    const subjectId = search.get('subjectId');
    if (
      (subjectType === 'challenge' || subjectType === 'project') &&
      subjectId &&
      /^[0-9a-f-]{36}$/i.test(subjectId)
    ) {
      return { subjectType, subjectId };
    }
    return null;
  }, [search]);

  const oportunidadDestacada = useMemo(() => {
    const id = search.get('oportunidad');
    if (id && /^[0-9a-f-]{36}$/i.test(id)) return id;
    return null;
  }, [search]);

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

  const bajadaPorRol = (() => {
    const kind = org.organizationKind;
    if (kind === 'universidad') {
      return 'Publica y sigue oportunidades, revisa postulaciones e informes. También administras carreras, cupos, estudiantes con consentimiento y plantillas de evaluación.';
    }
    if (kind === 'empresa') {
      return 'Publica oportunidades de práctica, revisa postulaciones, registra a quien ya está en tu empresa y completa el seguimiento.';
    }
    if (kind === 'operador' || kind === 'estado') {
      return 'Consulta las prácticas y tesis visibles en tu territorio. Esta vista es de lectura.';
    }
    return 'Publica y sigue oportunidades de práctica o tesis, revisa postulaciones y completa los informes.';
  })();

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={org.organizationName}
        titulo="Prácticas y tesis"
        bajada={bajadaPorRol}
      />
      <TableroDePracticas />
      <InternshipsList
        organizationId={org.organizationId}
        anclaInicial={anclaInicial}
        oportunidadDestacada={oportunidadDestacada}
      />
    </div>
  );
}

export default function InternshipsPage() {
  return (
    <Suspense fallback={<Cargando>Cargando prácticas…</Cargando>}>
      <InternshipsPageInner />
    </Suspense>
  );
}
