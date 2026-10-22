/**
 * `/canal-territorial/carga` — la carga por archivo del canal (#005, US3, T023).
 *
 * La página no decide el permiso: monta con contexto y lo que cada sesión
 * puede hacer lo dice el servidor (404 indistinguible sin mandato). Lo que se
 * mide aquí, con los servicios doblados:
 *
 *   · Pegar el CSV y enviar en ENSAYO por defecto: el servicio recibe
 *     `aplicar = false` y el resumen muestra los totales que cuadran (SC-004)
 *     junto al informe fila a fila (resultado + motivo + candidataDe +
 *     resolución, leído con `obtenerInformeDeLaCarga`).
 *   · Elegir «Aplicar» manda `aplicar = true` y el informe ya no dice ensayo.
 *   · Un error del servidor se muestra como aviso, sin informe.
 *   · El informe anterior se pide por `importId`.
 *   · Sin contexto la vista no se ofrece: `notFound()`, sin preguntar nada.
 *   · axe: sin violaciones de accesibilidad.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import CargaDelCanalPage from './page';
import { useSession } from '@/contexts/SessionContext';
import {
  cargarArchivoDelCanal,
  obtenerInformeDeLaCarga,
} from '@/services/canal-territorial';
import type { InformeDeLaCargaDelCanal } from '@vt/contracts';

expect.extend(toHaveNoViolations);

const servicio = vi.hoisted(() => ({
  cargarArchivoDelCanal: vi.fn(),
  obtenerInformeDeLaCarga: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  // El real lanza NEXT_HTTP_ERROR_FALLBACK;404; en jsdom basta un throw que la
  // prueba reconoce, igual que en `validacion/page.test.tsx`.
  notFound: () => {
    throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
  },
}));
vi.mock('@/contexts/SessionContext', () => ({ useSession: vi.fn() }));
vi.mock('@/services/canal-territorial', () => servicio);

const mandarCarga = vi.mocked(cargarArchivoDelCanal);
const mandarInforme = vi.mocked(obtenerInformeDeLaCarga);

/** La sesión de quien valida en el piloto (UNACH). La página no la distingue
 *  de cualquier otra con contexto: el permiso lo tiene la base. */
const conContexto = () =>
  ({
    loading: false,
    session: {
      platformAdmin: false,
      activeContext: {
        membershipId: 'm-unach',
        organizationId: 'org-unach',
        organizationName: 'Universidad Adventista de Chile',
        organizationKind: 'universidad',
        role: 'gestor_regional',
      },
    },
  }) as never;

const RESUMEN = {
  importId: 'imp-1',
  ensayo: true,
  filas: 3,
  creadas: 1,
  rechazadas: 1,
  candidatas: 1,
};

const INFORME: InformeDeLaCargaDelCanal = {
  ...RESUMEN,
  items: [
    { nroFila: 1, resultado: 'creada', motivo: null, needId: 'n-1', candidataDe: null, resolucion: null },
    {
      nroFila: 2,
      resultado: 'rechazada',
      motivo: 'La comuna 99999 no está en el catálogo de comunas.',
      needId: null,
      candidataDe: null,
      resolucion: null,
    },
    {
      nroFila: 3,
      resultado: 'candidata',
      motivo: null,
      needId: null,
      candidataDe: 'n-previa',
      resolucion: 'pendiente',
    },
  ],
};

const UN_CSV = [
  'communeCut;sectorCode;description;contactEmail;consent',
  '16101;salud;Falta de atención;correo@ejemplo.cl;true',
].join('\n');

describe('/canal-territorial/carga', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useSession).mockReset();
    vi.mocked(useSession).mockReturnValue(conContexto());
    mandarCarga.mockResolvedValue(RESUMEN);
    mandarInforme.mockResolvedValue(INFORME);
  });

  it('ensayo por defecto: pega el CSV, envía sin aplicar y muestra el informe que cuadra, fila a fila', async () => {
    render(<CargaDelCanalPage />);

    fireEvent.change(screen.getByLabelText(/Contenido del archivo/), {
      target: { value: UN_CSV },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ensayar la carga' }));

    await waitFor(() => expect(mandarCarga).toHaveBeenCalledWith(UN_CSV, false));
    await waitFor(() => expect(mandarInforme).toHaveBeenCalledWith('imp-1'));

    // Los totales cuadran (SC-004) y se leen en voz alta.
    const totales = screen.getByRole('status');
    expect(totales.textContent).toContain('3 filas: 1 creada · 1 rechazada · 1 candidata');
    expect(totales.textContent).toContain('el informe cuadra');

    // Fila a fila: la válida creada, la inválida con su motivo, la repetida
    // como candidata con su borrador y la resolución pendiente.
    expect(screen.getByText('Creada')).toBeTruthy();
    expect(screen.getByText('Rechazada')).toBeTruthy();
    expect(screen.getByText('Candidata a fusionar')).toBeTruthy();
    expect(
      screen.getByText('La comuna 99999 no está en el catálogo de comunas.'),
    ).toBeTruthy();
    expect(screen.getByText('candidata de n-previa')).toBeTruthy();
    expect(screen.getAllByText('pendiente').length).toBeGreaterThan(0);
  });

  it('elegir «Aplicar» manda aplicar = true y el informe ya no dice ensayo', async () => {
    mandarInforme.mockResolvedValue({ ...INFORME, ensayo: false });
    render(<CargaDelCanalPage />);

    fireEvent.change(screen.getByLabelText(/Contenido del archivo/), {
      target: { value: UN_CSV },
    });
    fireEvent.click(screen.getByLabelText('Aplicar (crea los borradores)'));
    fireEvent.click(
      screen.getByRole('button', { name: 'Cargar y crear borradores' }),
    );

    await waitFor(() => expect(mandarCarga).toHaveBeenCalledWith(UN_CSV, true));
    expect(
      screen.getByRole('heading', { name: 'Informe de la carga' }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('heading', { name: 'Informe de la carga (ensayo)' }),
    ).toBeNull();
  });

  it('el error del servidor se muestra como aviso y sin informe', async () => {
    mandarCarga.mockRejectedValue(new Error('El archivo está vacío.'));
    render(<CargaDelCanalPage />);

    // Un CSV no vacío para que el botón se habilite: quien rechaza es el
    // servidor (el archivo en blanco ni siquiera se envía).
    fireEvent.change(screen.getByLabelText(/Contenido del archivo/), {
      target: { value: 'no-es-un-csv' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ensayar la carga' }));

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain(
        'El archivo está vacío.',
      ),
    );
    expect(
      screen.queryByRole('heading', { name: /Informe de la carga/ }),
    ).toBeNull();
    expect(mandarInforme).not.toHaveBeenCalled();
  });

  it('un 404 indistinguible se muestra tal cual y no nombra el mandato', async () => {
    mandarCarga.mockRejectedValue(new Error('La necesidad no existe o no está disponible.'));
    render(<CargaDelCanalPage />);
    fireEvent.change(screen.getByLabelText(/Contenido del archivo/), {
      target: { value: 'communeCut;sectorCode\n16101;salud' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ensayar la carga' }));
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain('La necesidad no existe o no está disponible.');
    expect(aviso.textContent).not.toMatch(/mandato|canal_validador|no tienes permiso para este canal/i);
  });

  it('el informe anterior se pide por importId', async () => {
    render(<CargaDelCanalPage />);

    fireEvent.change(screen.getByLabelText(/Informe anterior/), {
      target: { value: 'imp-viejo' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ver informe' }));

    await waitFor(() => expect(mandarInforme).toHaveBeenCalledWith('imp-viejo'));
    expect(mandarCarga).not.toHaveBeenCalled();
  });

  it('sin contexto la vista no se ofrece (notFound)', () => {
    vi.mocked(useSession).mockReturnValue({
      loading: false,
      session: null,
    } as never);
    expect(() => render(<CargaDelCanalPage />)).toThrow(
      'NEXT_HTTP_ERROR_FALLBACK;404',
    );
  });

  it('axe: sin violaciones de accesibilidad', async () => {
    const { container } = render(<CargaDelCanalPage />);
    fireEvent.change(screen.getByLabelText(/Contenido del archivo/), {
      target: { value: UN_CSV },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ensayar la carga' }));
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: /Informe de la carga/ }),
      ).toBeTruthy(),
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
