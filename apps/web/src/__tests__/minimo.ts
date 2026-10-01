/**
 * El patrón de #274/#277 para un campo con mínimo de contrato, comprobado igual
 * en todas las pantallas de #280:
 *
 *   1. por debajo del mínimo (medido RECORTADO) el botón está apagado;
 *   2. una nota dice «al menos N caracteres» y su id está en el
 *      `aria-describedby` del campo Y del botón;
 *   3. si el envío llega igual (submit del formulario), aparece una alerta que
 *      dice el mínimo y el servicio NO se llama;
 *   4. en el mínimo el botón se enciende y la nota desaparece.
 *
 * No se importa desde el código de producción: los números llegan de
 * `@vt/contracts` en cada prueba, así que un número escrito a mano en la
 * pantalla hace fallar el punto 2 o el 4.
 */
import { expect } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';

const ids = (el: Element) => (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);

export interface CasoDelMinimo {
  campo: () => HTMLElement;
  boton: () => HTMLElement;
  minimo: number;
  /** El servicio que no debe llamarse con el envío forzado. */
  servicio: { mock: { calls: unknown[] } };
  /**
   * La nota se queda aunque el mínimo se cumpla (FundingPrescreenForm: explica
   * por qué se pide fundamento, no sólo que falta). Entonces sólo el BOTÓN deja
   * de apuntarla.
   */
  notaPermanente?: boolean;
}

export async function comprobarMinimo({
  campo,
  boton,
  minimo,
  servicio,
  notaPermanente = false,
}: CasoDelMinimo) {
  const corto = 'x'.repeat(minimo - 1);
  const justo = 'x'.repeat(minimo);

  fireEvent.change(campo(), { target: { value: corto } });
  const b = boton() as HTMLButtonElement;
  expect(b.disabled).toBe(true);

  // La nota: la del botón es la misma que la del campo, y dice el número.
  const deBoton = ids(b);
  const notas = deBoton
    .map((id) => document.getElementById(id))
    .filter((n): n is HTMLElement => !!n && n.textContent!.toLowerCase().includes(`al menos ${minimo} caracteres`));
  expect(notas).toHaveLength(1);
  const nota = notas[0]!;
  expect(ids(campo())).toContain(nota.id);

  // Los espacios no cuentan: el API recorta antes de medir.
  fireEvent.change(campo(), { target: { value: `   ${corto}   ` } });
  expect((boton() as HTMLButtonElement).disabled).toBe(true);

  // Envío forzado: alerta con el mínimo, sin viaje al API.
  const antes = servicio.mock.calls.length;
  fireEvent.submit(campo().closest('form')!);
  const alerta = await screen.findByRole('alert');
  expect(alerta.textContent).toContain(`al menos ${minimo} caracteres`);
  expect(servicio.mock.calls.length).toBe(antes);

  // En el mínimo: encendido y sin nota.
  fireEvent.change(campo(), { target: { value: justo } });
  expect((boton() as HTMLButtonElement).disabled).toBe(false);
  expect(ids(boton())).not.toContain(nota.id);
  if (!notaPermanente) {
    expect(document.getElementById(nota.id)).toBeNull();
    expect(ids(campo())).not.toContain(nota.id);
  }
}
