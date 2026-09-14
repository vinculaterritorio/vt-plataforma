/**
 * Needs page — lists all needs (S-005)
 * T-04: el Shell lo provee (protected)/layout.tsx — no se duplica aquí.
 */

'use client';

import { NeedsList } from '@/components/NeedsList';
import { useSession } from '@/contexts/SessionContext';
import { canRegisterNeed } from '@/services/roles';
import { workingOrganization } from '@/services/session';
import styles from './page.module.css';

export default function NeedsPage() {
  const { session, loading } = useSession();

  if (loading) {
    return <div className={styles.loading}>Cargando necesidades...</div>;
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
          <h1 className={styles.title}>Necesidades</h1>
          <p className={styles.subtitle}>
            Elige un contexto con el botón «Elegir contexto» de la barra superior
            para ver las necesidades de tu organización.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>
          {`${org.organizationName} · Necesidades`}
        </p>
        <h1 className={styles.title}>Necesidades</h1>
        {/*
          QUIÉN PUEDE VER ESTO, dicho en la pantalla y no sólo en el modelo.
          CLAUDE.md lo exige: «toda pantalla que guarde algo enuncia en texto
          quién puede verlo». La dirección 40 lo escribe en la bajada de la lista
          y tiene razón en ponerlo aquí: es donde alguien decide si registra algo
          delicado. El nombre sale del contexto activo, del servidor.
        */}
        <p className={styles.subtitle}>
          {`Todas las de ${org.organizationName}, en cualquier estado. Ninguna se ve fuera de la organización.`}
        </p>
      </div>

      <NeedsList canRegister={canRegisterNeed(org.role)} conFiltroDeEstado />
    </div>
  );
}
