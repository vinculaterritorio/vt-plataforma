/**
 * Top bar — brand + context chip
 * S-003: context always visible; changing recalculates permissions
 */

'use client';

import styles from './TopBar.module.css';
import { useSession } from '@/contexts/SessionContext';

interface TopBarProps {
  onContextClick?: () => void;
}

export function TopBar({ onContextClick }: TopBarProps) {
  const { session, loading } = useSession();

  if (loading) {
    return (
      <header className={styles.topBar} role="banner">
        <span className={styles.brand}>VinculaTerritorio</span>
        <div className={styles.spacer} />
      </header>
    );
  }

  if (!session) {
    return (
      <header className={styles.topBar} role="banner">
        <span className={styles.brand}>VinculaTerritorio</span>
        <div className={styles.spacer} />
      </header>
    );
  }

  const ctx = session.activeContext;

  return (
    <header className={styles.topBar} role="banner">
      <span className={styles.brand}>VinculaTerritorio</span>
      <button
        className={styles.chip}
        onClick={onContextClick}
        aria-haspopup="dialog"
        aria-label={`Contexto activo: ${ctx.organizationName}, ${ctx.role}. Cambiar contexto recalcula permisos ya autorizados; no otorga nuevos.`}
      >
        <span className={styles.org}>{ctx.organizationName}</span>
        <span className={styles.role}>{ctx.role}</span>
      </button>
      <div className={styles.spacer} />
    </header>
  );
}
