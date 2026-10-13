/**
 * La bandeja de quien revisa la admisibilidad — migración 0081, decisión
 * del dueño, ratificada el 07-10-2026: enviar a revisión comparte el desafío con la
 * Secretaría Técnica.
 *
 * Lo que se mide: un pendiente que llegó de OTRA organización lo dice. Sin eso,
 * el desafío de una empresa aparece en la bandeja de la Secretaría Técnica como
 * si fuera suyo, y lo primero que hay que saber de algo por revisar es de quién
 * es.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { WorkQueue } from './WorkQueue';
import { getWorkQueue, type Bandeja, type Pendiente } from '@/services/bandeja';

expect.extend(toHaveNoViolations);

vi.mock('@/services/bandeja', async () => {
  const real = await vi.importActual<typeof import('@/services/bandeja')>('@/services/bandeja');
  return { ...real, getWorkQueue: vi.fn() };
});

const pendiente = (over: Partial<Pendiente> = {}): Pendiente => ({
  tipo: 'challenge',
  id: 'ch-1',
  titulo: 'Frío en poscosecha',
  estado: 'submitted',
  siguienteAccion:
    'Revisar la admisibilidad de este desafío, que presentó Agrícola Las Vegas Ltda.: declararlo admisible, pedir antecedentes o declararlo inadmisible.',
  plazo: null,
  urgencia: 'sin_plazo',
  ...over,
});

const bandeja = (items: Pendiente[]): Bandeja => ({
  items,
  resumen: { total: items.length, atrasados: 0, porVencer: 0 },
});

beforeEach(() => {
  vi.mocked(getWorkQueue).mockReset();
});

describe('bandeja · desafíos por revisar de otra organización (0081)', () => {
  it('el pendiente ajeno dice quién lo presenta y enlaza a su ficha', async () => {
    vi.mocked(getWorkQueue).mockResolvedValue(
      bandeja([pendiente({ organizacion: 'Agrícola Las Vegas Ltda.' })]),
    );
    render(<WorkQueue />);
    const item = (await screen.findByRole('link', { name: 'Frío en poscosecha' })).closest('li')!;
    expect(within(item).getByText('Agrícola Las Vegas Ltda.').parentElement?.textContent).toBe(
      'Presentado por Agrícola Las Vegas Ltda.',
    );
    expect(within(item).getByRole('link').getAttribute('href')).toBe('/challenges/ch-1');
    expect(within(item).getByText(/Revisar la admisibilidad de este desafío/)).toBeDefined();
  });

  it('el otro lado: un pendiente propio no dice «Presentado por»', async () => {
    vi.mocked(getWorkQueue).mockResolvedValue(
      bandeja([
        pendiente({ id: 'ch-2', titulo: 'Riego tecnificado', organizacion: null }),
        pendiente({ id: 'p-1', tipo: 'project', titulo: 'Proyecto de riego' }),
      ]),
    );
    const { container } = render(<WorkQueue />);
    await screen.findByRole('link', { name: 'Riego tecnificado' });
    expect(container.textContent).not.toContain('Presentado por');
  });

  it('pasa axe con un pendiente ajeno', async () => {
    vi.mocked(getWorkQueue).mockResolvedValue(
      bandeja([pendiente({ organizacion: 'Agrícola Las Vegas Ltda.' })]),
    );
    const { container } = render(<WorkQueue />);
    await screen.findByRole('link', { name: 'Frío en poscosecha' });
    expect(await axe(container)).toHaveNoViolations();
  });

  it('pluraliza correctamente el resumen y no usa «(s)» (#345)', async () => {
    vi.mocked(getWorkQueue).mockResolvedValue({
      items: [
        pendiente({ id: 'ch-1' }),
        pendiente({ id: 'ch-2', titulo: 'Segundo desafío' }),
      ],
      resumen: { total: 2, atrasados: 1, porVencer: 0 },
    });
    const { container } = render(<WorkQueue />);
    await screen.findByRole('link', { name: 'Segundo desafío' });
    expect(container.textContent).toContain('2 pendientes · 1 atrasado · 0 por vencer');
    expect(container.textContent).not.toContain('pendiente(s)');
    expect(container.textContent).not.toContain('atrasado(s)');
  });

  it('singulariza correctamente cuando hay 1 pendiente y 0 atrasados', async () => {
    vi.mocked(getWorkQueue).mockResolvedValue({
      items: [pendiente({ id: 'ch-1' })],
      resumen: { total: 1, atrasados: 0, porVencer: 0 },
    });
    const { container } = render(<WorkQueue />);
    await screen.findByRole('link', { name: 'Frío en poscosecha' });
    expect(container.textContent).toContain('1 pendiente · 0 atrasados · 0 por vencer');
  });
});

describe('bandeja · invitaciones a colaborar recibidas (0089, #343)', () => {
  const invitacion = (over: Partial<Pendiente> = {}): Pendiente =>
    pendiente({
      tipo: 'collaboration_invitation',
      id: 'inv-1',
      titulo: 'Riego tecnificado en berries',
      estado: 'enviada',
      siguienteAccion:
        'Responder la invitación de Agrícola Las Vegas Ltda. a colaborar en este desafío: aceptarla o rechazarla antes de que venza el plazo.',
      plazo: '2026-10-20',
      urgencia: 'por_vencer',
      organizacion: 'Agrícola Las Vegas Ltda.',
      desafioId: 'ch-77',
      ...over,
    });

  it('dice qué es, el desafío, quién invita y hasta cuándo, y enlaza a la ficha del DESAFÍO', async () => {
    vi.mocked(getWorkQueue).mockResolvedValue(bandeja([invitacion()]));
    render(<WorkQueue />);
    const enlace = await screen.findByRole('link', { name: 'Riego tecnificado en berries' });
    const item = enlace.closest('li')!;

    // La ficha es la del desafío: el id del pendiente es el de la invitación.
    expect(enlace.getAttribute('href')).toBe('/challenges/ch-77');
    expect(within(item).getByText('Invitación a colaborar')).toBeDefined();
    expect(within(item).getByText('Agrícola Las Vegas Ltda.').parentElement?.textContent).toBe(
      'Te invita Agrícola Las Vegas Ltda.',
    );
    // El plazo, escrito para leerse y como plazo de la RESPUESTA (H-02). La
    // fecha de máquina va sólo en `dateTime`, no en el texto.
    const plazo = item.querySelector('time')!;
    expect(plazo.getAttribute('datetime')).toBe('2026-10-20');
    expect(plazo.parentElement?.textContent).toBe('Responder hasta el 20 de octubre de 2026');
    expect(item.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    // La urgencia, escrita.
    expect(within(item).getByText('Por vencer')).toBeDefined();
    expect(within(item).getByText(/Responder la invitación de Agrícola Las Vegas Ltda\./)).toBeDefined();
  });

  it('el otro lado: un desafío por revisar sigue diciendo «Presentado por» y «Plazo:»', async () => {
    vi.mocked(getWorkQueue).mockResolvedValue(
      bandeja([pendiente({ organizacion: 'Agrícola Las Vegas Ltda.', plazo: '2026-11-01' })]),
    );
    render(<WorkQueue />);
    const item = (await screen.findByRole('link', { name: 'Frío en poscosecha' })).closest('li')!;
    expect(item.textContent).toContain('Presentado por Agrícola Las Vegas Ltda.');
    // Los demás pendientes también: la bandeja no enseña dos formatos de fecha.
    expect(item.textContent).toContain('Plazo: 1 de noviembre de 2026');
    expect(item.querySelector('time')!.getAttribute('datetime')).toBe('2026-11-01');
    expect(item.textContent).not.toContain('Te invita');
  });

  it('un plazo que no es un día se pinta tal cual: ni se inventa una fecha ni se deja en blanco', async () => {
    vi.mocked(getWorkQueue).mockResolvedValue(bandeja([invitacion({ plazo: '2026-02-31' })]));
    render(<WorkQueue />);
    const item = (await screen.findByRole('link', { name: 'Riego tecnificado en berries' })).closest('li')!;
    // El 31 de febrero no existe: no se pinta «3 de marzo».
    expect(item.textContent).toContain('Responder hasta el 2026-02-31');
    expect(item.textContent).not.toMatch(/marzo/);
  });

  it('sin `desafioId` no inventa una ruta con el id de la invitación', async () => {
    vi.mocked(getWorkQueue).mockResolvedValue(bandeja([invitacion({ desafioId: undefined })]));
    render(<WorkQueue />);
    expect(await screen.findByText('Riego tecnificado en berries')).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Riego tecnificado en berries' })).toBeNull();
  });

  it('pasa axe con una invitación recibida', async () => {
    vi.mocked(getWorkQueue).mockResolvedValue(bandeja([invitacion()]));
    const { container } = render(<WorkQueue />);
    await screen.findByRole('link', { name: 'Riego tecnificado en berries' });
    expect(await axe(container)).toHaveNoViolations();
  });

  it('se llega con el teclado: el título es un enlace de verdad, y lo primero tabulable del pendiente', async () => {
    const user = userEvent.setup();
    vi.mocked(getWorkQueue).mockResolvedValue(
      bandeja([invitacion(), pendiente({ id: 'ch-9', titulo: 'Un desafío propio' })]),
    );
    render(<WorkQueue />);
    const enlace = await screen.findByRole('link', { name: 'Riego tecnificado en berries' });
    // Un <a href>: se abre en otra pestaña y se copia. Y nada del pendiente
    // se hace enfocable a mano con `tabindex`. (Que no haya un `onClick` sobre
    // la fila no se puede afirmar desde el DOM: React no escribe ese atributo.)
    expect(enlace.tagName).toBe('A');
    expect(enlace.getAttribute('href')).toBe('/challenges/ch-77');
    expect(enlace.closest('li')!.querySelector('[tabindex]')).toBeNull();

    await user.tab();
    expect(document.activeElement).toBe(enlace);
    // El orden de tabulación es el de la lista.
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Un desafío propio' }));
  });

  it('el nombre accesible del enlace es el título del desafío, sin el resto del pendiente', async () => {
    vi.mocked(getWorkQueue).mockResolvedValue(bandeja([invitacion()]));
    render(<WorkQueue />);
    const enlace = await screen.findByRole('link', { name: 'Riego tecnificado en berries' });
    expect(enlace.textContent).toBe('Riego tecnificado en berries');
  });
});
