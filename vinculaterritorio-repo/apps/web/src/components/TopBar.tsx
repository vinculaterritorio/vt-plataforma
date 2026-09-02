/**
 * Top bar — brand + context chip
 * S-003: context always visible; changing recalculates permissions
 */

'use client';

import styles from './TopBar.module.css';
import { useSession } from '@/contexts/SessionContext';
import { getRoleLabel } from '@/services/roles';
import { workingOrganization } from '@/services/session';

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

  const ctx = workingOrganization(session);

  if (!ctx) {
    // CU-1: sin contexto activo, el chip sigue siendo la única puerta al
    // ContextSwitcher — un botón real evita el callejón sin salida post-login.
    return (
      <header className={styles.topBar} role="banner">
        <span className={styles.brand}>VinculaTerritorio</span>
        <button
          className={styles.chip}
          onClick={onContextClick}
          aria-haspopup="dialog"
          aria-label="Sin contexto activo. Elegir contexto para trabajar con tu organización."
        >
          <span className={styles.org}>Elegir contexto</span>
        </button>
        <div className={styles.spacer} />
        <a className={styles.logout} href="/api/v1/auth/logout">
          Cerrar sesión
        </a>
      </header>
    );
  }

  const roleLabel = ctx.role
    ? getRoleLabel(ctx.role)
    : session.platformAdmin
      ? 'Administración de plataforma'
      : '';

  return (
    <header className={styles.topBar} role="banner">
      <span className={styles.brand}>VinculaTerritorio</span>
      <button
        className={styles.chip}
        onClick={onContextClick}
        aria-haspopup="dialog"
        aria-label={`Contexto activo: ${ctx.organizationName}${roleLabel ? `, ${roleLabel}` : ''}. Cambiar contexto recalcula permisos ya autorizados; no otorga nuevos.`}
      >
        <span className={styles.org}>{ctx.organizationName}</span>
        <span className={styles.role}>{roleLabel}</span>
      </button>
      <div className={styles.spacer} />
      <a className={styles.logout} href="/api/v1/auth/logout">
        Cerrar sesión
      </a>
    </header>
  );
}
