/**
 * Llevar el foco al aviso después de una acción — #255.
 *
 * Lo que midió QA en las dos pantallas de membresías: tras revocar o reactivar
 * desde el fondo de la tabla, el aviso quedaba 567 px por encima de la vista y
 * el foco caía a `BODY`, porque el botón pulsado desaparecía al recargar la
 * lista (una fila revocada ya no tiene «Revocar»). Quien usa teclado o lector
 * de pantalla no se enteraba del resultado ni sabía dónde estaba.
 *
 * La regla: después de una acción que deja un aviso, el foco va AL AVISO. Eso
 * resuelve las dos cosas a la vez —`focus()` desplaza la vista hasta él, y el
 * siguiente Tab sigue desde un sitio estable y visible— sin inventar un lugar
 * nuevo.
 *
 * El contenedor lleva `tabIndex={-1}`: se le puede dar foco por programa y NO
 * entra en el orden de tabulación. No es una fila con `tabindex` para hacerla
 * clicable (lo que CLAUDE.md prohíbe); es el patrón de gestión de foco de las
 * guías ARIA.
 *
 * Por qué un contador y no un booleano: dos acciones seguidas con el mismo
 * texto de aviso no cambiarían ningún estado y el foco no volvería. Cada
 * petición es un número nuevo.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

export function useAvisoConFoco<T extends HTMLElement = HTMLDivElement>() {
  const avisoRef = useRef<T | null>(null);
  const [peticion, setPeticion] = useState(0);

  const enfocarAviso = useCallback(() => setPeticion((n) => n + 1), []);

  useEffect(() => {
    if (peticion === 0) return;
    avisoRef.current?.focus();
  }, [peticion]);

  return { avisoRef, enfocarAviso };
}

/**
 * Devolver el foco a quien abrió un modal, si todavía existe; si no, a un
 * elemento estable. El `<dialog>` nativo lo intenta solo, pero el botón que lo
 * abrió puede haber desaparecido (la fila cambió de estado) y entonces el foco
 * acaba en `BODY`. `isConnected` es la pregunta exacta: ¿sigue en el documento?
 */
export function devolverFoco(
  disparador: HTMLElement | null | undefined,
  respaldo: HTMLElement | null | undefined,
): void {
  if (disparador && disparador.isConnected) {
    disparador.focus();
    return;
  }
  respaldo?.focus();
}
