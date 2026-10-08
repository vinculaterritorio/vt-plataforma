/**
 * #311 · El estado de carga de la postura de seguridad se anuncia.
 *
 * La medición en navegador del 08-10-2026 (29 pantallas, a 1440 y a 390, con las
 * peticiones retenidas) encontró una sola pantalla que cargaba en silencio: ésta
 * pintaba «Consultando la postura de seguridad…» en un párrafo sin `role`, así
 * que un lector de pantalla no decía nada mientras la consulta seguía abierta.
 *
 * Los servicios se sustituyen enteros por promesas que no resuelven: la prueba
 * mide el estado de carga, y no depende de qué funciones exporte cada módulo.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import SeguridadPage from './page';

// `vi.mock` se eleva al principio del fichero: lo que usa tiene que elevarse con él.
const sinResponder = vi.hoisted(
  () => async (original: () => Promise<Record<string, unknown>>) =>
    Object.fromEntries(
      Object.entries(await original()).map(([nombre, valor]) => [
        nombre,
        typeof valor === 'function' ? vi.fn(() => new Promise(() => {})) : valor,
      ]),
    ),
);

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({ session: { platformAdmin: true }, loading: false }),
}));
vi.mock('@/services/security', sinResponder);
vi.mock('@/services/platform', sinResponder);

describe('#311 · la postura de seguridad anuncia que está cargando', () => {
  it('mientras la consulta no responde hay un role="status" que lo dice', () => {
    render(<SeguridadPage />);

    const anuncios = screen.getAllByRole('status').map((el) => el.textContent ?? '');
    expect(anuncios.some((t) => /Consultando la postura de seguridad/.test(t))).toBe(true);
  });

  it('el texto de carga no queda además en un párrafo mudo', () => {
    render(<SeguridadPage />);

    for (const el of screen.getAllByText(/Consultando la postura de seguridad/)) {
      expect(el.closest('[role="status"]')).not.toBeNull();
    }
  });
});
