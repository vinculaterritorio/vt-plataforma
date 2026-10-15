/**
 * #314 G3 (I-31, concilio del 15-10-2026) — lecciones aprendidas dentro del
 * activo en `/knowledge`.
 *
 * Se fija: sólo en los activos propios; el aviso de no escribir datos
 * personales está antes del campo y atado a él; dice que no se corrige y quién
 * la ve; respeta los mínimos y topes del contrato; y se opera con teclado.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { MAX_APRENDIZAJE, MAX_CONTEXTO_APRENDIZAJE, MIN_APRENDIZAJE } from '@vt/contracts';
import { KnowledgeRepository } from './KnowledgeRepository';
import { listAssets, listLessons, recordLesson } from '@/services/knowledge';

expect.extend(toHaveNoViolations);

vi.mock('@/services/knowledge', () => ({
  listAssets: vi.fn(),
  createAsset: vi.fn(),
  publishAsset: vi.fn(),
  retireAsset: vi.fn(),
  listLessons: vi.fn(),
  recordLesson: vi.fn(),
}));

const MI_ORG = 'org-A';
const activo = (over: Record<string, unknown> = {}) => ({
  id: 'k-1',
  organizationId: MI_ORG,
  organizationName: 'Universidad Adventista de Chile',
  kind: 'informe',
  title: 'Cadena de frío en packing',
  summary: null,
  visibility: 'ecosistema',
  status: 'publicado',
  topics: [],
  sourceType: null,
  sourceId: null,
  sourceNote: null,
  publishedAt: '2026-09-02T00:00:00.000Z',
  publishedBy: null,
  publicationRationale: 'Lo autorizó la dirección tras revisar el anexo.',
  retiredAt: null,
  retiredReason: null,
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
  ...over,
});

const LECCION = {
  id: 'l-1',
  assetId: 'k-1',
  statement: 'Medir la temperatura al recibir cambia el resultado.',
  context: 'Temporada 2026',
  recordedAt: '2026-09-03T12:00:00.000Z',
};

beforeEach(() => {
  vi.mocked(listAssets).mockReset();
  vi.mocked(listLessons).mockReset();
  vi.mocked(recordLesson).mockReset();
  vi.mocked(listAssets).mockResolvedValue({ activos: [activo() as never], total: 1 });
  vi.mocked(listLessons).mockResolvedValue([LECCION]);
  vi.mocked(recordLesson).mockResolvedValue({ ...LECCION, id: 'l-2' });
});

const abrir = async (user: ReturnType<typeof userEvent.setup>) => {
  render(<KnowledgeRepository organizationId={MI_ORG} />);
  await user.click(await screen.findByRole('button', { name: 'Lecciones' }));
  return screen.findByRole('region', { name: /Lecciones aprendidas de/ });
};

describe('#314 G3 · lecciones dentro del activo', () => {
  it('en un activo ajeno no se ofrecen: la base no deja verlas', async () => {
    vi.mocked(listAssets).mockResolvedValue({
      activos: [activo({ id: 'ajeno', organizationId: 'org-Z' }) as never],
      total: 1,
    });
    render(<KnowledgeRepository organizationId={MI_ORG} />);
    const fila = await screen.findByTestId('k-ajeno');
    expect(within(fila).queryByRole('button', { name: /Lecciones/ })).toBeNull();
    expect(listLessons).not.toHaveBeenCalled();
  });

  it('lista las del activo y dice el aviso de datos personales, que no se corrige y quién la ve', async () => {
    const user = userEvent.setup();
    const panel = await abrir(user);
    expect(await within(panel).findByText(LECCION.statement)).toBeTruthy();
    expect(within(panel).getByText(/Temporada 2026/)).toBeTruthy();
    const aviso = within(panel).getByText(/No escribas datos personales/).closest('p')!;
    expect(aviso.textContent).toContain('Una vez registrada no se corrige: se añade otra.');
    expect(aviso.textContent).toContain('La ve sólo tu organización, aunque el activo esté publicado.');

    // El aviso va atado al campo: quien llega con lector de pantalla lo oye antes de escribir.
    const campo = within(panel).getByLabelText(/^Qué se aprendió/);
    expect(campo.getAttribute('aria-describedby')).toContain(aviso.id);
    expect(screen.getByRole('button', { name: 'Ocultar lecciones' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('por debajo del mínimo no deja registrar; con texto válido llama al API y recarga', async () => {
    const user = userEvent.setup();
    const panel = await abrir(user);
    const boton = within(panel).getByRole('button', { name: 'Registrar lección' }) as HTMLButtonElement;
    const campo = within(panel).getByLabelText(/^Qué se aprendió/);

    await user.type(campo, 'x'.repeat(MIN_APRENDIZAJE - 1));
    expect(boton.disabled).toBe(true);
    await user.type(campo, 'x');
    expect(boton.disabled).toBe(false);

    await user.type(within(panel).getByLabelText(/^Contexto/), 'Planta de Chillán');
    await user.click(boton);
    await waitFor(() =>
      expect(recordLesson).toHaveBeenCalledWith('k-1', {
        statement: 'x'.repeat(MIN_APRENDIZAJE),
        context: 'Planta de Chillán',
      }),
    );
    expect(await within(panel).findByText(/Lección registrada/)).toBeTruthy();
    expect(listLessons).toHaveBeenCalledTimes(2);
    // CONTRA O4: el foco no cae en BODY; vuelve al campo, vacío y listo.
    await waitFor(() => expect(document.activeElement).toBe(within(panel).getByLabelText(/^Qué se aprendió/)));
    expect(document.activeElement).not.toBe(document.body);
  });

  it('los campos llevan el tope del contrato', async () => {
    const user = userEvent.setup();
    const panel = await abrir(user);
    expect(within(panel).getByLabelText(/^Qué se aprendió/).getAttribute('maxlength')).toBe(
      String(MAX_APRENDIZAJE),
    );
    expect(within(panel).getByLabelText(/^Contexto/).getAttribute('maxlength')).toBe(
      String(MAX_CONTEXTO_APRENDIZAJE),
    );
  });

  it('si el API lo rechaza, dice el motivo y conserva lo escrito', async () => {
    vi.mocked(recordLesson).mockRejectedValueOnce(new Error('El enunciado trae etiquetas HTML.'));
    const user = userEvent.setup();
    const panel = await abrir(user);
    const campo = within(panel).getByLabelText(/^Qué se aprendió/) as HTMLTextAreaElement;
    await user.type(campo, 'Una lección suficientemente larga.');
    await user.click(within(panel).getByRole('button', { name: 'Registrar lección' }));
    const alerta = await within(panel).findByRole('alert');
    expect(alerta.textContent).toContain('etiquetas HTML');
    expect(campo.value).toBe('Una lección suficientemente larga.');
    // CONTRA O4: el foco va a la alerta, no a BODY.
    await waitFor(() => expect(document.activeElement).toBe(alerta));
  });

  it('se opera con teclado: Enter abre, Tab recorre campo, contexto y botón en orden', async () => {
    const user = userEvent.setup();
    render(<KnowledgeRepository organizationId={MI_ORG} />);
    const abrirBoton = await screen.findByRole('button', { name: 'Lecciones' });
    abrirBoton.focus();
    await user.keyboard('{Enter}');
    const panel = await screen.findByRole('region', { name: /Lecciones aprendidas de/ });
    const campo = await within(panel).findByLabelText(/^Qué se aprendió/);
    campo.focus();
    await user.keyboard('Una lección escrita sólo con teclado.');
    await user.tab();
    expect(document.activeElement).toBe(within(panel).getByLabelText(/^Contexto/));
    await user.tab();
    expect(document.activeElement).toBe(within(panel).getByRole('button', { name: 'Registrar lección' }));
    await user.keyboard('{Enter}');
    await waitFor(() => expect(recordLesson).toHaveBeenCalledTimes(1));
  });

  it('sin violaciones de axe con el panel abierto', async () => {
    const user = userEvent.setup();
    const { container } = render(<KnowledgeRepository organizationId={MI_ORG} />);
    await user.click(await screen.findByRole('button', { name: 'Lecciones' }));
    await screen.findByText(LECCION.statement);
    expect(await axe(container)).toHaveNoViolations();
  });
});
