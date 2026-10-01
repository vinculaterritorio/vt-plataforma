/**
 * Cargando — el estado «todavía no sé» (#311).
 *
 * Hasta el 01-10-2026 había 28 «Cargando…» sueltos, cada uno un `<div>` con su
 * clase, y NINGUNO llevaba `role="status"`: quien usa lector de pantalla
 * entraba a una pantalla muda y no sabía si estaba vacía, rota o esperando.
 *
 * Úsalo cuando una consulta está en vuelo y todavía no hay nada que pintar.
 * No lo uses para:
 *  · una acción que la persona acaba de pulsar → `loading` del `Button`;
 *  · «no hay nada» → `EmptyState`. Cargar no es estar vacío;
 *  · «no se pudo leer» → `FalloDeCarga`. Tampoco es lo mismo.
 *
 * Texto visible SIEMPRE: un indicador sin palabras no dice qué se espera. No
 * se anima —el reemplazo de carga por contenido no se anima nunca— y no hay
 * un skeleton por pantalla: una sola forma de decir «espera».
 *
 * `linea` es para la carga de un bloque secundario dentro de una fila (quién
 * participa en una postulación): mismo papel, sin el aire de una pantalla.
 */

import type { ReactNode } from 'react';
import styles from './Cargando.module.css';

interface CargandoProps {
  /** Qué se está cargando: «Cargando necesidades…». */
  children?: ReactNode;
  variante?: 'bloque' | 'linea';
}

export function Cargando({ children = 'Cargando…', variante = 'bloque' }: CargandoProps) {
  return (
    <p role="status" className={variante === 'linea' ? styles.linea : styles.bloque}>
      {children}
    </p>
  );
}
