/**
 * Las cifras del territorio — #332 pieza D.
 *
 * Lo que se fija es lo que distingue a esta vista:
 *   · una tabla accesible por métrica (caption, cabeceras de fila y columna);
 *   · `null` se pinta «—» con texto accesible, nunca 0, y un 0 publicado SÍ se
 *     pinta (0,0 % en M-05);
 *   · rótulo PROPUESTA y el aviso del API, «Sin ubicar» explicado, la ventana;
 *   · los estados: cargando, sin dato, 401, 403 (con la frase del servidor y
 *     qué hacer), contexto inválido, error con reintento;
 *   · teclado y `axe`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { CifrasDelTerritorio, cifraLegible, rotuloDeMes } from './CifrasDelTerritorio';
import {
  obtenerCifrasDelTerritorio,
  type TerritorialIndicatorCell,
  type TerritorialIndicators,
} from '@/services/cifrasDelTerritorio';
import { getComparison, type Comparison } from '@/services/indicator-catalog';

expect.extend(toHaveNoViolations);

vi.mock('@/services/cifrasDelTerritorio', () => ({ obtenerCifrasDelTerritorio: vi.fn() }));
vi.mock('@/services/indicator-catalog', () => ({ getComparison: vi.fn() }));

let claveDeContexto = 'm-1';
vi.mock('@/contexts/clave-de-contexto', () => ({ useClaveDeContexto: () => claveDeContexto }));

const pedir = vi.mocked(obtenerCifrasDelTerritorio);
const comparar = vi.mocked(getComparison);

// Con el tipo del servicio: un fixture con su propio tipo, más ancho
// (`value: number | null`), dejaba de compilar sin que la prueba lo notara.
const comparacionVacia: Comparison = {
  code: 'M-03',
  periodStart: '2026-09-01',
  periodEnd: '2026-10-31',
  rows: [],
  hiddenBySmallN: 0,
  ranked: false,
  threshold: 5,
};

const AVISO = 'Fórmulas en propuesta (P-03): no es un resultado atribuible.';

const celda = (over: Partial<TerritorialIndicatorCell>): TerritorialIndicatorCell => ({
  metrica: 'M-03',
  regionCodigo: '16',
  region: 'Ñuble',
  mes: '2026-09',
  valor: null,
  nOrganizaciones: null,
  nCasos: null,
  suprimida: true,
  ...over,
});

const datos = (over: Partial<TerritorialIndicators> = {}): TerritorialIndicators => ({
  kind: 'territorial',
  propuesta: true,
  aviso: AVISO,
  ambito: { tipo: 'observacion', region: 'Ñuble' },
  umbralSmallN: 5,
  ventana: { tipo: 'meses', desde: '2026-09', hasta: '2026-10', meses: 2 },
  metricas: [
    { id: 'M-03', nombre: 'Necesidades registradas', unidad: 'necesidades', definicion: 'Necesidades creadas en el mes.' },
    { id: 'M-05', nombre: 'Conversión de necesidad a desafío', unidad: 'porcentaje', definicion: 'Porcentaje de la cohorte.' },
  ],
  celdas: [
    celda({ mes: '2026-09', valor: 7, nOrganizaciones: 5, nCasos: 7, suprimida: false }),
    celda({ mes: '2026-10' }),
    celda({ regionCodigo: null, region: 'Sin ubicar', mes: '2026-09' }),
    celda({ regionCodigo: null, region: 'Sin ubicar', mes: '2026-10' }),
    celda({ metrica: 'M-05', mes: '2026-09', valor: 0, nOrganizaciones: 5, nCasos: 6, suprimida: false }),
    celda({ metrica: 'M-05', mes: '2026-10', valor: 12.5, nOrganizaciones: 6, nCasos: 8, suprimida: false }),
    celda({ metrica: 'M-05', regionCodigo: null, region: 'Sin ubicar', mes: '2026-09' }),
    celda({ metrica: 'M-05', regionCodigo: null, region: 'Sin ubicar', mes: '2026-10' }),
  ],
  ...over,
});

const error = (status: number, message: string, code?: string) =>
  Object.assign(new Error(message), { status, ...(code ? { code } : {}) });

beforeEach(() => {
  vi.resetAllMocks();
  claveDeContexto = 'm-1';
  comparar.mockResolvedValue(comparacionVacia);
});

describe('CifrasDelTerritorio — la tabla', () => {
  it('una tabla por métrica, con caption, cabeceras de columna (meses) y de fila (regiones)', async () => {
    pedir.mockResolvedValue(datos());
    render(<CifrasDelTerritorio />);

    const tablas = await screen.findAllByRole('table');
    expect(tablas).toHaveLength(2);
    const m03 = screen.getByRole('table', { name: /Necesidades registradas por región y mes/ });
    expect(within(m03).getAllByRole('columnheader').map((c) => c.textContent)).toEqual([
      'Región',
      'sep 2026',
      'oct 2026',
    ]);
    // Norte a sur y «Sin ubicar» al final, como las manda el servidor.
    expect(within(m03).getAllByRole('rowheader').map((c) => c.textContent)).toEqual([
      'Ñuble',
      'Sin ubicar',
    ]);
    expect(screen.getByRole('heading', { level: 2, name: 'M-03 · Necesidades registradas' })).not.toBeNull();
  });

  it('una celda suprimida es «—» con texto accesible, nunca 0; la publicada lleva su cifra', async () => {
    pedir.mockResolvedValue(datos());
    render(<CifrasDelTerritorio />);
    const m03 = await screen.findByRole('table', { name: /Necesidades registradas/ });
    const fila = within(m03).getByRole('rowheader', { name: 'Ñuble' }).closest('tr')!;
    const celdas = within(fila).getAllByRole('cell');
    expect(celdas[0]!.textContent).toBe('7');
    expect(celdas[1]!.textContent).toBe('—no se publica');
    expect(within(celdas[1]!).getByText('—').getAttribute('aria-hidden')).toBe('true');
    expect(within(m03).queryByText('0')).toBeNull();
    // La leyenda dice las tres razones juntas, sin distinguir la de cada celda.
    expect(screen.getByText(/menos de 5 organizaciones o menos de 5\s+casos/)).not.toBeNull();
    expect(screen.getByText(/No es cero/)).not.toBeNull();
  });

  it('M-05 es un porcentaje con un decimal, y un 0,0 % publicado se enseña como 0,0 %', async () => {
    pedir.mockResolvedValue(datos());
    render(<CifrasDelTerritorio />);
    const m05 = await screen.findByRole('table', { name: /Conversión de necesidad a desafío/ });
    const fila = within(m05).getByRole('rowheader', { name: 'Ñuble' }).closest('tr')!;
    const [sep, oct] = within(fila).getAllByRole('cell');
    expect(sep!.textContent).toBe('0,0\u00a0%');
    expect(oct!.textContent).toBe('12,5\u00a0%');
  });

  it('PROPUESTA visible con el aviso del API, el ámbito, la ventana y «Sin ubicar» explicado', async () => {
    pedir.mockResolvedValue(datos());
    render(<CifrasDelTerritorio />);
    expect(await screen.findByText('PROPUESTA')).not.toBeNull();
    expect(screen.getByText(AVISO)).not.toBeNull();
    expect(screen.getByText('Región que observa tu organización: Ñuble')).not.toBeNull();
    expect(screen.getByText(/Últimos 2 meses, de sep 2026 a\s+oct 2026/)).not.toBeNull();
    expect(screen.getByText(/«Sin ubicar» reúne las necesidades sin comuna del catálogo/)).not.toBeNull();
  });

  it('la plataforma: el ámbito dice todas las regiones', async () => {
    pedir.mockResolvedValue(datos({ ambito: { tipo: 'plataforma', region: null } }));
    render(<CifrasDelTerritorio />);
    expect(await screen.findByText(/Todas las regiones/)).not.toBeNull();
  });

  it('sin ninguna cifra publicable: un vacío que lo dice, sin tabla de guiones', async () => {
    pedir.mockResolvedValue(datos({ celdas: [celda({}), celda({ mes: '2026-10' })] }));
    render(<CifrasDelTerritorio />);
    expect(
      await screen.findByRole('heading', { name: 'Todavía no hay cifras que se puedan publicar' }),
    ).not.toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    // El rótulo PROPUESTA sigue: la condición de las fórmulas no depende de si hay dato.
    expect(screen.getByText('PROPUESTA')).not.toBeNull();
  });

  it('una celda que el servidor no manda se pinta «—», no se inventa', async () => {
    pedir.mockResolvedValue(
      datos({
        metricas: [datos().metricas[0]!],
        celdas: [celda({ mes: '2026-09', valor: 9, nOrganizaciones: 5, nCasos: 9, suprimida: false })],
      }),
    );
    render(<CifrasDelTerritorio />);
    const tabla = await screen.findByRole('table');
    const celdas = within(tabla).getAllByRole('cell');
    expect(celdas.map((c) => c.textContent)).toEqual(['9', '—no se publica']);
  });
});

describe('CifrasDelTerritorio — los estados', () => {
  it('cargando: un solo aviso de estado con texto, y luego la tabla', async () => {
    let soltar: (d: TerritorialIndicators) => void = () => {};
    pedir.mockReturnValue(new Promise((r) => (soltar = r)));
    render(<CifrasDelTerritorio />);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('Cargando las cifras del territorio…');
    soltar(datos());
    expect(await screen.findAllByRole('table')).toHaveLength(2);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('403: la frase del servidor y a dónde ir, sin tabla', async () => {
    const frase =
      'Esta vista es del gobierno regional que observa su región. Si tu organización debería tenerla, pídeselo a la administración de la plataforma.';
    pedir.mockRejectedValue(error(403, frase, 'VT_AUTH_FORBIDDEN'));
    render(<CifrasDelTerritorio />);
    expect(
      await screen.findByRole('heading', { name: 'Esta organización no ve las cifras del territorio' }),
    ).not.toBeNull();
    expect(screen.getByText(frase)).not.toBeNull();
    expect(
      screen.getByRole('link', { name: 'Ver los indicadores de tu organización' }).getAttribute('href'),
    ).toBe('/indicators');
    expect(screen.queryByRole('table')).toBeNull();
    expect(document.body.textContent).not.toContain('VT_AUTH_FORBIDDEN');
  });

  it('403 por contexto inválido: guía a elegir contexto', async () => {
    pedir.mockRejectedValue(error(403, 'Sin contexto activo.', 'VT_CONTEXT_INVALID'));
    render(<CifrasDelTerritorio />);
    expect(await screen.findByRole('link', { name: 'Elegir contexto' })).not.toBeNull();
    expect(document.body.textContent).not.toContain('VT_CONTEXT_INVALID');
  });

  it('401: dice que la sesión terminó y cómo volver', async () => {
    pedir.mockRejectedValue(error(401, 'Sin sesión.', 'VT_AUTH_REQUIRED'));
    render(<CifrasDelTerritorio />);
    expect(await screen.findByRole('heading', { name: 'Tu sesión terminó' })).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Entrar de nuevo' }).getAttribute('href')).toBe('/login');
  });

  it('429 o fallo: qué pasó y reintentar, que vuelve a pedir', async () => {
    pedir.mockRejectedValueOnce(error(429, 'Demasiadas peticiones. Espera un momento.', 'VT_RATE_LIMITED'));
    pedir.mockResolvedValueOnce(datos());
    render(<CifrasDelTerritorio />);
    expect(await screen.findByText('No se pudieron cargar las cifras del territorio.')).not.toBeNull();
    expect(document.body.textContent).not.toContain('VT_RATE_LIMITED');
    await userEvent.click(screen.getByRole('button', { name: /Reintentar/ }));
    expect(await screen.findAllByRole('table')).toHaveLength(2);
    expect(pedir).toHaveBeenCalledTimes(2);
  });

  it('cambiar de contexto vuelve a preguntar al servidor (no se arrastra el permiso)', async () => {
    pedir.mockResolvedValue(datos());
    const { rerender } = render(<CifrasDelTerritorio />);
    await screen.findAllByRole('table');
    expect(pedir).toHaveBeenCalledTimes(1);
    claveDeContexto = 'm-2';
    pedir.mockRejectedValue(error(403, 'No.', 'VT_AUTH_FORBIDDEN'));
    rerender(<CifrasDelTerritorio />);
    await waitFor(() => expect(pedir).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('heading', { name: /no ve las cifras/ })).not.toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('CifrasDelTerritorio — teclado y axe', () => {
  it('cada tabla se alcanza con Tab en su contenedor desplazable, en orden, y axe no encuentra nada', async () => {
    pedir.mockResolvedValue(datos());
    const { container } = render(<CifrasDelTerritorio />);
    await screen.findAllByRole('table');
    const regiones = screen.getAllByRole('region');
    expect(regiones).toHaveLength(2);
    await userEvent.tab();
    expect(document.activeElement).toBe(regiones[0]);
    expect(regiones[0]!.className).toContain('vt-focus-inset');
    await userEvent.tab();
    expect(document.activeElement).toBe(regiones[1]);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('axe tampoco en el 403 ni en el vacío', async () => {
    pedir.mockRejectedValue(error(403, 'No.', 'VT_AUTH_FORBIDDEN'));
    const a = render(<CifrasDelTerritorio />);
    await screen.findByRole('heading', { name: /no ve las cifras/ });
    expect(await axe(a.container)).toHaveNoViolations();
    a.unmount();

    pedir.mockResolvedValue(datos({ celdas: [] }));
    const b = render(<CifrasDelTerritorio />);
    await screen.findByRole('heading', { name: /Todavía no hay cifras/ });
    await screen.findByText(/No hay mediciones que se puedan mostrar/);
    expect(await axe(b.container)).toHaveNoViolations();
  });
});

describe('comparación entre organizaciones (#424)', () => {
  const bloque = async () =>
    (await screen.findByRole('heading', { name: /Comparación entre organizaciones/ })).closest('section')!;

  it('pide la comparación del primer indicador y pinta la fila', async () => {
    pedir.mockResolvedValue(datos());
    comparar.mockResolvedValue({
      ...comparacionVacia,
      rows: [{ organizationId: 'o-1', organizationName: 'Agrícola Las Vegas', value: 3, sampleSize: 6 }],
    });
    render(<CifrasDelTerritorio />);
    expect(await screen.findByText('Agrícola Las Vegas: 3')).not.toBeNull();
    expect(comparar).toHaveBeenCalledWith('M-03', '2026-09-01', '2026-10-31');
  });

  it('sin filas no dibuja un cero', async () => {
    pedir.mockResolvedValue(datos());
    render(<CifrasDelTerritorio />);
    const zona = await bloque();
    expect(await within(zona).findByText(/No hay mediciones que se puedan mostrar/)).not.toBeNull();
    expect(within(zona).queryByText('0')).toBeNull();
  });

  // Rama DEFENSIVA, inalcanzable hoy: indicator_measurement.value es NOT NULL
  // (0015) y el API hace Number(r.value). Esta prueba vigila que un null futuro
  // no se pinte como 0; no cubre un caso que llegue hoy (CONTRA, 27-10-2026).
  it('un valor ausente se lee «sin dato»', async () => {
    pedir.mockResolvedValue(datos());
    comparar.mockResolvedValue({
      ...comparacionVacia,
      // El tipo dice `number` porque es lo que llega: el null se fuerza a propósito.
      rows: [{ organizationId: 'o-1', organizationName: 'Cooperativa', value: null as unknown as number, sampleSize: null }],
    });
    render(<CifrasDelTerritorio />);
    const fila = await screen.findByText(/Cooperativa: sin dato/);
    expect(fila.textContent).not.toMatch(/:\s*0$/);
  });

  it('un 403 muestra el aviso de quien no observa y no un cero', async () => {
    pedir.mockResolvedValue(datos());
    comparar.mockRejectedValue(error(403, 'No.', 'VT_AUTH_FORBIDDEN'));
    render(<CifrasDelTerritorio />);
    const zona = await bloque();
    expect(await within(zona).findByText(/gobierno regional que observa su región/)).not.toBeNull();
    expect(within(zona).queryByText('0')).toBeNull();
  });

  it('sin contexto, VT_CONTEXT_INVALID no inventa cifras', async () => {
    pedir.mockResolvedValue(datos());
    comparar.mockRejectedValue(error(403, 'Elige una organización.', 'VT_CONTEXT_INVALID'));
    render(<CifrasDelTerritorio />);
    const zona = await bloque();
    expect(await within(zona).findByText(/Elige un contexto de trabajo/)).not.toBeNull();
    expect(within(zona).queryByText('0')).toBeNull();
    expect(within(zona).queryByText('Agrícola Las Vegas: 3')).toBeNull();
  });

  // CONTRA de la integración (27-10-2026): el API devuelve una fila por
  // medición. Con dos meses, la misma organización salía dos veces, idéntica y
  // con la misma `key`.
  it('la misma organización en dos periodos son dos filas que se distinguen', async () => {
    const consola = vi.spyOn(console, 'error').mockImplementation(() => {});
    pedir.mockResolvedValue(datos());
    comparar.mockResolvedValue({
      ...comparacionVacia,
      rows: [
        { organizationId: 'o-1', organizationName: 'Agrícola Las Vegas', periodStart: '2026-09-01', periodEnd: '2026-09-30', value: 3, sampleSize: 6 },
        { organizationId: 'o-1', organizationName: 'Agrícola Las Vegas', periodStart: '2026-10-01', periodEnd: '2026-10-31', value: 5, sampleSize: 6 },
      ],
    });
    render(<CifrasDelTerritorio />);
    expect(await screen.findByText('Agrícola Las Vegas · 2026-09-01 a 2026-09-30: 3')).not.toBeNull();
    expect(screen.getByText('Agrícola Las Vegas · 2026-10-01 a 2026-10-31: 5')).not.toBeNull();
    const repetida = consola.mock.calls.some((c) => String(c[0]).includes('same key'));
    consola.mockRestore();
    expect(repetida, 'React avisó de una key repetida').toBe(false);
  });

  it('no promete que la lista sea de todo el territorio: cruzar organizaciones no está habilitado', async () => {
    pedir.mockResolvedValue(datos());
    render(<CifrasDelTerritorio />);
    const zona = await bloque();
    expect(within(zona).getByText(/cruzar organizaciones todavía no está habilitado/)).not.toBeNull();
    expect(within(zona).queryByText(/Cada fila es una organización del territorio/)).toBeNull();
  });

  it('lo oculto se cuenta como mediciones, no como organizaciones', async () => {
    pedir.mockResolvedValue(datos());
    comparar.mockResolvedValue({ ...comparacionVacia, hiddenBySmallN: 1 });
    render(<CifrasDelTerritorio />);
    const zona = await bloque();
    expect(await within(zona).findByText(/1 medición no se publica/)).not.toBeNull();
  });
});

describe('formato', () => {
  it('rotuloDeMes y cifraLegible', () => {
    expect(rotuloDeMes('2026-01')).toBe('ene 2026');
    expect(rotuloDeMes('raro')).toBe('raro');
    expect(cifraLegible(0, 'porcentaje')).toBe('0,0\u00a0%');
    expect(cifraLegible(33.333, 'porcentaje')).toBe('33,3\u00a0%');
    expect(cifraLegible(1234, 'necesidades')).toBe('1.234');
  });
});
