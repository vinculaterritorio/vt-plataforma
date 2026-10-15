/**
 * Needs page — lists all needs (S-005)
 * T-04: el Shell lo provee (protected)/layout.tsx — no se duplica aquí.
 */

'use client';

import { NeedsList } from '@/components/NeedsList';
import { PageHeader } from '@/components/PageHeader';
import { useSession } from '@/contexts/SessionContext';
import { canRegisterNeed, canExportCatalogue } from '@/services/roles';
import { workingOrganization } from '@/services/session';
import styles from './page.module.css';
import { Cargando } from '@/components/Cargando';

export default function NeedsPage() {
  const { session, loading } = useSession();

  // Sólo la PRIMERA carga de sesión tapa (#311). Cambiar de contexto vuelve a
  // poner `loading` en true con la sesión ya presente, y tapar entonces
  // desmontaría la pantalla entera. Mismo criterio que `SessionGuard`.
  if (loading && !session) {
    return <Cargando>Cargando necesidades…</Cargando>;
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
      {/*
        * La cabecera del flujo. Tenía la suya, con `<h1>` de 28px y una miga que
        * repetía el título: al recorrer login → shell → necesidades, el titular
        * cambiaba de tamaño de una pantalla a otra y se leía como otro producto.
        *
        * La bajada dice QUIÉN PUEDE VERLO, que CLAUDE.md exige de toda pantalla
        * que guarde algo: es donde alguien decide si registra algo delicado. El
        * nombre sale del contexto activo, del servidor.
        *
        * #329. Decía «Todas las de {organización}… Se ven sólo dentro de la
        * organización». Las dos cosas dejaron de ser verdad: el listado trae
        * también necesidades de otras organizaciones (#327), y la convertida de
        * una empresa la leen las universidades de su región. La página no sabe
        * si hay ajenas —lo sabe la lista, al cargar—, así que el texto vale en
        * los dos casos, y dice «si es una empresa» porque no decide por el tipo
        * de organización: lo enuncia.
        */}
      <PageHeader
        organizacion={org.organizationName}
        titulo="Necesidades"
        bajada={`Cada fila dice de qué organización es. Las de ${org.organizationName} las ve sólo ${org.organizationName} mientras no se convierten en desafío; una vez convertidas, y si es una empresa, las leen también las universidades de su región, y la Secretaría Técnica cuando el desafío se envía a revisión, siempre sin poder cambiarlas. Las de otras organizaciones se leen aquí sin poder cambiarlas.`}
      />

      <NeedsList
        // #333 (I-4): rol Y tipo de organización; el tipo lo manda el servidor.
        canRegister={canRegisterNeed(org.role, org.organizationKind)}
        /*
         * #355 (H1 y H2 del CONTRA). Una organización `estado` no tiene
         * necesidades propias (0085), y lo que lee por observación no sale
         * en la exportación: el CSV saldría siempre vacío, así que no se le
         * ofrece. El API, además, le rechaza (400) el filtro de territorio.
         * Lo decide el tipo que manda el servidor; no concede nada.
         */
        canExport={canExportCatalogue(org.role) && org.organizationKind !== 'estado'}
        conFiltroDeEstado
        conFiltroDeTerritorio={org.organizationKind !== 'estado'}
      />
    </div>
  );
}
