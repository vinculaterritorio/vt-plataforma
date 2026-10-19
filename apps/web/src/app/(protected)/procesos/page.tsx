/**
 * Procesos de la región — la pantalla del gobierno regional (#331).
 *
 * «Hay una pantalla donde el gobierno ve los procesos y su estado» (criterio de
 * aceptación de #331). La bandeja entrega, de cada desafío publicado o cerrado
 * de una empresa de la región que observa la organización del contexto y que
 * llegó a invitación (I-10), el título, el estado, la región, las fechas y los
 * recuentos de invitaciones por estado con small-N (I-34). Nada de candidatos
 * descartados, nada de nombres, nada de escritura: gobernar el matching es de
 * la Secretaría Técnica (`match.manage`), y desde aquí no se ofrece ni un
 * control de eso.
 *
 * La entrada de navegación se ofrece con rol y tipo atados (`gestor_regional`
 * en una organización `estado`, I-2/I-3/I-4), y es «cortesía, no control»: la
 * relación de observación vigente la exige el SERVIDOR (0112), y una
 * organización `estado` sin relación recibe 403, que la bandeja enseña con la
 * frase del API. Esta página no vuelve a comprobar el rol: quien llega por URL
 * directa oye al servidor, que es quien decide.
 */

'use client';

import { Cargando } from '@/components/Cargando';
import { PageHeader } from '@/components/PageHeader';
import { ProcesosObservadosList } from '@/components/ProcesosObservadosList';
import { SinContexto } from '@/components/SinContexto';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import styles from '../needs/page.module.css';

export default function ProcesosDeLaRegionPage() {
  const { session, loading } = useSession();

  // Sólo la PRIMERA carga de sesión tapa (#311); mismo criterio que SessionGuard.
  if (loading && !session) {
    return <Cargando>Cargando los procesos de la región…</Cargando>;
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
        titulo="Procesos de la región"
        descripcion="Los procesos que observa tu organización se leen con un contexto activo. Elige uno y verás los desafíos de empresas de la región que llegaron a invitación."
      />
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={org.organizationName}
        titulo="Procesos de la región"
        bajada="Desafíos publicados o cerrados de empresas de tu región que llegaron a invitación, con cuántas invitaciones hay en cada estado. Las cifras bajo 5 casos no se publican. Sólo lectura: gestionar el matching es de la Secretaría Técnica."
      />
      <ProcesosObservadosList />
    </div>
  );
}
