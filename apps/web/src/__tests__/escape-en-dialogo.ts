/**
 * Escape sobre un `<dialog>` modal, como lo entrega un navegador.
 *
 * En Chromium (medido el 02-10-2026) una pulsación de Escape da DOS eventos:
 * el `keydown` en el elemento con foco y, si nadie lo anuló, `cancel` en el
 * diálogo. jsdom sólo fabrica el primero. `Dialog` de `@vt/ui` escucha
 * únicamente `cancel` —escuchar los dos llamaba a `onClose` dos veces—, así que
 * una prueba que sólo dispare `keydown` ya no cierra nada, y hace bien: ese
 * evento a secas no existe en un navegador.
 *
 * No es un polyfill del modal: sólo reproduce la pareja de eventos. Que el
 * navegador la emite de verdad lo mide `e2e/dialogo.spec.ts` («Escape cierra»).
 */
import { fireEvent } from '@testing-library/react';

export function escapeEnDialogo(dialogo: HTMLDialogElement): void {
  const conFoco =
    document.activeElement instanceof HTMLElement && dialogo.contains(document.activeElement)
      ? document.activeElement
      : dialogo;
  // `fireEvent` devuelve false si alguien llamó a preventDefault().
  const sinAnular = fireEvent.keyDown(conFoco, { key: 'Escape' });
  if (sinAnular) fireEvent(dialogo, new Event('cancel', { cancelable: true }));
}
