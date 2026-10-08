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
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import SeguridadPage from './page';
import { getPosturaDeSeguridad } from '@/services/security';

expect.extend(toHaveNoViolations);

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
  beforeEach(() => {
    vi.mocked(getPosturaDeSeguridad).mockImplementation(() => new Promise(() => {}));
  });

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

  // Hallazgo H-311-03 de la revisión independiente (Agy, 08-10): la prueba medía el rol y nada más.
  it('el estado de carga no tiene violaciones de axe', async () => {
    const { container } = render(<SeguridadPage />);

    expect(await axe(container)).toHaveNoViolations();
  });

  it('si la consulta falla, lo dice un role="alert" con qué pasó y qué hacer, y axe sigue limpio', async () => {
    vi.mocked(getPosturaDeSeguridad).mockRejectedValueOnce(new Error('sin respuesta'));
    const { container } = render(<SeguridadPage />);

    const avisos = await screen.findAllByRole('alert');
    expect(avisos.some((el) => /No se pudo leer la postura de seguridad/.test(el.textContent ?? ''))).toBe(true);
    expect(avisos.some((el) => /Vuelve a cargar la página/.test(el.textContent ?? ''))).toBe(true);
    expect(await axe(container)).toHaveNoViolations();
  });
});
