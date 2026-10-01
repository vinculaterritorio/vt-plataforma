/**
 * Red de vínculos — VT-M05/M06 vistos como mapa, no como listado.
 *
 * Dos vistas de la misma red que el contexto puede ver (RLS): el grafo de
 * convenios y proyectos entre organizaciones, y la coropleta de dónde están.
 * No es la red nacional —esa cruza tenants y espera el umbral small-N (#99)—;
 * es la del ecosistema de quien mira.
 *
 * El Shell lo provee `(protected)/layout.tsx`. La carga vive en `RedContexto`,
 * separada para poder probarla sin sesión ni Shell.
 */
'use client';

import { PageHeader } from '@/components/PageHeader';
import { RedContexto } from '@/components/RedContexto';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import { Cargando } from '@/components/Cargando';

export default function RedPage() {
  const { session, loading } = useSession();

  // Sólo la PRIMERA carga de sesión tapa (#311). Cambiar de contexto vuelve a
  // poner `loading` en true con la sesión ya presente, y tapar entonces
  // desmontaría la pantalla entera. Mismo criterio que `SessionGuard`.
  if (loading && !session) {
    return <Cargando />;
  }
  if (!session) {
    return (
      <div role="alert">No se pudo iniciar sesión.</div>
    );
  }

  const org = workingOrganization(session);

  return (
    <div>
      <PageHeader
        organizacion={org?.organizationName}
        titulo="Red de vínculos"
        bajada={
          <>
            La red son las organizaciones con las que{' '}
            <strong>{org?.organizationName ?? 'tu organización'}</strong> comparte
            convenios y proyectos: ahí sólo se ve lo que tu contexto puede ver. El
            mapa es otra cosa y por eso se dice aparte — pinta{' '}
            <strong>todas</strong> las organizaciones registradas en la
            plataforma, estén o no vinculadas contigo.
          </>
        }
      />
      <RedContexto />
    </div>
  );
}
