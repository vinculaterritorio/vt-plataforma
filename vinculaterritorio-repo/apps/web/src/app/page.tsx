/**
 * Home page — Mi trabajo (S-004)
 * Lists draft needs; shows CTA to create or continue
 */

'use client';

import Link from 'next/link';
import { Shell } from '@/components/Shell';
import { NeedsList } from '@/components/NeedsList';
import { useSession } from '@/contexts/SessionContext';
import { AccesoRequerido, ContextoRequerido } from '@/components/AccesoRequerido';
import styles from './page.module.css';

export default function HomePage() {
  const { session, loading } = useSession();

  if (loading) {
    return (
      <Shell>
        <div className={styles.loading}>Cargando sesión...</div>
      </Shell>
    );
  }

  if (!session) {
    return (
      <Shell>
        <AccesoRequerido />
      </Shell>
    );
  }

  const ctx = session.activeContext;

  // Acceder no otorga contexto: elegirlo es una acción aparte (S-003, ADR-026).
  if (!ctx) {
    return (
      <Shell>
        <ContextoRequerido />
      </Shell>
    );
  }

  return (
    <Shell>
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
    </Shell>
  );
}
