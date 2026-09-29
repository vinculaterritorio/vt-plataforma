/**
 * Cómo se comprueba que un campo está marcado como obligatorio (#223).
 *
 * Dos cosas a la vez, porque cada una sola miente: el atributo nativo sin la
 * marca deja a quien ve la pantalla sin saberlo, y la marca sin el atributo deja
 * sin saberlo al lector de pantalla. La marca se busca en la fila de la
 * etiqueta y FUERA del `<label>`, que es donde la pone `@vt/ui`.
 */
import { expect } from 'vitest';

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

function marcaDe(control: HTMLElement): Element | null {
  const label = (control as Control).labels?.[0] ?? null;
  return label?.parentElement?.querySelector(':scope > [data-vt-obligatorio]') ?? null;
}

export function esperaObligatorio(control: HTMLElement, cual = control.id) {
  expect((control as Control).required, `«${cual}» no lleva required`).toBe(true);
  expect(marcaDe(control), `«${cual}» no enseña la marca de obligatorio`).not.toBeNull();
}

export function esperaOpcional(control: HTMLElement, cual = control.id) {
  expect((control as Control).required, `«${cual}» lleva required y el API lo acepta vacío`).toBe(
    false,
  );
  expect(marcaDe(control), `«${cual}» enseña la marca y es opcional`).toBeNull();
}

/** La leyenda que explica el asterisco, dentro de `donde`. */
export function leyendaEn(donde: HTMLElement): HTMLElement | null {
  return (
    Array.from(donde.querySelectorAll('p')).find((p) =>
      /Los campos marcados con \* son obligatorios\./.test(p.textContent ?? ''),
    ) ?? null
  );
}
