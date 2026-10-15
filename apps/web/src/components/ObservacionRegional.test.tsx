/**
 * #355, pieza (c) · La sección «Observa las necesidades convertidas de su
 * región» de la ficha de administración (interina I-29).
 *
 * Lo que se mide:
 *  1. El estado lo dice el SERVIDOR (`GET …/regional-observation`): vigente,
 *     no vigente, o «no se pudo saber», que no es «no observa».
 *  2. Botón real para marcar y desmarcar, con confirmación EN LÍNEA (no modal)
 *     que dice qué abre o qué corta, con el texto del acta.
 *  3. Deshabilitado, con el texto que lo explica, si la organización no es del
 *     Estado o no declara región (la que fijaría el servidor, no la de la ficha).
 *  4. 403, 404 y 409 traducidos a qué pasó y qué hacer; tras un 409 se relee.
 *  5. Teclado (foco que entra, que vuelve, que llega al aviso) y axe.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { ObservacionRegional } from './ObservacionRegional';
import {
  getRegionalObservation,
  grantRegionalObservation,
  revokeRegionalObservation,
} from '@/services/platform';

expect.extend(toHaveNoViolations);

vi.mock('@/services/platform', () => ({
  getRegionalObservation: vi.fn(),
  grantRegionalObservation: vi.fn(),
  revokeRegionalObservation: vi.fn(),
}));

const leer = vi.mocked(getRegionalObservation);
const otorgar = vi.mocked(grantRegionalObservation);
const revocar = vi.mocked(revokeRegionalObservation);

const RELACION = {
  regionalObservationId: 'ro-1',
  organizationId: 'org-gore',
  region: 'Ñuble',
  grantedAt: '2026-10-15T12:00:00.000Z',
  revokedAt: null,
};

const errorDelApi = (status: number, message: string) =>
  Object.assign(new Error(message), { status });

const montar = (tipo = 'estado') =>
  render(
    <ObservacionRegional
      organizationId="org-gore"
      organizacion="Gobierno Regional de Ñuble"
      tipo={tipo}
    />,
  );

const FRASE_DEL_ACTA =
  'Podrá leer, sin cambiar, las necesidades convertidas de empresas de Ñuble: título, estado y región';

beforeEach(() => {
  leer.mockReset();
  otorgar.mockReset();
  revocar.mockReset();
});

describe('#355 (c) · ObservacionRegional — estado leído del servidor', () => {
  it('mientras carga lo dice; no ofrece ningún botón', async () => {
    leer.mockReturnValue(new Promise(() => {}));
    montar();
    expect(screen.getByRole('status').textContent).toMatch(/Cargando si observa su región/);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('si no se pudo leer, no afirma que no observa: lo dice y ofrece reintentar', async () => {
    leer.mockRejectedValueOnce(new Error('caído')).mockResolvedValueOnce({
      current: null,
      declaredRegion: 'Ñuble',
    });
    montar();
    expect(await screen.findByText(/No se pudo saber si esta organización observa su región/)).toBeTruthy();
    expect(screen.queryByText(/No observa\./)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Marcar como gobierno regional' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('button', { name: 'Marcar como gobierno regional' })).toBeTruthy();
    expect(leer).toHaveBeenCalledTimes(2);
  });

  it('vigente: dice qué región observa y desde cuándo, y ofrece dejar de observar', async () => {
    leer.mockResolvedValue({ current: RELACION, declaredRegion: 'Ñuble' });
    montar();
    expect(await screen.findByText('Observa Ñuble')).toBeTruthy();
    expect(screen.getByText(/desde el 15-10-2026/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Dejar de observar' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Marcar como gobierno regional' })).toBeNull();
  });
});

describe('#355 (c) · marcar', () => {
  it('confirmación en línea con la frase del acta; nada se envía hasta confirmar', async () => {
    leer.mockResolvedValue({ current: null, declaredRegion: 'Ñuble' });
    montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar como gobierno regional' }));
    // En línea, no un diálogo.
    expect(screen.queryByRole('dialog')).toBeNull();
    const seccion = screen.getByRole('region', { name: 'Observa las necesidades convertidas de su región' });
    expect(seccion.textContent).toContain(FRASE_DEL_ACTA);
    expect(seccion.textContent).toMatch(/La región queda fijada en Ñuble/);
    expect(seccion.textContent).toMatch(/todavía no ven en su pantalla/);
    expect(otorgar).not.toHaveBeenCalled();
  });

  it('confirmar otorga, relee y el aviso dice qué abrió; el foco va al aviso', async () => {
    leer
      .mockResolvedValueOnce({ current: null, declaredRegion: 'Ñuble' })
      .mockResolvedValueOnce({ current: RELACION, declaredRegion: 'Ñuble' });
    otorgar.mockResolvedValue(RELACION);
    montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar como gobierno regional' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sí, observar Ñuble' }));
    expect(otorgar).toHaveBeenCalledWith('org-gore');
    const aviso = await screen.findByText(/observa ahora Ñuble/);
    expect(aviso.getAttribute('role')).toBe('status');
    await waitFor(() => expect(document.activeElement).toBe(aviso));
    expect(await screen.findByRole('button', { name: 'Dejar de observar' })).toBeTruthy();
  });

  it('cancelar cierra sin enviar y devuelve el foco al botón', async () => {
    leer.mockResolvedValue({ current: null, declaredRegion: 'Ñuble' });
    montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar como gobierno regional' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    const boton = screen.getByRole('button', { name: 'Marcar como gobierno regional' });
    await waitFor(() => expect(document.activeElement).toBe(boton));
    expect(otorgar).not.toHaveBeenCalled();
  });

  it('no es del Estado: deshabilitado, y el texto dice por qué y qué hacer', async () => {
    leer.mockResolvedValue({ current: null, declaredRegion: 'Ñuble' });
    montar('universidad');
    const boton = await screen.findByRole('button', { name: 'Marcar como gobierno regional' });
    expect((boton as HTMLButtonElement).disabled).toBe(true);
    const motivo = document.getElementById(boton.getAttribute('aria-describedby') ?? '');
    expect(motivo?.textContent).toMatch(/Sólo un organismo del Estado.*«Universidad».*corrige primero su tipo/);
  });

  it('no declara región (la que fijaría el servidor): deshabilitado con su motivo', async () => {
    leer.mockResolvedValue({ current: null, declaredRegion: null });
    montar();
    const boton = await screen.findByRole('button', { name: 'Marcar como gobierno regional' });
    expect((boton as HTMLButtonElement).disabled).toBe(true);
    const motivo = document.getElementById(boton.getAttribute('aria-describedby') ?? '');
    expect(motivo?.textContent).toMatch(/no declara región/);
  });
});

describe('#355 (c) · desmarcar', () => {
  it('la confirmación dice que la lectura se corta en el acto; confirmar revoca', async () => {
    leer
      .mockResolvedValueOnce({ current: RELACION, declaredRegion: 'Ñuble' })
      .mockResolvedValueOnce({ current: null, declaredRegion: 'Ñuble' });
    revocar.mockResolvedValue({ ...RELACION, revokedAt: '2026-10-15T13:00:00.000Z' });
    montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Dejar de observar' }));
    expect(screen.getByText(/deja de leer esas necesidades en el acto/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Sí, dejar de observar' }));
    expect(revocar).toHaveBeenCalledWith('org-gore');
    expect(await screen.findByText(/dejó de observar Ñuble/)).toBeTruthy();
    expect(await screen.findByText(/No observa\./)).toBeTruthy();
  });
});

describe('#355 (c) · errores traducidos', () => {
  it.each([
    [403, 'Forbidden', /ya no tiene la administración de la plataforma.*Recarga la página/],
    [404, 'Not found', /ya no está en el directorio.*elígela de nuevo/],
  ])('%i: qué pasó y qué hacer, sin el texto crudo', async (status, crudo, frase) => {
    leer.mockResolvedValue({ current: null, declaredRegion: 'Ñuble' });
    otorgar.mockRejectedValue(errorDelApi(status, crudo));
    montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar como gobierno regional' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sí, observar Ñuble' }));
    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toMatch(frase);
    expect(alerta.textContent).not.toContain(crudo);
    await waitFor(() => expect(document.activeElement).toBe(alerta));
  });

  it('409: la frase del servidor y el estado actual, releído', async () => {
    leer
      .mockResolvedValueOnce({ current: null, declaredRegion: 'Ñuble' })
      .mockResolvedValueOnce({ current: RELACION, declaredRegion: 'Ñuble' });
    otorgar.mockRejectedValue(
      errorDelApi(409, 'Esta organización ya observa su región. Para cambiar la región, revoca la relación y vuelve a otorgarla.'),
    );
    montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar como gobierno regional' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sí, observar Ñuble' }));
    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toMatch(/ya observa su región.*Abajo se muestra el estado actual/);
    expect(await screen.findByRole('button', { name: 'Dejar de observar' })).toBeTruthy();
    expect(leer).toHaveBeenCalledTimes(2);
  });
});

describe('#355 (c) · teclado y axe', () => {
  it('Tab llega al botón, Enter abre y el foco entra en el texto; Tab llega a confirmar', async () => {
    leer.mockResolvedValue({ current: null, declaredRegion: 'Ñuble' });
    montar();
    await screen.findByRole('button', { name: 'Marcar como gobierno regional' });
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Marcar como gobierno regional' }));
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(document.activeElement?.textContent).toContain(FRASE_DEL_ACTA));
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Sí, observar Ñuble' }));
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancelar' }));
  });

  it.each([
    ['no observa', { current: null, declaredRegion: 'Ñuble' }, 'estado'],
    ['vigente', { current: RELACION, declaredRegion: 'Ñuble' }, 'estado'],
    ['deshabilitado', { current: null, declaredRegion: null }, 'empresa'],
  ] as const)('axe sin violaciones: %s', async (_n, estado, tipo) => {
    leer.mockResolvedValue(estado);
    const { container } = montar(tipo);
    await screen.findByRole('button');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('axe sin violaciones con la confirmación abierta', async () => {
    leer.mockResolvedValue({ current: null, declaredRegion: 'Ñuble' });
    const { container } = montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar como gobierno regional' }));
    expect(await axe(container)).toHaveNoViolations();
  });
});
