/**
 * El directorio de organizaciones — la puerta por la que se llega a la ficha de
 * una empresa, que es lo que VT-M13-RF-005 necesita para su tercer sujeto.
 *
 * Dos cosas que se miden y que no son «renderiza sin explotar»:
 *
 *  1. Cada fila enlaza a SU ficha. Sin el enlace la pantalla es una lista de
 *     nombres y el requisito sigue sin ruta: era exactamente el estado
 *     anterior, con el endpoint llamado sólo desde un selector.
 *  2. El corte de 50 del API se dice cuando ocurre y NO cuando no ocurre. Una
 *     lista truncada en silencio hace creer que el ecosistema tiene 50
 *     organizaciones; un aviso que sale siempre enseña a ignorarlo.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import OrganizationsDirectoryPage from './page';
import { listOrganizationDirectory } from '@/services/organizations';

vi.mock('@/services/organizations', () => ({
  listOrganizationDirectory: vi.fn(),
}));

const directorio = vi.mocked(listOrganizationDirectory);

const muchas = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `org-${i}`, legalName: `Organización ${i}` }));

beforeEach(() => {
  directorio.mockReset().mockResolvedValue([
    { id: 'org-42', legalName: 'Agrícola Las Vegas Ltda.' },
  ]);
});

describe('Directorio de organizaciones', () => {
  it('cada organización enlaza a su ficha', async () => {
    render(<OrganizationsDirectoryPage />);
    const enlace = await screen.findByRole('link', { name: /Agrícola Las Vegas/ });
    expect(enlace.getAttribute('href')).toBe('/organizations/org-42');
  });

  it('busca por nombre en el API y no filtrando en la pantalla', async () => {
    // El API corta en 50: filtrar en el navegador buscaría dentro de un
    // recorte y diría «no existe» de una organización que sí existe.
    render(<OrganizationsDirectoryPage />);
    await screen.findByRole('link', { name: /Agrícola/ });
    fireEvent.change(screen.getByLabelText(/buscar por nombre/i), {
      target: { value: 'biobío' },
    });
    fireEvent.click(screen.getByRole('button', { name: /buscar/i }));
    await waitFor(() => expect(directorio).toHaveBeenCalledWith('biobío'));
  });

  /*
   * La redacción cambió el 08-09-2026 al pasar este aviso al componente
   * compartido `ListaCortada`: antes decía «el listado corta en 50» y ahora dice
   * «se muestran las primeras 50», igual que las otras nueve pantallas. Lo que
   * NO cambió es lo que estas dos pruebas defienden —que avisa al llegar al tope
   * y que calla cuando no—, ni la pista de buscar por nombre, que aquí no es
   * adorno: es lo único que puede hacer quien no encuentra su organización.
   */
  it('avisa del corte sólo cuando llega al tope', async () => {
    directorio.mockResolvedValue(muchas(50));
    render(<OrganizationsDirectoryPage />);
    await waitFor(() => expect(screen.getByText(/se muestran las primeras 50/i)).toBeDefined());
    expect(
      screen.getByText(/búscala por nombre/i),
      'se perdió la única salida que ofrece esta pantalla',
    ).toBeDefined();
  });

  it('y no avisa cuando no llega: un aviso permanente se ignora', async () => {
    directorio.mockResolvedValue(muchas(49));
    render(<OrganizationsDirectoryPage />);
    await screen.findByRole('link', { name: 'Organización 0' });
    expect(screen.queryByText(/se muestran las primeras/i)).toBeNull();
  });

  it('si el API falla lo dice en vez de enseñar una lista vacía', async () => {
    directorio.mockRejectedValue(new Error('No se pudo cargar'));
    render(<OrganizationsDirectoryPage />);
    expect(await screen.findByRole('alert')).toBeDefined();
  });
});
