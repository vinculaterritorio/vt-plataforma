/**
 * Top bar — brand + context chip
 * S-003: context always visible; changing recalculates permissions
 */

'use client';

import { useState } from 'react';
import styles from './TopBar.module.css';
import { useSession } from '@/contexts/SessionContext';
import { logout } from '@/services/session';
import { BuscadorGlobal } from './BuscadorGlobal';

interface TopBarProps {
  onContextClick?: () => void;
}

export function TopBar({ onContextClick }: TopBarProps) {
  const { session, loading } = useSession();
  const [saliendo, setSaliendo] = useState(false);

  /**
   * Cerrar sesión son dos cierres, no uno: el del portal (la cookie, que el servidor
   * revoca) y el del proveedor. Si sólo se hiciera el primero, volver a «Entrar»
   * reingresaría sin pedir nada, porque la sesión del proveedor sigue viva — y la
   * persona creería que cerró y no cerró.
   */
  const cerrarSesion = async () => {
    setSaliendo(true);
    try {
      const { logoutUrl } = await logout();
      window.location.assign(logoutUrl);
    } catch {
      // Si el proveedor no responde, al menos la sesión del portal ya no sirve.
      setSaliendo(false);
      window.location.assign('/login');
    }
  };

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
  const sinContexto = !ctx;

  // Sesión autenticada sin contexto elegido todavía: el chip invita a elegirlo
  // en vez de mostrar una organización que nadie activó.
  const etiquetaOrg = ctx ? ctx.organizationName : 'Elegir contexto';
  const etiquetaRol = ctx ? ctx.role : '';

  const abrirContexto = () => {
    if (onContextClick) {
      onContextClick();
      return;
    }
    window.location.assign('/contexto');
  };

  return (
    <header className={styles.topBar} role="banner">
      <span className={styles.brand}>VinculaTerritorio</span>
      <button
        type="button"
        className={styles.chip}
        onClick={abrirContexto}
        aria-haspopup="dialog"
        data-empty={sinContexto ? 'true' : 'false'}
        aria-label={
          ctx
            ? `Contexto activo: ${ctx.organizationName}, ${ctx.role}. Cambiar contexto recalcula permisos ya autorizados; no otorga nuevos.`
            : 'Todavía no has elegido un contexto de trabajo. Elige uno para continuar.'
        }
      >
        <span className={styles.org}>{etiquetaOrg}</span>
        {etiquetaRol ? (
          <span className={styles.role}>{etiquetaRol}</span>
        ) : (
          <span className={styles.helper}>Sin contexto activo</span>
        )}
      </button>
      {/*
        * El buscador va entre el contexto y la persona, y no en una pantalla
        * propia: «búsqueda global transversal» sólo significa algo si está en
        * todas. Sólo aparece con sesión — sin contexto no hay nada que buscar y
        * el API contestaría 401.
        */}
      <BuscadorGlobal />
      <div className={styles.spacer} />
      <span className={styles.persona}>{session.displayName}</span>
      <button
        type="button"
        className={styles.salir}
        onClick={cerrarSesion}
        disabled={saliendo}
      >
        {saliendo ? 'Cerrando…' : 'Cerrar sesión'}
      </button>
    </header>
  );
}
