/**
 * La bandeja de procesos de la región — #331 (I-10 e I-34).
 *
 * Lo que se fija es lo que distingue a ESTA lista de cualquier otra:
 *
 *   · `null` se pinta «—» y nunca 0: una celda suprimida por small-N es «existe
 *     y no se dice cuánto», y publicarla como 0 sería inventar el dato que la
 *     base se negó a dar (0116, R-1 del CONTRA).
 *   · No hay acciones de gestión: gobernar el matching es `match.manage`, de
 *     la Secretaría Técnica. La fila se abre sólo para leer la ficha.
 *   · El 403 tiene su propia rama: no es «falló», es «esta organización no
 *     observa ninguna región», con la frase del servidor.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import { ProcesosObservadosList } from './ProcesosObservadosList';
import {
  listarProcesosObservados,
  obtenerProcesoObservado,
  type RegionalObservedProcess,
} from '@/services/procesos';

vi.mock('@/services/procesos', () => ({
  listarProcesosObservados: vi.fn(),
  obtenerProcesoObservado: vi.fn(),
}));

const sesionMock = vi.fn(() => ({
  session: {
    platformAdmin: false,
    activeContext: { organizationKind: 'estado', organizationName: 'GORE' },
  },
  loading: false,
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => sesionMock(),
}));

const lista = vi.mocked(listarProcesosObservados);
const uno = vi.mocked(obtenerProcesoObservado);

const proceso = (over: Partial<RegionalObservedProcess> = {}): RegionalObservedProcess => ({
  challengeId: 'ch-1',
  title: 'Frío en poscosecha',
  status: 'published',
  region: 'Ñuble',
  publishedAt: '2026-10-01T10:00:00.000Z',
  closedAt: null,
  invitations: { enviada: 5, aceptada: null, rechazada: null, expirada: null, total: null },
  ...over,
});

const errorConStatus = (status: number, message: string) =>
  Object.assign(new Error(message), { status });

beforeEach(() => {
  vi.resetAllMocks();
  lista.mockResolvedValue([]);
  sesionMock.mockImplementation(() => ({
    session: {
      platformAdmin: false,
      activeContext: { organizationKind: 'estado', organizationName: 'GORE' },
    },
    loading: false,
  }));
});

describe('ProcesosObservadosList', () => {
  it('cargando y luego la lista: título, estado, región, fechas y recuentos', async () => {
    lista.mockResolvedValue([proceso()]);
    render(<ProcesosObservadosList />);

    expect(screen.getByText('Cargando los procesos de la región…')).not.toBeNull();

    const fila = await screen.findByRole('button', { name: 'Frío en poscosecha' });
    const linea = fila.closest('tr')!;
    expect(within(linea).getByText('Publicado')).not.toBeNull();
    expect(within(linea).getByText('Ñuble')).not.toBeNull();
    // 5 enviadas publican; las demás celdas y el total vienen suprimidos: «—»
    // y nunca 0, que sería inventar el dato que la base se negó a dar.
    expect(within(linea).getAllByRole('listitem').map((i) => i.textContent?.trim())).toEqual([
      '5 enviadas',
      '— aceptadas',
      '— rechazadas',
      '— expiradas',
      '— total',
    ]);
    // La leyenda small-N está, y explica el «—» y la ausencia de candidatos.
    expect(screen.getByText(/menos de 5 casos/)).not.toBeNull();
    expect(screen.getByText(/llega hasta la invitación \(I-10\)/)).not.toBeNull();
  });

  it('un proceso cerrado pinta su fecha de cierre y el tono de cerrado', async () => {
    lista.mockResolvedValue([
      proceso({ status: 'closed', closedAt: '2026-10-10T12:00:00.000Z' }),
    ]);
    render(<ProcesosObservadosList />);

    const linea = (await screen.findByRole('button', { name: 'Frío en poscosecha' })).closest(
      'tr',
    )!;
    expect(within(linea).getByText('Cerrado')).not.toBeNull();
    expect(within(linea).getByText('10 de octubre de 2026')).not.toBeNull();
  });

  it('lista vacía: se dice, y no como un fallo', async () => {
    lista.mockResolvedValue([]);
    render(<ProcesosObservadosList />);

    expect(
      await screen.findByRole('heading', { name: 'Todavía no hay procesos que contar' }),
    ).not.toBeNull();
    expect(screen.getByText(/lleguen a invitación/)).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('403: «no observa ninguna región», con la frase del servidor — no un fallo de carga', async () => {
    lista.mockRejectedValue(
      errorConStatus(
        403,
        'Esta vista es del gobierno regional que observa su región. Si tu organización debería tenerla, pídeselo a la administración de la plataforma.',
      ),
    );
    render(<ProcesosObservadosList />);

    expect(
      await screen.findByRole('heading', { name: 'Esta organización no observa ninguna región' }),
    ).not.toBeNull();
    expect(
      screen.getByText(/pídeselo a la administración de la plataforma/),
    ).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/No se pudieron cargar/)).toBeNull();
  });

  it('otro error: FalloDeCarga con reintentar, y reintentar vuelve a pedir la lista', async () => {
    lista.mockRejectedValueOnce(new Error('sin conexión')).mockResolvedValueOnce([proceso()]);
    render(<ProcesosObservadosList />);

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain('No se pudieron cargar los procesos de la región.');
    expect(alerta.textContent).toContain('sin conexión');

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('button', { name: 'Frío en poscosecha' })).not.toBeNull();
    expect(lista).toHaveBeenCalledTimes(2);
  });

  it('abrir la ficha la pide por su id; volver a pulsar la cierra', async () => {
    lista.mockResolvedValue([proceso()]);
    uno.mockResolvedValue(proceso({ invitations: { enviada: 5, aceptada: 7, rechazada: null, expirada: null, total: 12 } }));
    render(<ProcesosObservadosList />);

    const titulo = await screen.findByRole('button', { name: 'Frío en poscosecha' });
    fireEvent.click(titulo);

    const detalle = await screen.findByRole('region');
    expect(uno).toHaveBeenCalledWith('ch-1');
    expect(
      within(detalle)
        .getAllByRole('listitem')
        .map((i) => i.textContent?.trim()),
    ).toContain('7 aceptadas');
    // La ficha también recuerda que es sólo lectura.
    expect(detalle.textContent).toContain('Sólo lectura');

    fireEvent.click(titulo);
    await waitFor(() => expect(screen.queryByRole('region')).toBeNull());
  });

  it('la ficha que falla se dice dentro del detalle, con reintentar, sin tumbar la lista', async () => {
    lista.mockResolvedValue([proceso()]);
    uno.mockRejectedValueOnce(new Error('falló la ficha'));
    render(<ProcesosObservadosList />);

    fireEvent.click(await screen.findByRole('button', { name: 'Frío en poscosecha' }));
    const detalle = await screen.findByRole('region');
    expect(detalle.textContent).toContain('No se pudo cargar la ficha de este proceso.');
    expect(detalle.textContent).toContain('falló la ficha');

    uno.mockResolvedValueOnce(proceso());
    fireEvent.click(within(detalle).getByRole('button', { name: 'Reintentar' }));
    expect(await within(detalle).findByText('Ñuble')).not.toBeNull();
    // La fila del listado sigue ahí.
    expect(screen.getByRole('button', { name: 'Frío en poscosecha' })).not.toBeNull();
  });

  it('universidad sin permiso regional: no pide la lista (evita 403 en consola)', async () => {
    sesionMock.mockImplementation(() => ({
      session: {
        platformAdmin: false,
        activeContext: { organizationKind: 'universidad', organizationName: 'UnACh' },
      },
      loading: false,
    }));
    render(<ProcesosObservadosList />);
    expect(
      await screen.findByText(/gobierno regional que observa su región/i),
    ).not.toBeNull();
    expect(lista).not.toHaveBeenCalled();
  });
});
