/**
 * Top bar — brand + context chip
 * S-003: context always visible; changing recalculates permissions
 */

'use client';

import { useState } from 'react';
import { ChevronsUpDown, CircleUser, LogOut } from 'lucide-react';
import { Button } from '@vt/ui';
import styles from './TopBar.module.css';
import { useSession } from '@/contexts/SessionContext';
import { logout } from '@/services/session';
import { getRoleLabel } from '@/services/roles';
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
      // replace: misma pestaña y sin dejar /mi-trabajo en el historial para un Back
      // que reabra contenido protegido con la cookie ya muerta.
      window.location.replace(logoutUrl);
    } catch {
      // Si el proveedor no responde, al menos la sesión del portal ya no sirve.
      setSaliendo(false);
      window.location.replace('/login?reason=cerrada');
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
  /*
   * La ETIQUETA del catálogo, no el identificador.
   *
   * Hasta el 14-09-2026 esto era `ctx.role` a pelo, así que el chip que está en
   * todas las pantallas del producto —y su `aria-label`, o sea también lo que
   * oye quien usa lector de pantalla— decía «representante_empresarial». Un
   * identificador snake_case es lo que se persiste y lo que se manda al
   * servidor; en pantalla es una fuga de la base de datos, y `data/roles.md`
   * §4.4 punto 3 lo prohíbe expresamente.
   *
   * `getRoleLabel` es el único mapa permitido (T-02) y, si el id no está en el
   * catálogo, devuelve el id crudo en vez de inventarse una etiqueta: peor es
   * enseñar un nombre bonito para un rol que nadie definió.
   */
  const etiquetaRol = ctx ? getRoleLabel(ctx.role) : '';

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
            ? `Contexto activo: ${ctx.organizationName}, ${etiquetaRol}. Cambiar contexto recalcula permisos ya autorizados; no otorga nuevos.`
            : 'Todavía no has elegido un contexto de trabajo. Elige uno para continuar.'
        }
      >
        <span className={styles.org}>{etiquetaOrg}</span>
        {etiquetaRol ? (
          <span className={styles.role}>{etiquetaRol}</span>
        ) : (
          <span className={styles.helper}>Sin contexto activo</span>
        )}
        {/*
          * El chevron NO es adorno: hasta el 13-09-2026 este control se veia
          * exactamente igual que una etiqueta de solo lectura, asi que nada
          * decia que se pudiera abrir. `aria-haspopup="dialog"` ya lo contaba a
          * quien usa lector de pantalla; a quien mira, no se lo contaba nadie.
          * Doble punta (arriba y abajo) y no una sola: esto conmuta entre
          * contextos, no despliega una lista hacia abajo.
          */}
        <ChevronsUpDown className={styles.chipIcon} aria-hidden="true" focusable="false" />
      </button>
      {/*
        * El buscador va entre el contexto y la persona, y no en una pantalla
        * propia: «búsqueda global transversal» sólo significa algo si está en
        * todas. Sólo aparece con sesión — sin contexto no hay nada que buscar y
        * el API contestaría 401.
        */}
      <span className={styles.buscadorCaja}>
        <BuscadorGlobal />
      </span>
      <div className={styles.spacer} />
      <span className={styles.persona}>
        <CircleUser className={styles.personaIcon} aria-hidden="true" focusable="false" />
        <span className={styles.personaNombre}>{session.displayName}</span>
      </span>
      {/*
        * El Button de `@vt/ui`, no un boton a mano.
        *
        * Hasta el 13-09-2026 esto era `<button className={styles.salir}>` con su
        * propio padding, su propio borde y su propio `:disabled`: una copia del
        * boton del sistema que habia que mantener aparte y que se desviaba sola.
        * Justo el sintoma que hace que un producto se vea hecho a retazos.
        *
        * `loading` en vez de `disabled` a secas: el boton ya sabe poner
        * `aria-busy` y bloquearse solo mientras dura la salida, y el rotulo dice
        * lo que esta pasando en vez de quedarse mudo y gris.
        */}
      <span className={styles.salirCaja}>
        <Button
          variant="secondary"
          iconStart={LogOut}
          onClick={cerrarSesion}
          loading={saliendo}
        >
          {saliendo ? 'Cerrando…' : 'Cerrar sesión'}
        </Button>
      </span>
      <span className={styles.salirCajaIcono}>
        <Button
          variant="secondary"
          onClick={cerrarSesion}
          loading={saliendo}
          aria-label={saliendo ? 'Cerrando sesión…' : 'Cerrar sesión'}
          size="compact"
        >
          <LogOut className={styles.logoutIcon} aria-hidden="true" focusable="false" />
        </Button>
      </span>
    </header>
  );
}
