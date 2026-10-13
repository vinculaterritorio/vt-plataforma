/**
 * Capacidades — M02. Busca en la organización propia Y en lo que otras han
 * compartido con la región: es la única pantalla del sistema que cruza el
 * tenant a propósito.
 *
 * «La región» y no «el ecosistema» (I-6): ver `CAPABILITY_SHARED_SCOPE` en
 * `services/labels.ts`, que también dice lo que esa palabra no garantiza.
 */

'use client';

import { CapabilitiesSearch } from '@/components/CapabilitiesSearch';
import { EnlaceAccion } from '@/components/EnlaceAccion';
import { PageHeader } from '@/components/PageHeader';
import { SinContexto } from '@/components/SinContexto';
import { useSession } from '@/contexts/SessionContext';
import { CAPABILITY_SHARED_SCOPE } from '@/services/labels';
import { canManageCapabilities } from '@/services/roles';
import { workingOrganization } from '@/services/session';
import styles from './page.module.css';
import { Cargando } from '@/components/Cargando';

export default function CapabilitiesPage() {
  const { session, loading } = useSession();

  // Sólo la PRIMERA carga de sesión tapa (#311). Cambiar de contexto vuelve a
  // poner `loading` en true con la sesión ya presente, y tapar entonces
  // desmontaría la pantalla entera. Mismo criterio que `SessionGuard`.
  if (loading && !session) {
    return <Cargando>Cargando capacidades…</Cargando>;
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
        titulo="Capacidades"
        descripcion={`Las capacidades se buscan desde una organización: quién sabe hacer qué en ${CAPABILITY_SHARED_SCOPE}, y con quién puedes contar. Elige el contexto para empezar.`}
      />
    );
  }

  // #330 (I-4): crear y editar capacidades corresponde a universidad con
  // gestor institucional. Si la web no conoce el tipo de organización, no
  // ofrece («no saber el tipo no autoriza», mismo criterio que #333).
  const puedeGestionar = canManageCapabilities(org.role, org.organizationKind);

  return (
    <div className={styles.page}>
      {/*
        * La miga decía «UnACh · Capacidades» y repetía el `<h1>` de debajo, o sea
        * gastaba la única línea disponible en algo que ya está a la vista. Y el
        * enlace de registrar vivía DENTRO del párrafo explicativo: quien navega
        * con teclado lo encontraba sólo después de leer la explicación entera.
        *
        * `territorio` no se pasa: `GET /session` no lo serializa y `GET /contexts`
        * lo emite en `null` —brecha B-01, anotada en `membership.repository`—.
        * `PageHeader` omite lo que no tiene dato en vez de inventarlo.
        */}
      <PageHeader
        organizacion={org.organizationName}
        titulo="Capacidades"
        bajada={`Lo que cada institución sabe hacer. Aquí se ven las tuyas y las que otras han compartido con ${CAPABILITY_SHARED_SCOPE}; el nombre de una persona de otra institución no se muestra.`}
        accion={
          puedeGestionar ? (
            <EnlaceAccion href="/capabilities/new" variante="secundario">
              Registrar una capacidad
            </EnlaceAccion>
          ) : undefined
        }
      />
      {/* La membresía, para que el listado sólo recoja el aviso que se dejó
          desde ESTE contexto al guardar o registrar una capacidad. */}
      <CapabilitiesSearch canManage={puedeGestionar} membershipId={org.membershipId} />
    </div>
  );
}
