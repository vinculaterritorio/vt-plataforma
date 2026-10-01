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
import { PageHeader } from '@/components/PageHeader';
import styles from '../capabilities/page.module.css';
import lista from '@/components/NeedsList.module.css';
import { SinContexto } from '@/components/SinContexto';
import { Cargando } from '@/components/Cargando';

export default function TrainingPage() {
  const { session, loading } = useSession();

  // Sólo la PRIMERA carga de sesión tapa (#311). Cambiar de contexto vuelve a
  // poner `loading` en true con la sesión ya presente, y tapar entonces
  // desmontaría la pantalla entera. Mismo criterio que `SessionGuard`.
  if (loading && !session) {
    return <Cargando>Cargando formación…</Cargando>;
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
        titulo="Formación continua"
        descripcion="La formación se organiza por institución: qué brechas hay y qué oferta existe. Elige el contexto para ver la tuya."
      />
    );
  }

  return (
    <div className={styles.page}>
      {/*
        * La cabecera de la casa. Era una copia escrita a mano cuya miga decía
        * «UnACh · Formación continua» y repetía el `<h1>` de debajo, el mismo
        * defecto que `PageHeader` vino a retirar en las otras cuatro pantallas.
        */}
      <PageHeader
        organizacion={org.organizationName}
        titulo="Formación continua"
        bajada="Qué no se sabe hacer, y qué se está enseñando. Una brecha se agrupa con las de otras instituciones sólo si su dueña la compartió: agrupar es decir en voz alta que existe."
      />

      {/*
        * Los rótulos de sección iban con `style={{ fontSize: '1.15rem' }}`: un
        * literal de tamaño escrito en el JSX, que es justo lo que `tokens.css`
        * existe para que no haga falta. `lista.titulo` es el mismo rótulo de
        * sección que usa «Mi trabajo».
        */}
      <h2 className={lista.titulo}>Brechas formativas</h2>
      <TrainingGaps organizationId={org.organizationId} />

      <h2 className={lista.titulo}>Oferta formativa</h2>
      <TrainingOffers organizationId={org.organizationId} />
    </div>
  );
}
