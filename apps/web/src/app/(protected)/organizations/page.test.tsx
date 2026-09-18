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
import { listarDirectorio } from '@/services/organizations';

vi.mock('@/services/organizations', () => ({
  listarDirectorio: vi.fn(),
}));

const directorio = vi.mocked(listarDirectorio);

const muchas = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `org-${i}`, legalName: `Organización ${i}` }));

beforeEach(() => {
  // total == filas.length: por defecto están TODAS, así que no debe salir
  // ningún aviso de corte. Un aviso que sale siempre no lo lee nadie.
  directorio.mockReset().mockResolvedValue({
    total: 1,
    filas: [{ id: 'org-42', legalName: 'Agrícola Las Vegas Ltda.' }],
  });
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
    // La firma cambió el 10-09-2026: ahora se pide también el total, para poder
    // decir cuántas hay. Lo que esta prueba defiende no cambia — que el texto
    // viaje al API y no se filtre aquí dentro.
    await waitFor(() =>
      expect(directorio).toHaveBeenCalledWith(expect.objectContaining({ q: 'biobío' })),
    );
  });

  /*
   * La redacción cambió el 08-09-2026 al pasar este aviso al componente
   * compartido `ListaCortada`: antes decía «el listado corta en 50» y ahora dice
   * «se muestran las primeras 50», igual que las otras nueve pantallas. Lo que
   * NO cambió es lo que estas dos pruebas defienden —que avisa al llegar al tope
   * y que calla cuando no—, ni la pista de buscar por nombre, que aquí no es
   * adorno: es lo único que puede hacer quien no encuentra su organización.
   */
  it('dice CUÁNTAS hay, no sólo que la lista llegó al tope', async () => {
    // Desde el 10-09-2026 el API manda X-Total-Count, así que el aviso puede
    // decir el número en vez de insinuar que «puede que falten».
    directorio.mockResolvedValue({ total: 83, filas: muchas(50) });
    render(<OrganizationsDirectoryPage />);
    await waitFor(() => expect(screen.getByText(/se muestran 50 de 83/i)).toBeDefined());
    expect(
      screen.getByText(/búscala por nombre/i),
      'se perdió la única salida que ofrece esta pantalla',
    ).toBeDefined();
  });

  it('y no avisa cuando están todas: un aviso permanente se ignora', async () => {
    directorio.mockResolvedValue({ total: 49, filas: muchas(49) });
    render(<OrganizationsDirectoryPage />);
    await screen.findByRole('link', { name: 'Organización 0' });
    expect(screen.queryByText(/se muestran/i)).toBeNull();
  });

  it('si el total no consta, sigue avisando al llegar al tope', async () => {
    // `total: null` es «no sé cuántas hay» —la cabecera no llegó— y NO es cero.
    // Callar ahí sería afirmar que están todas justo cuando no se sabe.
    directorio.mockResolvedValue({ total: null, filas: muchas(50) });
    render(<OrganizationsDirectoryPage />);
    await waitFor(() => expect(screen.getByText(/se muestran las primeras 50/i)).toBeDefined());
  });

  it('si el API falla lo dice en vez de enseñar una lista vacía', async () => {
    directorio.mockRejectedValue(new Error('No se pudo cargar'));
    render(<OrganizationsDirectoryPage />);
    expect(await screen.findByRole('alert')).toBeDefined();
  });
});

/*
 * ──────────────────── BUSCAR CON UNA LETRA NO ES BUSCAR (18-09-2026)
 *
 * Desde que el directorio busca por índice GIN (17-09), un texto de menos de dos
 * letras no acota a «todo» —ese era el viejo agujero del `%`— sino a NADA: el
 * API responde `WHERE false`. Correcto por dentro, y una MENTIRA en pantalla: se
 * leía «No hay ninguna organización cuyo nombre legal contenga «u»» cuando hay
 * cuatro que la contienen y el API ni siquiera había buscado.
 *
 * Dos arreglos, y los dos se prueban aquí: no se pregunta por debajo del mínimo,
 * y el vacío deja de prometer una semántica —«contenga»— que el buscador ya no
 * tiene: encuentra por palabra y por prefijo, no por trozo dentro de la palabra.
 */
describe('Directorio · el buscador no miente', () => {
  it('con una sola letra no pregunta al API y dice qué falta', async () => {
    render(<OrganizationsDirectoryPage />);
    await screen.findByRole('link', { name: /Agrícola Las Vegas/ });
    const llamadasAntes = directorio.mock.calls.length;

    fireEvent.change(screen.getByLabelText(/Buscar por nombre/i), { target: { value: 'u' } });
    fireEvent.submit(screen.getByRole('button', { name: /^Buscar$/ }).closest('form')!);

    await screen.findByText(/al menos dos letras/i);
    // Y sobre todo: NO se preguntó. Preguntar y enseñar el cero es la mentira.
    expect(directorio.mock.calls.length).toBe(llamadasAntes);
  });

  it('el vacío con búsqueda no promete que busca por trozos de palabra', async () => {
    directorio.mockResolvedValue({ total: 0, filas: [] });
    render(<OrganizationsDirectoryPage />);
    fireEvent.change(screen.getByLabelText(/Buscar por nombre/i), { target: { value: 'zzzz' } });
    fireEvent.submit(screen.getByRole('button', { name: /^Buscar$/ }).closest('form')!);

    const vacio = await screen.findByText(/entre las palabras de su nombre/i);
    // Ni «contenga» ni «contiene»: el buscador no busca trozos dentro de una
    // palabra, y prometerlo manda a la gente a probar lo que nunca va a salir.
    expect(vacio.textContent ?? '').not.toMatch(/conten/i);
  });
});
