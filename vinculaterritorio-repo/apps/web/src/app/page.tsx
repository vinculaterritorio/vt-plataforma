/**
 * Root home page — redirects to login if not authenticated
 * SessionProvider loads from root layout, so this can check auth state
 */

'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/contexts/SessionContext';
import Link from 'next/link';
import { NeedsList } from '@/components/NeedsList';
import styles from './page.module.css';

export default function HomePage() {
  const router = useRouter();
  const { session, loading } = useSession();

  useEffect(() => {
    // Redirect to login if not authenticated (after loading)
    if (!loading && !session) {
      router.push('/login');
    }
  }, [session, loading, router]);

  // Show loading state while checking session
  if (loading) {
    return (
      <div className={styles.loading}>Cargando sesión...</div>
    );
  }

  // This should not render if redirecting, but keep as fallback
  if (!session) {
    return null;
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
