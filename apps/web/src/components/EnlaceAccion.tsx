/**
 * Un enlace que se ve como un botón — y sigue siendo un enlace.
 *
 * ──────────────────────────────────────────────────── POR QUÉ NO ES `Button`
 *
 * `Button` de `@vt/ui` es un `<button>` por contrato: no acepta `href` y no
 * debe, porque `packages/ui` no conoce el router de Next y no tiene por qué.
 * Pero la acción principal de media docena de pantallas —«Registrar una
 * capacidad», «Registrar necesidad»— LLEVA A OTRA PANTALLA, y eso es un enlace
 * de verdad: se abre en otra pestaña, se copia, se marca como favorito. Un
 * `<button>` con `router.push` pierde las tres cosas, y además miente sobre lo
 * que va a pasar a quien usa lector de pantalla.
 *
 * ──────────────────────────────────────────────── POR QUÉ ES UN COMPONENTE
 *
 * Porque ya estaba escrito dos veces. `SideNav.module.css` tenía su
 * `.accionPrimaria` con el relleno, el borde, el radio, la tipografía y los tres
 * estados copiados del botón; al llegar a las cuatro pantallas de la dirección
 * 40 habría habido seis copias. Dos es el momento de parar, no seis.
 *
 * Lo que NO se duplica es el aspecto de las variantes: sale de los mismos tokens
 * semánticos que consume `Button`. Si la marca cambia, cambian los dos a la vez.
 *
 * ÚSALO CUANDO la acción principal de una pantalla sea ir a otra.
 * NO LO USES PARA acciones que ocurren en la misma pantalla —guardar, convertir,
 * filtrar—: eso es un `Button`, y disfrazar un botón de enlace es el mismo
 * engaño al revés.
 */
'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import styles from './EnlaceAccion.module.css';

export interface EnlaceAccionProps {
  href: string;
  /** `primario` rellena; `secundario` es el de borde. Igual que en `Button`. */
  variante?: 'primario' | 'secundario';
  /** Ocupa todo el ancho disponible. Lo necesita la columna del menú lateral. */
  bloque?: boolean;
  children: ReactNode;
}

export function EnlaceAccion({
  href,
  variante = 'secundario',
  bloque = false,
  children,
}: EnlaceAccionProps) {
  const clases = [
    styles.enlace,
    styles[variante],
    bloque ? styles.bloque : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Link href={href} className={clases}>
      {children}
    </Link>
  );
}
