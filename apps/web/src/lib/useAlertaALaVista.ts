/**
 * La alerta de una acción se trae a la vista y recibe el foco (#289).
 *
 * Varias pantallas pintan el error ARRIBA del todo y el formulario que lo
 * provoca vive en una fila de una lista larga, muy por debajo: quien enviaba
 * no veía nada, y el lector de pantalla lo anunciaba (`role="alert"`) pero la
 * vista seguía donde estaba. QA lo midió el 29-09 con `toBeInViewport()`.
 *
 * Es el mismo arreglo que ya tenía /funding, sacado a un gancho para no
 * copiarlo cuatro veces:
 *
 *   const errorRef = useAlertaALaVista(error);
 *   {error && <div ref={errorRef} tabIndex={-1} role="alert">{error}</div>}
 *
 * - `tabIndex={-1}`: enfocable por programa, fuera del orden de tabulación.
 * - `scrollIntoView({ block: 'nearest' })` sin `behavior`: no se anima el
 *   desplazamiento (CLAUDE.md §Movimiento) y, si ya está a la vista, no se mueve.
 * - El `?.` de `scrollIntoView` es por jsdom, que no lo implementa.
 */
import { useEffect, useRef } from 'react';

export function useAlertaALaVista<T extends HTMLElement = HTMLDivElement>(
  mensaje: string | null | undefined,
) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!mensaje) return;
    ref.current?.scrollIntoView?.({ block: 'nearest' });
    ref.current?.focus();
  }, [mensaje]);
  return ref;
}
