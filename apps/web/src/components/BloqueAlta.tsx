/**
 * Bloque de alta dentro de una pantalla de listado.
 *
 * Úsalo cuando: la misma pantalla que lista algo permite crear uno nuevo sin
 * cambiar de ruta —una brecha, una oferta, un activo, un convenio—. No lo uses
 * para: un alta con reglas propias o varios pasos; ésa es una pantalla
 * (`/needs/new`, `/projects/new`) y no un bloque al pie de la lista.
 *
 * ────────────────────────────────────────── QUÉ ARREGLA, DICHO SIN ADORNOS
 *
 * El alta de seis pantallas era `<div class="buscador">` —la misma clase de la
 * barra de búsqueda— con cinco campos, un desplegable y un botón en UNA fila
 * flex. En pantalla, al ancho real de trabajo: los campos quedaban en cuarenta
 * píxeles, el botón se estiraba a la altura del campo más alto y, cuando había
 * un `Textarea`, arrastraba a las etiquetas de sus vecinos fuera de línea.
 * Además no había título: un formulario sin encabezado, pegado al final de una
 * lista, se lee como la última fila de la lista.
 *
 * Aquí el alta es una `<section>` con encabezado propio, una rejilla de una o
 * dos columnas, el texto largo a ancho completo y las acciones AL PIE. El botón
 * deja de competir por sitio con los campos, que es lo que lo estiraba.
 *
 * ──────────────────────────────────────────────── EL TEXTO LARGO, A ANCHO
 *
 * Un `Textarea` en una celda de 200 px es un campo en el que no se puede
 * redactar. Se envuelve en `BLOQUE_ANCHO` para que ocupe las dos columnas.
 *
 * Y una advertencia que costó encontrar: pasarle `className` a un `Textarea` de
 * `@vt/ui` NO sirve para esto. El componente lo reenvía al `<textarea>`, no al
 * `div` contenedor, así que `grid-column: 1 / -1` aterriza en un elemento que
 * no es hijo de la rejilla y no hace nada. `AgreementsList` lo hacía así desde
 * el 14-09-2026 y por eso el resumen del convenio seguía saliendo estrecho
 * aunque el CSS dijera lo contrario. La hoja lleva además una regla de red
 * (`:has(textarea)`) para que un `Textarea` suelto no vuelva a encogerse en
 * silencio.
 */

'use client';

import React, { useId } from 'react';
import { RequiredLegend } from '@vt/ui';
import styles from './BloqueAlta.module.css';

/** El campo que ocupa las dos columnas. Para textos largos. */
export const BLOQUE_ANCHO = styles.ancho;

export interface BloqueAltaProps {
  /** El encabezado del bloque: «Nueva brecha formativa», no «Nueva brecha». */
  titulo: string;
  /** Una frase de qué pasa al guardar. Es donde se dice guardar ≠ publicar. */
  descripcion?: React.ReactNode;
  /** Los campos: `Input`, `Select`, `Textarea` de `@vt/ui`. */
  children: React.ReactNode;
  /** Los botones. Van al pie, no entre los campos. */
  acciones: React.ReactNode;
  /**
   * Qué falta para poder guardar, cuando el botón está apagado. Un control
   * deshabilitado y mudo hace que la gente rellene a ciegas o se vaya; átalo
   * con `aria-describedby` desde el botón para que también se oiga.
   */
  nota?: React.ReactNode;
  /**
   * Si se pasa, el bloque es un `<form>` y la tecla Intro guarda. Sin esto, un
   * alta de un solo campo obliga a tabular hasta el botón.
   */
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
  /**
   * Si algún campo lleva `required`, la leyenda que explica el asterisco va
   * arriba, una vez (#223). Sin ella el asterisco es una convención que hay que
   * adivinar. Un alta de un solo campo no la necesita: el botón apagado ya dice
   * qué falta en `nota`.
   */
  obligatorios?: boolean;
}

export function BloqueAlta({
  titulo,
  descripcion,
  children,
  acciones,
  nota,
  onSubmit,
  obligatorios = false,
}: BloqueAltaProps) {
  const id = useId();

  const cuerpo = (
    <>
      {obligatorios && (
        <div className={styles.leyenda}>
          <RequiredLegend />
        </div>
      )}
      <div className={styles.campos}>{children}</div>
      {nota && <div className={styles.nota}>{nota}</div>}
      <div className={styles.acciones}>{acciones}</div>
    </>
  );

  return (
    <section className={styles.bloque} aria-labelledby={id}>
      <h2 id={id} className={styles.titulo}>
        {titulo}
      </h2>
      {descripcion && <p className={styles.descripcion}>{descripcion}</p>}
      {onSubmit ? (
        <form onSubmit={onSubmit}>{cuerpo}</form>
      ) : (
        <div>{cuerpo}</div>
      )}
    </section>
  );
}
