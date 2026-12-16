/**
 * Home page — Mi trabajo (S-004)
 * Lists draft needs; shows CTA to create or continue
 * Protected by SessionGuard in (protected) layout
 *
 * MUDADA en el merge (OPCION 1): estaba en app/(protected)/page.tsx, que resolvia
 * a '/' igual que la landing publica que trae el remoto en app/page.tsx. Dos
 * paginas paralelas sobre la misma ruta: una de las dos se quedaba sin URL, y la
 * que se quedaba sin URL era esta. Ahora vive en /mi-trabajo, dentro de
 * (protected), asi que conserva SessionGuard y Shell. Apuntan aqui: SideNav.tsx,
 * la landing (router.replace en app/page.tsx), auth/callback/page.tsx y
 * contexto/page.tsx.
 *
 * AQUI NO SE OFRECE LA ADMINISTRACION DE LA PLATAFORMA (#346). Esta era la unica
 * pantalla con el boton «Reclamar administracion de la plataforma»: al montar
 * preguntaba al API si el puesto estaba libre y, si lo estaba, lo ofrecia a
 * quien fuera. Orden del dueno del 07-10-2026: «esto jamas debe y puede ser un
 * ofrecimiento real». Se retiraron el boton, su texto, la consulta y sus avisos,
 * y en el API la ruta. Quien administra la plataforma lo es porque operacion se
 * lo otorgo; la pantalla lo lee de `session.platformAdmin` y no pregunta mas.
 * No lo repongas: lo vigila `page.test.tsx`.
 */

'use client';

import Link from 'next/link';
import { Building2 } from 'lucide-react';
import { EmptyState, buttonLinkProps } from '@vt/ui';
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
import styles from './page.module.css';

export default function HomePage() {
  const { session } = useSession();

  if (!session) {
    return null; // SessionGuard will redirect if not authenticated
  }

  const ctx = workingOrganization(session);

  // CU-2: sin contexto no se ofrecen acciones que van a fallar — se guía.
  if (!ctx) {
    return (
      <div className={styles.page}>
        {/* Sin `organizacion`: no hay contexto, y PageHeader omite la linea
            de sitio en vez de inventar un alcance que la pantalla no tiene. */}
        {/* Quien asigna membresías es la administración de la plataforma, no «un
            gestor» (L-196, decisión del dueño del 07-10-2026). */}
        <PageHeader
          titulo="Mi trabajo"
          bajada={
            session.platformAdmin
              ? 'Elige una organización con «Elegir contexto». Actuar no inventa un rol de membresía.'
              : 'Para comenzar, elige un contexto con el botón «Elegir contexto» de la barra superior. Si acabas de ingresar con Google y no ves organizaciones, la administración de la plataforma debe asignarte una membresía.'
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

      {/*
        * VT-CORE-RF-001 y VT-UX-WQ-001: la bandeja va ARRIBA de los borradores.
        * Lo que ya tiene plazo pesa más que lo que todavía no ha empezado, y una
        * bandeja debajo de una lista larga es una bandeja que nadie mira.
        */}
      <WorkQueue />

      <p className={styles.enlaceOperativo}>
        <Link href="/internships" className={styles.enlacePracticas}>
          Ver prácticas y tesis en curso
        </Link>
      </p>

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
