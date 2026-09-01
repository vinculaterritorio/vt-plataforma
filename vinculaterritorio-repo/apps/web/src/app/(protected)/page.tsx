/**
 * Home page — Mi trabajo (S-004)
 * Lists draft needs; shows CTA to create or continue
 * Protected by SessionGuard in (protected) layout
 */

'use client';

import Link from 'next/link';
import { NeedsList } from '@/components/NeedsList';
import { useSession } from '@/contexts/SessionContext';
import { canRegisterNeed, canStructureNeed } from '@/services/roles';
import styles from './page.module.css';

export default function HomePage() {
  const { session } = useSession();

  if (!session) {
    return null; // SessionGuard will redirect if not authenticated
  }

  const ctx = session.activeContext;

  // CU-2: sin contexto no se ofrecen acciones que van a fallar — se guía.
  if (!ctx) {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>Mi trabajo</h1>
          <p className={styles.subtitle}>
            Para comenzar, elige un contexto con el botón «Elegir contexto» de la
            barra superior. Ahí defines con qué organización trabajas.
          </p>
        </div>
      </div>
    );
  }

  const role = ctx.role;
  const registra = canRegisterNeed(role);
  const estructura = canStructureNeed(role);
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
