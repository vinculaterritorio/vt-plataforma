/**
 * Home page — Mi trabajo (S-004).
 *
 * La ruta `/` la gana `app/page.tsx` (landing pública). Este archivo queda como
 * implementación de «mi trabajo» si esa colisión se resuelve; el flujo vivo
 * post-login usa `/contexto` (reclamo C-16) y `/needs`.
 */

'use client';

import Link from 'next/link';
import { NeedsList } from '@/components/NeedsList';
import { ClaimPlatformBlock } from '@/components/ClaimPlatformBlock';
import { useSession } from '@/contexts/SessionContext';
import { canRegisterNeed, canStructureNeed } from '@/services/roles';
import { workingOrganization } from '@/services/session';
import styles from './page.module.css';

export default function HomePage() {
  const { session } = useSession();

  if (!session) {
    return null;
  }

  const ctx = workingOrganization(session);

  if (!ctx) {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>Mi trabajo</h1>
          <p className={styles.subtitle}>
            {session.platformAdmin
              ? 'Elige una organización con «Elegir contexto» o actúa desde Plataforma. Actuar no inventa un rol de membresía.'
              : 'Para comenzar, elige un contexto. Si acabas de ingresar y no ves organizaciones, reclama el puesto si está libre o pídele una membresía a quien administra.'}
          </p>
        </div>
        <section className={styles.emptyState} aria-live="polite" aria-label="Sin contexto activo">
          <h2 className={styles.emptyTitle}>Aún no tienes un contexto activo</h2>
          <p className={styles.emptyText}>
            Elegir contexto define con qué organización trabajas ahora. Desde ahí se recalculan permisos ya autorizados.
          </p>
          <div className={styles.emptyActions}>
            <Link href="/contexto" className={`${styles.btn} ${styles.btnPrimary}`}>
              Elegir contexto
            </Link>
          </div>
          <p className={styles.emptyMeta}>
            Guardar no publica. Verás solo datos de la organización que elijas.
          </p>
        </section>
        <ClaimPlatformBlock />
      </div>
    );
  }

  const role = ctx.role;
  const registra = canRegisterNeed(role, session.platformAdmin);
  const estructura = canStructureNeed(role, session.platformAdmin);
  const subtitle = registra
    ? `Registra la necesidad de ${ctx.organizationName}. Solo tu empresa ve el borrador. Guardar no publica.`
    : estructura
      ? `Estructura el trabajo de ${ctx.organizationName}. Las necesidades territoriales las registra la industria. Guardar no publica.`
      : `Contexto de ${ctx.organizationName}. Guardar no publica.`;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>{`${ctx.organizationName} · Mi trabajo`}</p>
        <h1 className={styles.title}>Mi trabajo</h1>
        <p className={styles.subtitle}>{subtitle}</p>
      </div>

      <ClaimPlatformBlock />

      {registra && (
        <div className={styles.actions}>
          <Link href="/needs/new" className={`${styles.btn} ${styles.btnPrimary}`}>
            Registrar necesidad
          </Link>
        </div>
      )}

      <NeedsList status="draft" canRegister={registra} />
    </div>
  );
}
