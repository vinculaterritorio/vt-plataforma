/**
 * Home page — Mi trabajo (S-004)
 * Lists draft needs; shows CTA to create or continue
 * Protected by SessionGuard in (protected) layout
 *
 * MUDADA en el merge (OPCION 1): estaba en app/(protected)/page.tsx, que resolvia
 * a '/' igual que la landing publica que trae el remoto en app/page.tsx. Dos
 * paginas paralelas sobre la misma ruta: una de las dos se quedaba sin URL, y la
 * que se quedaba sin URL era esta -la unica pantalla con «Reclamar administracion
 * de la plataforma»-. Ahora vive en /mi-trabajo, dentro de (protected), asi que
 * conserva SessionGuard y Shell. Apuntan aqui: SideNav.tsx, la landing
 * (router.replace en app/page.tsx), auth/callback/page.tsx y contexto/page.tsx.
 */

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Building2 } from 'lucide-react';
import { Alert, Button, EmptyState, buttonLinkProps } from '@vt/ui';
import { NeedsList } from '@/components/NeedsList';
import { WorkQueue } from '@/components/WorkQueue';
import { useSession } from '@/contexts/SessionContext';
import {
  canRegisterNeed,
  canStructureNeed,
  seConoceElTipo,
  TIPO_SIN_COMPROBAR,
} from '@/services/roles';
import { workingOrganization } from '@/services/session';
import { PageHeader } from '@/components/PageHeader';
import { claimPlatform, getPlatformStatus } from '@/services/platform';
import styles from './page.module.css';

export default function HomePage() {
  const { session, refreshSession } = useSession();
  const [canClaim, setCanClaim] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    if (!session || session.platformAdmin) {
      setCanClaim(false);
      setStatusError(null);
      return;
    }
    getPlatformStatus()
      .then((s) => {
        setCanClaim(!s.claimed);
        setStatusError(null);
      })
      .catch(() => {
        setCanClaim(false);
        setStatusError(
          'No se pudo comprobar si el puesto de administración está libre. Recarga la página.',
        );
      });
  }, [session]);

  async function onClaim() {
    setClaiming(true);
    setClaimError(null);
    try {
      await claimPlatform();
      await refreshSession();
    } catch (err) {
      setClaimError(
        err instanceof Error ? err.message : 'No se pudo reclamar el puesto.',
      );
    } finally {
      setClaiming(false);
    }
  }

  if (!session) {
    return null; // SessionGuard will redirect if not authenticated
  }

  const ctx = workingOrganization(session);
  const claimBlock = (canClaim || statusError || claimError) && (
    <div className={styles.actions}>
      {canClaim && (
        <p className={styles.subtitle}>
          Nadie administra la plataforma todavía. Si eres quien la opera,
          reclama el puesto: verás Personas y Plataforma. Las cifras de
          operación aparecen cuando hay una organización de trabajo.
        </p>
      )}
      {statusError && (
        <Alert
          variant="warning"
          title="No se pudo comprobar el puesto de administración"
          description={statusError}
        />
      )}
      {claimError && (
        <Alert
          variant="danger"
          title="No se pudo reclamar el puesto"
          description={claimError}
        />
      )}
      {canClaim && (
        <Button type="button" loading={claiming} onClick={onClaim}>
          Reclamar administración de la plataforma
        </Button>
      )}
    </div>
  );

  // CU-2: sin contexto no se ofrecen acciones que van a fallar — se guía.
  if (!ctx) {
    return (
      <div className={styles.page}>
        {/* Sin `organizacion`: no hay contexto, y PageHeader omite la linea
            de sitio en vez de inventar un alcance que la pantalla no tiene. */}
        <PageHeader
          titulo="Mi trabajo"
          bajada={
            session.platformAdmin
              ? 'Elige una organización con «Elegir contexto». Actuar no inventa un rol de membresía.'
              : 'Para comenzar, elige un contexto con el botón «Elegir contexto» de la barra superior. Si acabas de ingresar con Google y no ves organizaciones, un gestor debe asignarte una membresía.'
          }
        />
        <EmptyState
          icon={<Building2 aria-hidden="true" focusable="false" />}
          headingLevel={2}
          title="Aún no tienes un contexto activo"
          description="Elegir contexto define con qué organización trabajas ahora. Desde ahí se recalculan permisos ya autorizados."
          nota="Guardar no publica. Verás solo datos de la organización que elijas."
        >
          {/*
            * Enlace, no boton: «Elegir contexto» NAVEGA a /contexto. Antes se
            * pintaba con `.btn`+`.btnPrimary`, una copia de la hoja del boton
            * que vivia en el CSS de esta pagina. `buttonLinkProps` da el mismo
            * aspecto sin duplicar la hoja y sin convertir el enlace en boton.
            */}
          <Link href="/contexto" {...buttonLinkProps()}>
            Elegir contexto
          </Link>
        </EmptyState>
        {claimBlock}
      </div>
    );
  }

  const role = ctx.role;
  // #333 (I-4): registrar es de una empresa. El tipo viene del servidor en el
  // contexto activo; sin él no se ofrece el alta.
  const registra = canRegisterNeed(role, ctx.organizationKind);
  const estructura = canStructureNeed(role);
  // Con el rol de quien registra y SIN tipo (un API anterior a #333) no se sabe
  // si esta organización es una empresa: no se le dice ni que registre ni que
  // «las necesidades las registra la industria», que sería hablarle de sí misma
  // como de otra. Se dice que no se pudo comprobar.
  const tipoSinComprobar =
    role === 'representante_empresarial' && !seConoceElTipo(ctx.organizationKind);
  const subtitle = tipoSinComprobar
    ? `Contexto de ${ctx.organizationName}. ${TIPO_SIN_COMPROBAR} Guardar no publica.`
    : registra
    ? `Registra la necesidad de ${ctx.organizationName}. Solo tu empresa ve el borrador. Guardar no publica.`
    : estructura
      ? `Estructura el trabajo de ${ctx.organizationName}. Las necesidades territoriales las registra la industria. Guardar no publica.`
      : `Contexto de ${ctx.organizationName}. Guardar no publica.`;

  return (
    <div className={styles.page}>
      {/* La cabecera del flujo, la misma que el resto. La miga decía
          «{org} · Mi trabajo» y repetía el título de debajo. */}
      <PageHeader
        organizacion={ctx.organizationName}
        titulo="Mi trabajo"
        bajada={subtitle}
        accion={
          registra && (
            <Link href="/needs/new" {...buttonLinkProps()}>
              Registrar necesidad
            </Link>
          )
        }
      />

      {claimBlock}

      {/*
        * VT-CORE-RF-001 y VT-UX-WQ-001: la bandeja va ARRIBA de los borradores.
        * Lo que ya tiene plazo pesa más que lo que todavía no ha empezado, y una
        * bandeja debajo de una lista larga es una bandeja que nadie mira.
        */}
      <WorkQueue />

      {/*
        El título NO es decoración: sin él, esta tabla quedaba justo debajo de
        «Pendientes · No hay nada pendiente en esta organización» y la
        desmentía. Son dos listas distintas y ahora lo dicen. Medido conduciendo
        el producto el 09-09-2026.
      */}
      <NeedsList status="draft" canRegister={registra} titulo="Borradores" />
    </div>
  );
}
