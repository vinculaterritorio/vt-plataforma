/**
 * Capacidades — M02. Busca en la organización propia Y en lo que otras han
 * compartido con el ecosistema: es la única pantalla del sistema que cruza el
 * tenant a propósito.
 */

'use client';

import { CapabilitiesSearch } from '@/components/CapabilitiesSearch';
import { EnlaceAccion } from '@/components/EnlaceAccion';
import { PageHeader } from '@/components/PageHeader';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import styles from './page.module.css';

export default function CapabilitiesPage() {
  const { session, loading } = useSession();

  if (loading) {
    return <div className={styles.loading}>Cargando capacidades…</div>;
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
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>Capacidades</h1>
          <p className={styles.subtitle}>
            Elige un contexto con «Elegir contexto» para buscar capacidades.
          </p>
        </div>
      </div>
    );
  }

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
        bajada="Lo que cada institución sabe hacer. Aquí se ven las tuyas y las que otras han compartido con el ecosistema; el nombre de una persona de otra institución no se muestra."
        accion={
          <EnlaceAccion href="/capabilities/new" variante="secundario">
            Registrar una capacidad
          </EnlaceAccion>
        }
      />
      <CapabilitiesSearch />
    </div>
  );
}
