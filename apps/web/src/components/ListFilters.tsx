/**
 * Barra de filtros de un listado.
 *
 * Úsala cuando: una lista se acota con dos o tres controles —buscar, estado,
 * «sólo las mías»— y un botón que aplica. No la uses para: dar de alta algo
 * (eso es `BloqueAlta`), ni para un formulario de varios campos que se envía
 * una vez.
 *
 * ─────────────────────────────────────────── POR QUÉ EXISTE ESTE COMPONENTE
 *
 * Hasta el 15-09-2026 había tres barras de filtro distintas conviviendo:
 * `.filters` y `.filtros` en `NeedsList.module.css` y `.buscador` en
 * `ChallengeMatching.module.css`, esta última prestada por cinco componentes
 * que no tienen nada que ver con el matching. Las tres alineaban distinto:
 *
 * - `.filtros` usaba `align-items: center`. Un `Input` lleva su etiqueta
 *   ENCIMA, así que es más alto que un botón; centrarlos deja el botón flotando
 *   a media altura del campo. Eso es exactamente lo que el dueño describió
 *   mirando producción: «Buscar queda más abajo que los Select».
 * - `.buscador` daba `flex: 1 1 320px; max-width: 420px` al PRIMER hijo y nada
 *   al resto, así que el primer campo salía enorme y los demás encogidos, y no
 *   envolvía hasta los 640 px.
 *
 * Aquí la regla es una sola y se escribe una vez: los controles se alinean por
 * su BORDE INFERIOR (`flex-end`), que es la línea que comparten el fondo de un
 * campo y el fondo de un botón, con etiqueta encima o sin ella.
 *
 * Un checkbox no tiene etiqueta encima, así que su borde inferior no cae donde
 * el de los demás: se envuelve en `CAMPO_EN_BANDA`, que le da la altura del
 * control y lo sienta en la misma banda.
 */

'use client';

import React, { useId } from 'react';
import styles from './ListFilters.module.css';

/**
 * Para el checkbox o el conmutador que va en la fila de filtros: ocupa la banda
 * del control en vez de alinear su borde inferior con el de los campos.
 *
 * Se envuelve en un `<div>` y no se pasa por `className` porque en `@vt/ui` el
 * `className` de `Input`/`Select`/`Checkbox` aterriza en el CONTROL, no en el
 * contenedor que es hijo de la rejilla. Confiar en `className` para colocar es
 * el defecto que este archivo viene a retirar, no a repetir.
 */
export const CAMPO_EN_BANDA = styles.enBanda;

/** El campo que ocupa el ancho entero de la barra (rara vez: un buscador solo). */
export const CAMPO_ANCHO = styles.ancho;

export interface ListFiltersProps {
  /** Los campos: `Input`, `Select`, `Checkbox` de `@vt/ui`. */
  children: React.ReactNode;
  /**
   * Los botones que aplican o limpian. Van a la derecha de los campos y bajan
   * enteros cuando no caben, para que no quede uno arriba y otro abajo.
   */
  acciones?: React.ReactNode;
  /**
   * Si se pasa, la barra es un `<form>` y el botón de tipo `submit` responde a
   * la tecla Intro dentro de cualquiera de sus campos. Sin esto, buscar desde
   * el teclado obliga a tabular hasta el botón.
   */
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
  /** Cómo se anuncia la barra. Por defecto, «Filtros». */
  etiqueta?: string;
}

export function ListFilters({
  children,
  acciones,
  onSubmit,
  etiqueta = 'Filtros',
}: ListFiltersProps) {
  const id = useId();

  const contenido = (
    <>
      <div className={styles.campos}>{children}</div>
      {acciones && <div className={styles.acciones}>{acciones}</div>}
    </>
  );

  if (onSubmit) {
    return (
      <form className={styles.barra} onSubmit={onSubmit} aria-labelledby={id}>
        {/* El nombre de la región va en un rótulo oculto y no en `aria-label`:
            así lo traduce el navegador y lo lee el mismo motor que el resto del
            texto de la página. */}
        <span id={id} className={styles.rotulo}>
          {etiqueta}
        </span>
        {contenido}
      </form>
    );
  }

  return (
    <div className={styles.barra} role="group" aria-labelledby={id}>
      <span id={id} className={styles.rotulo}>
        {etiqueta}
      </span>
      {contenido}
    </div>
  );
}
