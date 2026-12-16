/**
 * Desafíos — S-007. Lista GET /challenges del tenant del contexto.
 */

'use client';

import Link from 'next/link';
import { buttonLinkProps } from '@vt/ui';
import { canConvertNeed, canExportCatalogue } from '@/services/roles';
import { ChallengesList } from '@/components/ChallengesList';
import { PageHeader } from '@/components/PageHeader';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import styles from './page.module.css';
import { SinContexto } from '@/components/SinContexto';
import { Cargando } from '@/components/Cargando';

export default function ChallengesPage() {
  const { session, loading } = useSession();

  // Sólo la PRIMERA carga de sesión tapa (#311). Cambiar de contexto vuelve a
  // poner `loading` en true con la sesión ya presente, y tapar entonces
  // desmontaría la pantalla entera. Mismo criterio que `SessionGuard`.
  if (loading && !session) {
    return <Cargando>Cargando desafíos…</Cargando>;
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
        titulo="Desafíos"
        descripcion="Los desafíos nacen de las necesidades de una organización. Elige el contexto y verás los suyos, en el estado en que estén."
      />
    );
  }

  const puedeConvertir = canConvertNeed(org.role);

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={org.organizationName}
        titulo="Desafíos"
        bajada="Nacen de una necesidad convertida. Guardar un borrador no publica."
        accion={
          puedeConvertir ? (
            <Link href="/needs" {...buttonLinkProps()}>
              Elegir una necesidad para convertir
            </Link>
          ) : undefined
        }
      />
      <ChallengesList
        canExport={canExportCatalogue(org.role)}
        canConvert={puedeConvertir}
      />
    </div>
  );
}
