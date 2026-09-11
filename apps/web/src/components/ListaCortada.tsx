/**
 * El aviso de que una lista está cortada.
 *
 * ─────────────────────────────────────────────── POR QUÉ EXISTE ESTE COMPONENTE
 *
 * Una lista truncada en silencio no es una lista incompleta: es una lista que
 * MIENTE. Quien la mira cree estar viendo todo lo que hay, y actúa con eso.
 *
 * Al proyecto ya le costó una vez: el 07-09-2026 se le puso tope al listado del
 * API y, cuando una organización pasó de cien necesidades, la más antigua
 * **desapareció de la pantalla** sin que nada lo dijera. Lo cazó una prueba de
 * navegador que llevaba meses en verde.
 *
 * Y medido el 08-09-2026: NUEVE servicios del front listan sin pedir límite, así
 * que reciben el valor por omisión del API —CIEN filas, `acotarLimite` en
 * `apps/api/src/listado/tope.ts:26`— y ninguna pantalla lo dice. El mismo
 * defecto, en el mismo umbral, esperando a la primera organización que crezca.
 *
 * Se escribe una vez porque escribirlo nueve veces produce nueve variantes: ya
 * había dos redacciones distintas conviviendo, la de organizaciones y la de
 * necesidades.
 *
 * ──────────────────────────────────────────────── LOS DOS CASOS, Y SU HONESTIDAD
 *
 * `total` conocido — el API mandó `X-Total-Count`, hoy sólo `/needs`. Se puede
 * decir el número de verdad: «se muestran 200 de 213».
 *
 * `total` desconocido (`null`) — no se afirma ninguna cifra. Si la lista llegó
 * JUSTO al tope, lo más probable es que haya más, pero no se sabe: se dice «se
 * muestran las primeras 100», que es cierto pase lo que pase. Inventar un total
 * sería peor que callarse.
 *
 * Y no aparece nada cuando no falta nada: un aviso permanente se deja de leer, y
 * entonces no avisa el día que sí sobra algo.
 */
import type { ReactNode } from 'react';
import styles from './ListaCortada.module.css';

interface ListaCortadaProps {
  /** Cuántas filas se están enseñando. */
  mostradas: number;
  /**
   * Cuántas hay en total, si el API lo dijo. `null` es «no lo sé», y NO es cero:
   * con null no se afirma ninguna cifra.
   */
  total: number | null;
  /** El tope que se pidió. Sirve para saber si la lista llegó al borde. */
  tope: number;
  /**
   * Qué puede hacer la persona al respecto, si en esa pantalla hay algo que
   * hacer. Opcional a propósito: la mayoría no ofrece salida —no hay
   * paginación— y prometer una que no existe es peor que callar. El
   * directorio de organizaciones SÍ tiene buscador, y decirlo ahí es la mitad
   * útil del aviso.
   */
  sugerencia?: ReactNode;
}

export function ListaCortada({ mostradas, total, tope, sugerencia }: ListaCortadaProps) {
  if (total !== null) {
    if (total <= mostradas) return null;
    return (
      <p className={styles.aviso} role="status">
        Se muestran {mostradas} de {total}.{' '}
        {sugerencia ?? 'Todavía no hay forma de ver las siguientes desde aquí.'}
      </p>
    );
  }

  // Sin total: sólo se avisa si la lista llegó al tope, que es cuando puede
  // faltar algo. Por debajo del tope están todas y decirlo sería ruido.
  if (mostradas < tope) return null;
  return (
    <p className={styles.aviso} role="status">
      Se muestran las primeras {mostradas}.{' '}
      {sugerencia ?? 'Puede haber más, y todavía no hay forma de verlas desde aquí.'}
    </p>
  );
}
