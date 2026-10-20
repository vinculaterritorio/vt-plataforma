/**
 * /territorio/cifras — las cifras del territorio (#332 pieza D, I-11 e I-35).
 *
 * M-03, M-04 y M-05 por región y mes, en celdas con small-N. Las ve el
 * gobierno regional con relación de observación vigente y quien administra la
 * plataforma; lo decide el SERVIDOR (`regional.analytics.view`). Esta página
 * no vuelve a comprobar el rol: la entrada de navegación es cortesía
 * (`puedeVerCifrasDelTerritorio`) y quien llega por URL directa oye al API,
 * que responde 403 con la frase que dice a quién pedirlo.
 *
 * La plataforma lee por su camino y sin contexto (pregunta 6.7): por eso,
 * para ella, «sin contexto» no corta. Para cualquier otra persona, sí: las
 * cifras se leen con el contexto del gobierno regional.
 *
 * `/indicators` —las cifras de la propia organización— no cambia.
 */

'use client';

import { Cargando } from '@/components/Cargando';
import { CifrasDelTerritorio } from '@/components/CifrasDelTerritorio';
import { PageHeader } from '@/components/PageHeader';
import { SinContexto } from '@/components/SinContexto';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import styles from '../../needs/page.module.css';

const TITULO = 'Cifras del territorio';
const BAJADA =
  'Necesidades y desafíos de empresas por región y mes, y cuántas necesidades llegan a desafío. Una celda se publica sólo con un mínimo de organizaciones y de casos. Fórmulas en propuesta: no es un resultado atribuible a nadie. Sólo lectura.';

export default function CifrasDelTerritorioPage() {
  const { session, loading } = useSession();

  // Sólo la PRIMERA carga de sesión tapa (#311); mismo criterio que SessionGuard.
  if (loading && !session) {
    return <Cargando>Cargando las cifras del territorio…</Cargando>;
  }

  if (!session) {
    return (
      <div className={styles.error} role="alert">
        No se pudo iniciar sesión.
      </div>
    );
  }

  const org = workingOrganization(session);
  if (!org && !session.platformAdmin) {
    return (
      <SinContexto
        titulo={TITULO}
        descripcion="Las cifras del territorio se leen con el contexto del gobierno regional. Elige ese contexto y verás las de la región que observa tu organización."
      />
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader
        {...(org ? { organizacion: org.organizationName } : {})}
        titulo={TITULO}
        bajada={BAJADA}
      />
      <CifrasDelTerritorio />
    </div>
  );
}
