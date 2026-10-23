/**
 * Top bar — brand + context chip
 * S-003: context always visible; changing recalculates permissions
 */

'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronsUpDown, LogOut } from 'lucide-react';
import { Button } from '@vt/ui';
import styles from './TopBar.module.css';
import { useSession } from '@/contexts/SessionContext';
import { logout } from '@/services/session';
import { getRoleWithKindLabel } from '@/services/roles';
import { BuscadorGlobal } from './BuscadorGlobal';
import { Marca } from './Marca';

/**
 * Dos letras a partir de un nombre. Sin inventar: si sólo hay una palabra, sale
 * una letra, y si no hay nada utilizable no sale nada en vez de un signo raro.
 *
 * Se descartan las partículas —«de», «del», «la», «y»— porque «Universidad de
 * Chile» daría «UD» y lo que la gente reconoce es «UC».
 */
const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e']);

export function inicialesDe(nombre: string): string {
  return nombre
    .split(/\s+/)
    .filter((p) => p && !PARTICULAS.has(p.toLowerCase()))
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

interface TopBarProps {
  onContextClick?: () => void;
}

export function TopBar({ onContextClick }: TopBarProps) {
  const { session } = useSession();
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

  /*
   * NO hay rama `if (loading)` (#311). La hubo, y vaciaba la barra cada vez que
   * `loading` pasaba a true: activar un contexto lo pone en true con la sesión
   * YA presente, así que cambiar de contexto borraba el chip, el nombre y
   * «Cerrar sesión» y los volvía a pintar. El cambio de contexto no se anima
   * ni parpadea (CLAUDE.md § Movimiento): mientras llega la sesión nueva se
   * sigue viendo la anterior, que sigue siendo cierta hasta que el servidor
   * conteste. Sólo sin sesión —la primera carga— la barra va con la marca sola.
   */
  if (!session) {
    return (
      <header className={styles.topBar} role="banner">
        <Marca className={styles.brand} />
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
  // Con el tipo de la organización: dos `gestor_regional` (Secretaría Técnica y
  // organización territorial) no se distinguen por el rol (#469).
  const etiquetaRol = ctx ? getRoleWithKindLabel(ctx.role, ctx.organizationKind) : '';

  const abrirContexto = () => {
    if (onContextClick) {
      onContextClick();
      return;
    }
    window.location.assign('/contexto');
  };

  return (
    <header className={styles.topBar} role="banner">
      <Marca className={styles.brand} />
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
        {/*
          * Las iniciales de la organización, no un icono genérico.
          *
          * Con dos y tres contextos por persona, lo que se mira mil veces al día
          * es «¿en cuál estoy?». Una forma con dos letras se reconoce de un
          * vistazo; un icono igual para todos los contextos no distingue nada, y
          * es lo que había. `aria-hidden` porque el nombre completo ya va en el
          * `aria-label` del chip: leerlo dos veces sería ruido.
          */}
        <span className={styles.avatar} aria-hidden="true">
          {inicialesDe(etiquetaOrg)}
        </span>
        <span className={styles.chipTexto}>
          <span className={styles.org}>{etiquetaOrg}</span>
          {etiquetaRol ? (
            <span className={styles.role}>{etiquetaRol}</span>
          ) : (
            <span className={styles.helper}>Sin contexto activo</span>
          )}
        </span>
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
      <BuscadorGlobal />
      <div className={styles.spacer} />
      {/*
        * La persona pasa a ser una PUERTA, no una etiqueta.
        *
        * Era texto muerto: el nombre y un icono que no llevaban a ninguna parte,
        * mientras `/cuenta` —donde se ve con qué identidad entraste y cuándo
        * caduca la sesión— sólo se alcanzaba por el menú lateral. La dirección 40
        * lo dibuja como acceso a la cuenta y tiene razón.
        *
        * El botón de salir SE QUEDA. El 40 no lo pinta porque en su alcance la
        * salida vivía dentro de la cuenta, pero `vs01-aceptacion` lo exige desde
        * la barra y en una máquina compartida —que es el caso de la
        * demostración— cerrar sesión en un clic no es un lujo.
        */}
      <Link href="/cuenta" className={styles.persona} aria-label={`Cuenta de ${session.displayName}`}>
        <span className={styles.personaAvatar} aria-hidden="true">
          {inicialesDe(session.displayName)}
        </span>
        <span className={styles.personaNombre}>{session.displayName}</span>
      </Link>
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
      <Button
        variant="secondary"
        iconStart={LogOut}
        onClick={cerrarSesion}
        loading={saliendo}
      >
        {saliendo ? 'Cerrando…' : 'Cerrar sesión'}
      </Button>
    </header>
  );
}
