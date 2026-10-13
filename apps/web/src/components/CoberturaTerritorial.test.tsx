/**
 * «Dónde opera» en la pantalla — ADR-075, paso 3.
 *
 * Lo que se mide aquí es lo que no se ve mirando el API:
 *
 *  1. Que la cobertura guardada se lea con NOMBRES —«Chillán, Ñuble»— y no con
 *     códigos. `16101` no le dice nada a quien mantiene la ficha.
 *  2. Que lo que el servidor DESCARTA se diga. Declarar Ñuble entera y además
 *     Chillán no dice más que Ñuble, y el servidor quita la comuna: si eso
 *     pasara en silencio, quien lo escribió creería haber guardado algo que no
 *     está. Es el lado que un test de API no puede cubrir.
 *  3. Que sin cobertura la pantalla diga la CONSECUENCIA —no apareces cuando
 *     alguien busca en su comuna— y no un «no hay datos» que no informa.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { CoberturaTerritorial } from './CoberturaTerritorial';
import { fijarCobertura, getCobertura } from '@/services/organizations';
import { getComunas, getRegiones } from '@/services/territorio';

vi.mock('@/services/organizations', () => ({
  getCobertura: vi.fn(),
  fijarCobertura: vi.fn(),
}));
vi.mock('@/services/territorio', () => ({
  getRegiones: vi.fn(),
  getComunas: vi.fn(),
}));

const REGIONES = [
  { codigo: '16', nombre: 'Ñuble', nombreCorto: 'Ñuble', orden: 16 },
  { codigo: '08', nombre: 'Biobío', nombreCorto: 'Biobío', orden: 8 },
];
const COMUNAS = [
  { cut: '16101', nombre: 'Chillán', region: '16' },
  { cut: '08101', nombre: 'Concepción', region: '08' },
];

describe('CoberturaTerritorial', () => {
  beforeEach(() => {
    vi.mocked(getRegiones).mockResolvedValue(REGIONES);
    vi.mocked(getComunas).mockResolvedValue(COMUNAS);
    vi.mocked(getCobertura).mockResolvedValue({ cobertura: [] });
  });

  it('enseña la cobertura guardada con nombres, no con códigos', async () => {
    vi.mocked(getCobertura).mockResolvedValue({
      cobertura: [
        { regionCodigo: '16', comunaCut: '16101' },
        { regionCodigo: '08', comunaCut: null },
      ],
    });

    render(<CoberturaTerritorial />);

    expect(await screen.findByText('Chillán, Ñuble')).toBeDefined();
    expect(screen.getByText('Biobío (toda la región)')).toBeDefined();
  });

  it('sin cobertura dice la consecuencia, no «no hay datos»', async () => {
    render(<CoberturaTerritorial />);

    expect(
      await screen.findByText(/no apareces cuando alguien busca en su comuna/i),
    ).toBeDefined();
  });

  /*
   * EL CASO QUE JUSTIFICA LA PANTALLA.
   *
   * Sin esta prueba, un `guardar` que ignorara `subsumidas` pasaría todo lo
   * demás: la cobertura se guarda, la lista se refresca y nadie se entera de que
   * el servidor quitó una entrada.
   */
  it('dice lo que el servidor descartó, y por qué', async () => {
    vi.mocked(fijarCobertura).mockResolvedValue({
      cobertura: [{ regionCodigo: '16', comunaCut: null }],
      subsumidas: [{ regionCodigo: '16', comunaCut: '16101' }],
    });

    render(<CoberturaTerritorial />);
    await screen.findByRole('button', { name: 'Guardar cobertura' });
    // El botón existe antes de que llegue el catálogo de nombres. Guardar en
    // ese hueco pinta los códigos («16101, 16») y, con la máquina cargada, la
    // prueba caía por reloj. Este texto sólo aparece con el catálogo listo.
    await screen.findByText(/no apareces cuando alguien busca en su comuna/i);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cobertura' }));

    await waitFor(() =>
      expect(screen.getByRole('status').textContent ?? '').toMatch(
        /Se quitó Chillán, Ñuble: ya estaba incluida en la región completa/i,
      ),
    );
  });

  it('cuando no descarta nada, no inventa un aviso de descarte', async () => {
    vi.mocked(fijarCobertura).mockResolvedValue({
      cobertura: [{ regionCodigo: '16', comunaCut: null }],
      subsumidas: [],
    });

    render(<CoberturaTerritorial />);
    await screen.findByRole('button', { name: 'Guardar cobertura' });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cobertura' }));

    await waitFor(() =>
      expect(screen.getByRole('status').textContent ?? '').toContain('Cobertura guardada.'),
    );
    expect(screen.getByRole('status').textContent ?? '').not.toMatch(/Se quitó/i);
  });

  it('si el catálogo no carga lo dice, en vez de enseñar una lista vacía', async () => {
    vi.mocked(getRegiones).mockRejectedValue(new Error('sin red'));

    render(<CoberturaTerritorial />);

    expect((await screen.findByRole('alert')).textContent ?? '').toMatch(
      /no se pudo cargar el catálogo territorial/i,
    );
  });
});
