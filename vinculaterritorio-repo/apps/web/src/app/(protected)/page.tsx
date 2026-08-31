/**
 * Home page — Mi trabajo (S-004)
 * Lists draft needs; shows CTA to create or continue
 * Protected by SessionGuard in (protected) layout
 */

'use client';

import Link from 'next/link';
import { NeedsList } from '@/components/NeedsList';
import { useSession } from '@/contexts/SessionContext';
import styles from './page.module.css';

export default function HomePage() {
  const { session } = useSession();

  if (!session) {
    return null; // SessionGuard will redirect if not authenticated
  }

  const ctx = session.activeContext;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>
          {ctx.organizationName} · Mi trabajo
        </p>
        <h1 className={styles.title}>Mi trabajo</h1>
        <p className={styles.subtitle}>
          Solo tu organización ve estos borradores. Guardar no publica.
        </p>
      </div>

      <div className={styles.actions}>
        <Link href="/needs/new" className={`${styles.btn} ${styles.btnPrimary}`}>
          Registrar necesidad
        </Link>
        <button className={`${styles.btn} ${styles.btnSecondary}`}>
          Continuar borrador
        </button>
      </div>

      <NeedsList status="draft" />
    </div>
  );
}
