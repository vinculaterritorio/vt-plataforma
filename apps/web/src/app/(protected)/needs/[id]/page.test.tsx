/**
 * La ficha de una necesidad como UN flujo: paso 1 (formulario), paso 2
 * (asistente), paso 3 (conversión). Rediseño del 01-10-2026.
 *
 * Cada prueba mide algo que cambia para la persona, y sale del diagnóstico
 * medido ese día: quien escribe la necesidad no veía el asistente; el botón y su
 * resultado estaban en sitios distintos; había 9 cuadros de texto; las
 * sugerencias se perdían al recargar; y los antecedentes que faltan se pintaban
 * como tarjetas editables.
 *
 * Conserva las dos pruebas de #219: cuando el servidor rechaza un campo, el
 * aviso recibe el foco y SÓLO ese campo queda `aria-invalid`.
 *
 * Ninguna prueba llama a un proveedor de IA: `@/services/needs` está doblado.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import NeedDetailPage from './page';
import {
  applySuggestion,
  getNeed,
  getNeedSuggestions,
  requestAiSuggestions,
  updateNeed,
} from '@/services/needs';
import { attachNeedDocument, listNeedDocuments } from '@/services/documents';
import { getAuditLog } from '@/services/audit';
import { listChallenges } from '@/services/challenges';

expect.extend(toHaveNoViolations);

const sesion = vi.hoisted(() => ({ role: 'representante_empresarial' }));

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'need-219' }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/services/needs', () => ({
  getNeed: vi.fn(),
  updateNeed: vi.fn(),
  applySuggestion: vi.fn(),
  convertNeedToChallenge: vi.fn(),
  requestAiSuggestions: vi.fn(),
  getNeedSuggestions: vi.fn(),
}));

vi.mock('@/services/audit', () => ({ getAuditLog: vi.fn(async () => []) }));
// Sólo se pregunta por los desafíos de una necesidad convertida: su estado
// decide si la Secretaría Técnica la lee.
vi.mock('@/services/challenges', () => ({ listChallenges: vi.fn(async () => []) }));
vi.mock('@/services/documents', () => ({
  attachNeedDocument: vi.fn(),
  downloadNeedDocument: vi.fn(),
  listNeedDocuments: vi.fn(async () => []),
}));

vi.mock('@/services/territorio', () => ({
  getRegiones: vi.fn(async () => [
    { codigo: '16', nombre: 'Ñuble', nombreCorto: 'Ñuble', orden: 10 },
  ]),
  getComunas: vi.fn(async () => [{ cut: '16301', nombre: 'San Carlos', region: '16' }]),
  getComunasParaCombobox: vi.fn(async () => [
    { cut: '16301', nombre: 'San Carlos', region: '16' },
    { cut: '16101', nombre: 'Chillán', region: '16' },
  ]),
}));

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: {
      activeContext: {
        organizationId: 'org-1',
        organizationName: 'Agrícola Las Vegas',
        role: sesion.role,
      },
      platformAdmin: false,
    },
  }),
}));

vi.mock('@/contexts/clave-de-contexto', () => ({ useClaveDeContexto: () => 'clave-1' }));

const necesidad = {
  id: 'need-219',
  title: 'Riego tecnificado',
  description: 'texto',
  originalText: 'texto',
  territory: 'San Carlos',
  status: 'draft',
  visibility: 'private',
  createdAt: '2026-09-29T00:00:00.000Z',
  updatedAt: '2026-09-29T00:00:00.000Z',
  // El contrato la declara obligatoria en `Need` (B-06): es lo que la ficha
  // tiene que devolver como `expectedVersion` al guardar (#316).
  version: 3,
  // #329: la ficha falla cerrado. Sólo `true` explícito la trata como propia;
  // sin el campo es sólo lectura (ver `page.propiedad.test.tsx`).
  ownedByActiveOrganization: true,
};

const REDACCION = 'Los productores de San Carlos pierden agua por riego tendido.';
const OBJETIVO = 'Reducir a la mitad el consumo de agua en dos temporadas.';

/** Las cuatro clases que entrega el asistente, tal como las manda el servidor. */
const sugerencias = [
  {
    suggestionId: 'sug-1',
    kind: 'Síntesis del problema',
    text: REDACCION,
    field: 'description',
    destino: { entidad: 'need', campo: 'description' },
    disposition: null,
  },
  {
    suggestionId: 'sug-2',
    kind: 'Objetivo esperado',
    text: OBJETIVO,
    field: null,
    destino: { entidad: 'challenge', campo: 'objective' },
    disposition: null,
  },
  {
    suggestionId: 'sug-3',
    kind: 'Antecedente faltante',
    text: 'No se indica cuántas hectáreas están afectadas.',
    field: null,
    destino: null,
    disposition: null,
  },
  {
    suggestionId: 'sug-4',
    kind: 'Capacidad potencialmente necesaria',
    text: 'Ingeniería hidráulica.',
    field: null,
    destino: null,
    disposition: null,
  },
];

const rechazo = (field: string) =>
  Object.assign(
    new Error(
      'El campo «territorio» trae etiquetas HTML o código (por ejemplo «<img», «<script» o «javascript:») y no se guardó nada. Escríbelo como texto, sin esas marcas, y vuelve a guardar.',
    ),
    { code: 'VT_VALIDATION_FAILED', status: 400, details: [{ field }] },
  );

beforeEach(() => {
  sesion.role = 'representante_empresarial';
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/needs/need-219');
  vi.mocked(getNeed).mockReset().mockResolvedValue(necesidad as never);
  vi.mocked(updateNeed).mockReset().mockResolvedValue(necesidad as never);
  vi.mocked(applySuggestion).mockReset().mockResolvedValue(necesidad as never);
  vi.mocked(requestAiSuggestions).mockReset().mockResolvedValue({ suggestions: [] });
  vi.mocked(getNeedSuggestions).mockReset().mockResolvedValue({ suggestions: [] });
  vi.mocked(listChallenges).mockReset().mockResolvedValue([]);
});

/** La ficha montada, con las cuatro sugerencias pendientes ya recuperadas. */
async function fichaConSugerencias() {
  vi.mocked(getNeedSuggestions).mockResolvedValue({ suggestions: sugerencias } as never);
  const vista = render(<NeedDetailPage />);
  await screen.findByRole('heading', { level: 3, name: 'Redacción propuesta' });
  return vista;
}

const pasoDelAsistente = () =>
  screen.getByRole('region', { name: /Paso 2\s+Revisa con el asistente/ });

describe('ficha de necesidad: rechazo del servidor por marcas HTML (#219)', () => {
  it('el aviso recibe el foco y SÓLO el campo rechazado queda aria-invalid', async () => {
    vi.mocked(updateNeed).mockRejectedValue(rechazo('territory'));
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));

    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain('no se guardó nada');
    await waitFor(() => expect(document.activeElement).toBe(aviso));

    expect(screen.getByLabelText('Comuna (opcional)').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Título').getAttribute('aria-invalid')).toBe('false');
  });

  it('un error sin campo no marca ninguno, pero el aviso igual recibe el foco', async () => {
    vi.mocked(updateNeed).mockRejectedValue(new Error('No se pudo guardar.'));
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    const aviso = await screen.findByRole('alert');
    await waitFor(() => expect(document.activeElement).toBe(aviso));
    expect(screen.getByLabelText('Comuna (opcional)').getAttribute('aria-invalid')).toBe('false');
  });
});

describe('paso 1 · el mismo formulario que al registrar', () => {
  it('usa los rótulos y controles de registrar: sin «Organización», sin «Territorio» libre, sin cuadro de texto original', async () => {
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    expect(screen.getByLabelText('Descripción')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Región (opcional)' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Comuna (opcional)' })).toBeTruthy();
    expect(screen.queryByLabelText('Organización')).toBeNull();
    expect(screen.queryByLabelText('Territorio')).toBeNull();
    expect(screen.queryByLabelText('Texto original')).toBeNull();
    expect(screen.queryByLabelText('Descripción (estructura)')).toBeNull();
  });

  it('precarga Región y Comuna desde el territorio guardado', async () => {
    render(<NeedDetailPage />);
    const comuna = await screen.findByRole('combobox', { name: 'Comuna (opcional)' });
    await waitFor(() => expect((comuna as HTMLInputElement).value).toBe('San Carlos'));
    expect(
      (screen.getByRole('combobox', { name: 'Región (opcional)' }) as HTMLInputElement).value,
    ).toBe('Ñuble');
  });

  it('un territorio que no es una comuna del catálogo se dice y se conserva al guardar', async () => {
    vi.mocked(getNeed).mockResolvedValue({ ...necesidad, territory: 'Valle del Itata' } as never);
    render(<NeedDetailPage />);
    expect(await screen.findByText(/Territorio guardado: «Valle del Itata»/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(updateNeed).toHaveBeenCalled());
    expect(vi.mocked(updateNeed).mock.calls[0][1].territory).toBe('Valle del Itata');
    // Y sin código: a un texto que no es una comuna no se le inventa uno (#296).
    expect(vi.mocked(updateNeed).mock.calls[0][1]).not.toHaveProperty('communeCut');
  });

  it('#296 · una necesidad con código guarda el CÓDIGO, no el nombre', async () => {
    vi.mocked(getNeed).mockResolvedValue({ ...necesidad, communeCut: '16301' } as never);
    render(<NeedDetailPage />);
    const comuna = await screen.findByRole('combobox', { name: 'Comuna (opcional)' });
    await waitFor(() => expect((comuna as HTMLInputElement).value).toBe('San Carlos'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(updateNeed).toHaveBeenCalled());
    const cuerpo = vi.mocked(updateNeed).mock.calls[0][1];
    expect(cuerpo.communeCut).toBe('16301');
    expect(cuerpo).not.toHaveProperty('territory');
  });

  it('#296 · un texto antiguo que ES una comuna se guarda con su código: lo que se ve es lo que se guarda', async () => {
    // La necesidad del `beforeEach`: «San Carlos» como texto, sin `communeCut`.
    render(<NeedDetailPage />);
    expect(
      await screen.findByText(/«San Carlos» estaba escrito como texto libre y coincide con una comuna/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(updateNeed).toHaveBeenCalled());
    const cuerpo = vi.mocked(updateNeed).mock.calls[0][1];
    expect(cuerpo.communeCut).toBe('16301');
    expect(cuerpo).not.toHaveProperty('territory');
  });

  it('#296 · el rechazo del servidor a `communeCut` marca el campo Comuna', async () => {
    vi.mocked(getNeed).mockResolvedValue({ ...necesidad, communeCut: '16301' } as never);
    vi.mocked(updateNeed).mockRejectedValue(
      Object.assign(
        new Error(
          'La comuna elegida no está en el catálogo de comunas y no se guardó nada. Vuelve a elegir la comuna de la lista.',
        ),
        { code: 'VT_VALIDATION_FAILED', status: 400, details: [{ field: 'communeCut' }] },
      ),
    );
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain('Vuelve a elegir la comuna de la lista');
    expect(screen.getByLabelText('Comuna (opcional)').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Título').getAttribute('aria-invalid')).toBe('false');
  });

  it('el texto original no se ofrece si es igual a la descripción, y es un desplegable si difiere', async () => {
    const { unmount } = render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    expect(screen.queryByText('Ver el texto original')).toBeNull();
    unmount();

    vi.mocked(getNeed).mockResolvedValue({
      ...necesidad,
      description: 'Descripción ya trabajada.',
      originalText: 'lo que se escribió el primer día',
    } as never);
    render(<NeedDetailPage />);
    const resumen = await screen.findByText('Ver el texto original');
    expect(resumen.tagName).toBe('SUMMARY');
    expect((resumen.parentElement as HTMLDetailsElement).open).toBe(false);
    expect(resumen.parentElement?.textContent).toContain('lo que se escribió el primer día');
  });

  it('dice quién puede verlo: guardar no publica', async () => {
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    expect(
      screen.getByText(/Se guarda como borrador privado: sólo Agrícola Las Vegas lo ve/),
    ).toBeTruthy();
  });
});

describe('paso 2 · quién ve el asistente', () => {
  it('el representante empresarial, que es quien escribe la necesidad, lo ve', async () => {
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    expect(pasoDelAsistente()).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pedir revisión al asistente' })).toBeTruthy();
  });

  it('el gestor institucional también', async () => {
    sesion.role = 'gestor_institucional';
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    expect(screen.getByRole('button', { name: 'Pedir revisión al asistente' })).toBeTruthy();
  });

  it('un rol sin need.update no lo ve, ni se piden sus sugerencias', async () => {
    sesion.role = 'gestor_regional';
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    expect(screen.queryByRole('heading', { name: /Revisa con el asistente/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /asistente/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Guardar borrador' })).toBeNull();
    expect(getNeedSuggestions).not.toHaveBeenCalled();
  });

  it('una necesidad convertida no ofrece asistente ni conversión', async () => {
    vi.mocked(getNeed).mockResolvedValue({ ...necesidad, status: 'converted' } as never);
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    expect(screen.queryByRole('heading', { name: /Revisa con el asistente/ })).toBeNull();
    expect(screen.queryByRole('heading', { name: /Convierte en desafío/ })).toBeNull();
    expect(screen.getByLabelText('Título').hasAttribute('readonly')).toBe(true);
  });
});

describe('paso 2 · sugerencias', () => {
  it('al cargar recupera las vigentes y muestra SÓLO las pendientes', async () => {
    vi.mocked(getNeedSuggestions).mockResolvedValue({
      suggestions: [
        sugerencias[0],
        { ...sugerencias[2], disposition: 'discarded' },
        { ...sugerencias[3], disposition: 'applied' },
      ],
    } as never);
    render(<NeedDetailPage />);
    await screen.findByRole('heading', { level: 3, name: 'Redacción propuesta' });
    expect(getNeedSuggestions).toHaveBeenCalledWith('need-219');
    expect(screen.getByText(REDACCION)).toBeTruthy();
    expect(screen.queryByText('No se indica cuántas hectáreas están afectadas.')).toBeNull();
    expect(screen.queryByText('Ingeniería hidráulica.')).toBeNull();
    // No hubo que pedir nada para verlas.
    expect(requestAiSuggestions).not.toHaveBeenCalled();
  });

  it('si la ruta de recuperación falla, la ficha sigue y se puede pedir', async () => {
    vi.mocked(getNeedSuggestions).mockRejectedValue(new Error('404'));
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Pedir revisión al asistente' })).toBeTruthy();
  });

  it('el botón de pedir y su resultado están en el mismo paso, y el paso va antes de convertir', async () => {
    vi.mocked(requestAiSuggestions).mockResolvedValue({ suggestions: sugerencias } as never);
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    const paso = pasoDelAsistente();
    fireEvent.click(within(paso).getByRole('button', { name: 'Pedir revisión al asistente' }));
    await within(paso).findByRole('heading', { level: 3, name: 'Redacción propuesta' });
    expect(within(paso).getByText(REDACCION)).toBeTruthy();
    expect(within(paso).getByRole('status').textContent).toContain('4 sugerencias');

    const encabezados = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(encabezados).toEqual([
      'Paso 1 Cuenta la necesidad',
      'Paso 2 Revisa con el asistente',
      'Paso 3 Convierte en desafío',
      'Historial',
      'Información',
    ]);
  });

  it('pedir con cambios sin guardar guarda antes: el asistente lee lo guardado', async () => {
    const orden: string[] = [];
    vi.mocked(updateNeed).mockImplementation(async () => {
      orden.push('guardar');
      return necesidad as never;
    });
    vi.mocked(requestAiSuggestions).mockImplementation(async () => {
      orden.push('pedir');
      return { suggestions: [] };
    });
    render(<NeedDetailPage />);
    fireEvent.change(await screen.findByLabelText('Descripción'), {
      target: { value: 'texto nuevo sin guardar' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Pedir revisión al asistente' }));
    await waitFor(() => expect(orden).toEqual(['guardar', 'pedir']));
    expect(vi.mocked(updateNeed).mock.calls[0][1].description).toBe('texto nuevo sin guardar');
  });

  it('«Aplicar» cambia la descripción del paso 1 a la vista y lo anuncia', async () => {
    await fichaConSugerencias();
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    await waitFor(() =>
      expect(applySuggestion).toHaveBeenCalledWith('need-219', 'sug-1', REDACCION, 'applied'),
    );
    await waitFor(() =>
      expect((screen.getByLabelText('Descripción') as HTMLTextAreaElement).value).toBe(REDACCION),
    );
    expect(within(pasoDelAsistente()).getByRole('status').textContent).toMatch(
      /Sugerencia aplicada: cambió la descripción del paso 1/,
    );
    expect(screen.queryByRole('heading', { name: 'Redacción propuesta' })).toBeNull();
  });

  it('aplicar no se lleva lo que había a medio escribir en otro campo', async () => {
    await fichaConSugerencias();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Título a medias' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    await waitFor(() =>
      expect((screen.getByLabelText('Descripción') as HTMLTextAreaElement).value).toBe(REDACCION),
    );
    expect((screen.getByLabelText('Título') as HTMLInputElement).value).toBe('Título a medias');
  });

  it('«Editar antes de aplicar» abre el único cuadro de edición y manda el texto EDITADO', async () => {
    await fichaConSugerencias();
    expect(screen.queryByLabelText('Tu edición de la propuesta')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Editar antes de aplicar' }));
    const editor = screen.getByLabelText('Tu edición de la propuesta') as HTMLTextAreaElement;
    expect(editor.value).toBe(REDACCION);
    const editado = `${REDACCION} Son 40 hectáreas.`;
    fireEvent.change(editor, { target: { value: editado } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar con mi edición' }));
    await waitFor(() =>
      expect(applySuggestion).toHaveBeenCalledWith('need-219', 'sug-1', editado, 'applied_edited'),
    );
    await waitFor(() =>
      expect((screen.getByLabelText('Descripción') as HTMLTextAreaElement).value).toBe(editado),
    );
    expect(within(pasoDelAsistente()).getByRole('status').textContent).toMatch(
      /aplicada con tu edición/,
    );
  });

  it('lo actual y lo propuesto se distinguen con texto, no sólo con color', async () => {
    await fichaConSugerencias();
    const bloque = screen.getByRole('article', { name: 'Redacción propuesta' });
    expect(within(bloque).getByText('Tu descripción actual')).toBeTruthy();
    expect(within(bloque).getByText('Propuesta del asistente')).toBeTruthy();
    expect(within(bloque).getByText('texto')).toBeTruthy();
  });

  it('los antecedentes que faltan son una LISTA sin cuadros de texto', async () => {
    await fichaConSugerencias();
    const grupo = screen.getByRole('group', { name: 'Te falta precisar' });
    expect(within(grupo).getByRole('list')).toBeTruthy();
    expect(within(grupo).getAllByRole('listitem')).toHaveLength(1);
    expect(within(grupo).queryByRole('textbox')).toBeNull();

    const capacidades = screen.getByRole('group', { name: 'Capacidades que podrían hacer falta' });
    expect(within(capacidades).getAllByRole('listitem')).toHaveLength(1);
    expect(within(capacidades).queryByRole('textbox')).toBeNull();
  });

  it('descartar un antecedente lo quita y registra `discarded`', async () => {
    await fichaConSugerencias();
    const grupo = screen.getByRole('group', { name: 'Te falta precisar' });
    fireEvent.click(within(grupo).getByRole('button', { name: /^Ya lo tengo/ }));
    await waitFor(() =>
      expect(applySuggestion).toHaveBeenCalledWith(
        'need-219',
        'sug-3',
        'No se indica cuántas hectáreas están afectadas.',
        'discarded',
      ),
    );
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Te falta precisar' })).toBeNull(),
    );
    // Y las demás siguen ahí.
    expect(screen.getByText(REDACCION)).toBeTruthy();
  });

  it('el objetivo no se guarda en la necesidad: viaja al paso 3, editado', async () => {
    await fichaConSugerencias();
    const objetivo = screen.getByLabelText('Objetivo propuesto (puedes editarlo)');
    const editado = `${OBJETIVO} Medido por caudal.`;
    fireEvent.change(objetivo, { target: { value: editado } });
    fireEvent.click(screen.getByRole('button', { name: 'Usar en el desafío' }));
    expect(applySuggestion).not.toHaveBeenCalled();
    expect(updateNeed).not.toHaveBeenCalled();
    // El paso 3 se abre solo y trae el objetivo.
    fireEvent.click(await screen.findByRole('button', { name: 'Paso 2 de 4: Objetivo' }));
    expect((screen.getByLabelText('Objetivo') as HTMLTextAreaElement).value).toBe(editado);
  });

  it('el paso 3 tiene cuatro pasos con campo; territorio y privacidad se leen en la revisión', async () => {
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    fireEvent.click(screen.getByRole('button', { name: 'Empezar la conversión' }));
    expect(screen.getByRole('button', { name: 'Paso 1 de 4: Problema' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Paso 4 de 4: Revisión' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Actores|Territorio|Confidencialidad/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Paso 4 de 4: Revisión' }));
    const revision = screen.getByText('Privado · no publicado').closest('dl');
    expect(revision?.textContent).toContain('San Carlos');
    expect(revision?.textContent).toContain('Agrícola Las Vegas');
    expect(revision?.textContent).toContain('Privado · no publicado');
  });

  it('con el proveedor caído se dice lo que manda el servidor y se puede seguir guardando', async () => {
    const mensaje =
      'La asistencia de IA no está disponible ahora. Puedes seguir trabajando y guardar con normalidad.';
    vi.mocked(requestAiSuggestions).mockRejectedValue(
      Object.assign(new Error(mensaje), { code: 'VT_AI_PROVIDER_UNAVAILABLE', status: 503 }),
    );
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    fireEvent.click(screen.getByRole('button', { name: 'Pedir revisión al asistente' }));
    expect(await screen.findByText(mensaje)).toBeTruthy();
    // No es un error que interrumpa: no hay `alert`.
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.change(screen.getByLabelText('Descripción'), { target: { value: 'sigo escribiendo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(updateNeed).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Borrador guardado/)).toBeTruthy();
  });

  it('mientras pide, el paso queda aria-busy y lo dice', async () => {
    let soltar: (_v: { suggestions: never[] }) => void = () => {};
    vi.mocked(requestAiSuggestions).mockReturnValue(
      new Promise((resolve) => {
        soltar = resolve;
      }) as never,
    );
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    fireEvent.click(screen.getByRole('button', { name: 'Pedir revisión al asistente' }));
    await waitFor(() => expect(pasoDelAsistente().getAttribute('aria-busy')).toBe('true'));
    expect(within(pasoDelAsistente()).getByRole('status').textContent).toMatch(/está leyendo/);
    soltar({ suggestions: [] });
    await waitFor(() => expect(pasoDelAsistente().getAttribute('aria-busy')).toBe('false'));
  });

  it('cuando ya se dispuso de todas, lo dice y ofrece una nueva revisión', async () => {
    vi.mocked(getNeedSuggestions).mockResolvedValue({
      suggestions: [{ ...sugerencias[0], disposition: 'applied' }],
    } as never);
    render(<NeedDetailPage />);
    expect(await screen.findByText(/No quedan sugerencias por revisar/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pedir una nueva revisión' })).toBeTruthy();
  });

  it('llegar con ?asistente=1 pide la revisión sola, una vez, y limpia la URL', async () => {
    window.history.replaceState(null, '', '/needs/need-219?asistente=1');
    vi.mocked(requestAiSuggestions).mockResolvedValue({ suggestions: sugerencias } as never);
    render(<NeedDetailPage />);
    await screen.findByRole('heading', { level: 3, name: 'Redacción propuesta' });
    expect(requestAiSuggestions).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe('');
  });
});

describe('medida del rediseño: cuadros de texto y botones', () => {
  it('con las cuatro sugerencias a la vista hay 3 cuadros de texto; 4 sólo si se pidió editar', async () => {
    await fichaConSugerencias();
    const cuadros = () => screen.getAllByRole('textbox').map((c) => c.id);
    expect(cuadros()).toEqual(['need-title', 'need-description', 'objetivo-sug-2']);

    fireEvent.click(screen.getByRole('button', { name: 'Editar antes de aplicar' }));
    expect(cuadros()).toEqual(['need-title', 'need-description', 'edit-sug-1', 'objetivo-sug-2']);
    expect(cuadros().length).toBeLessThanOrEqual(4);

    // Lo que NO son cuadros de texto libre: los dos selectores de territorio.
    expect(screen.getAllByRole('combobox')).toHaveLength(2);
  });

  it('con las cuatro sugerencias a la vista hay 11 botones (eran 19)', async () => {
    await fichaConSugerencias();
    const botones = screen.getAllByRole('button').map((b) => b.textContent);
    expect(botones).toEqual([
      'Quitar el territorio',
      'Guardar borrador',
      'Pedir una nueva revisión',
      'Aplicar',
      'Editar antes de aplicar',
      'Descartar',
      'Ya lo tengo',
      'Descartar',
      'Usar en el desafío',
      'Descartar',
      'Empezar la conversión',
    ]);
  });
});

describe('accesibilidad', () => {
  it('axe sin violaciones con las cuatro sugerencias a la vista', async () => {
    const { container } = await fichaConSugerencias();
    await waitFor(() =>
      expect(
        (screen.getByRole('combobox', { name: 'Comuna (opcional)' }) as HTMLInputElement).value,
      ).toBe('San Carlos'),
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('axe sin violaciones con el editor abierto y el aviso de proveedor caído', async () => {
    vi.mocked(requestAiSuggestions).mockRejectedValue(
      Object.assign(new Error('La asistencia de IA no está disponible ahora.'), { status: 503 }),
    );
    const { container } = await fichaConSugerencias();
    fireEvent.click(screen.getByRole('button', { name: 'Editar antes de aplicar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pedir una nueva revisión' }));
    await screen.findByText('La asistencia de IA no está disponible ahora.');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('el orden de tabulación es el orden visual: paso 1, paso 2, paso 3', async () => {
    const usuario = userEvent.setup();
    await fichaConSugerencias();
    await waitFor(() =>
      expect(
        (screen.getByRole('combobox', { name: 'Comuna (opcional)' }) as HTMLInputElement).value,
      ).toBe('San Carlos'),
    );
    const recorrido: string[] = [];
    for (let i = 0; i < 30; i += 1) {
      await usuario.tab();
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) break;
      // El texto VISIBLE del control (o su etiqueta), que es lo que ve quien tabula.
      const nombre =
        (el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent : null) ||
        el.textContent ||
        el.getAttribute('aria-label') ||
        '';
      recorrido.push(nombre.trim());
      if (nombre.trim() === 'Empezar la conversión') break;
    }
    const posicion = (nombre: string) => {
      const i = recorrido.findIndex((r) => r.startsWith(nombre));
      expect(i, `«${nombre}» no recibió el foco. Recorrido: ${recorrido.join(' → ')}`).toBeGreaterThanOrEqual(0);
      return i;
    };
    const esperado = [
      'Título',
      'Descripción',
      'Región (opcional)',
      'Comuna (opcional)',
      'Guardar borrador',
      'Pedir una nueva revisión',
      'Aplicar',
      'Editar antes de aplicar',
      'Ya lo tengo',
      'Objetivo propuesto',
      'Usar en el desafío',
      'Empezar la conversión',
    ].map(posicion);
    expect(esperado).toEqual([...esperado].sort((a, b) => a - b));
  });

  it('con teclado: Enter sobre «Editar antes de aplicar» abre el editor y Enter sobre «Aplicar con mi edición» aplica', async () => {
    const usuario = userEvent.setup();
    await fichaConSugerencias();
    screen.getByRole('button', { name: 'Editar antes de aplicar' }).focus();
    await usuario.keyboard('{Enter}');
    const editor = screen.getByLabelText('Tu edición de la propuesta');
    await usuario.click(editor);
    await usuario.keyboard(' Fin.');
    await usuario.tab();
    expect(document.activeElement?.textContent).toBe('Aplicar con mi edición');
    await usuario.keyboard('{Enter}');
    await waitFor(() =>
      expect(applySuggestion).toHaveBeenCalledWith(
        'need-219',
        'sug-1',
        `${REDACCION} Fin.`,
        'applied_edited',
      ),
    );
  });
});

describe('#310 · documentos de la necesidad: un fallo no es «no hay»', () => {
  const SIN_DOCUMENTOS = /No hay documentos adjuntos todavía/;
  const FALLO = /No se pudieron cargar los documentos adjuntos/;

  it('si la consulta FALLA no dice «no hay documentos adjuntos»', async () => {
    vi.mocked(listNeedDocuments).mockRejectedValueOnce(new Error('caído'));
    const { container } = render(<NeedDetailPage />);
    expect(await screen.findByText(FALLO)).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(SIN_DOCUMENTOS);
    // El borrador se sigue pudiendo trabajar: es un dato de apoyo.
    expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeDefined();
  });

  it('si responde vacía sí lo dice', async () => {
    const { container } = render(<NeedDetailPage />);
    expect(await screen.findByText(SIN_DOCUMENTOS)).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(FALLO);
  });

  it('reintentar pide sólo los documentos: no relee la necesidad ni pisa lo escrito', async () => {
    vi.mocked(listNeedDocuments).mockRejectedValueOnce(new Error('caído'));
    render(<NeedDetailPage />);
    const nota = await screen.findByText(FALLO);
    const titulo = screen.getByLabelText('Título') as HTMLInputElement;
    fireEvent.change(titulo, { target: { value: 'Riego tecnificado, a medio escribir' } });
    const lecturas = vi.mocked(getNeed).mock.calls.length;

    fireEvent.click(
      nota.closest('[data-fallo-de-carga]')!.querySelector('button') as HTMLButtonElement,
    );
    expect(await screen.findByText(SIN_DOCUMENTOS)).toBeDefined();
    expect(vi.mocked(getNeed).mock.calls.length).toBe(lecturas);
    expect(titulo.value).toBe('Riego tecnificado, a medio escribir');
  });

  it('la carga de la ficha es una región de estado', () => {
    vi.mocked(getNeed).mockReturnValueOnce(new Promise(() => {}));
    render(<NeedDetailPage />);
    expect(screen.getByRole('status').textContent).toBe('Cargando detalle…');
  });
});

describe('paso 3 · lo escrito en la conversión se mantiene', () => {
  it('recargar a mitad de la conversión no pierde el objetivo', async () => {
    const primera = render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    fireEvent.click(screen.getByRole('button', { name: 'Empezar la conversión' }));
    fireEvent.click(screen.getByRole('button', { name: 'Paso 2 de 4: Objetivo' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Objetivo' }), {
      target: { value: 'Bajar la merma de 12 % a 5 % en dos temporadas.' },
    });
    primera.unmount();

    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    fireEvent.click(screen.getByRole('button', { name: 'Empezar la conversión' }));
    fireEvent.click(screen.getByRole('button', { name: 'Paso 2 de 4: Objetivo' }));
    await waitFor(() =>
      expect((screen.getByRole('textbox', { name: 'Objetivo' }) as HTMLTextAreaElement).value).toBe(
        'Bajar la merma de 12 % a 5 % en dos temporadas.',
      ),
    );
  });

  it('la confirmación no nombra versiones internas del producto', async () => {
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    fireEvent.click(screen.getByRole('button', { name: 'Empezar la conversión' }));
    fireEvent.click(screen.getByRole('button', { name: 'Paso 4 de 4: Revisión' }));
    fireEvent.click(screen.getByRole('button', { name: 'Revisar y confirmar' }));
    const aviso = await screen.findByText(/Se crea un desafío en borrador/);
    expect(aviso.textContent).not.toMatch(/VS-01/);
    expect(aviso.textContent).toMatch(/se envía a revisión después, desde su ficha/);
  });
});

describe('adjuntos · la ficha dice CUÁL no subió y POR QUÉ', () => {
  it('llegando del alta con un adjunto rechazado: nombre y motivo, y el texto sí se guardó', async () => {
    window.sessionStorage.setItem(
      'vt:adjuntos-fallidos:need-219',
      JSON.stringify([
        { nombre: 'contrato firmado.pdf', motivo: 'Ese PDF lleva acciones automáticas dentro y no se admite.' },
      ]),
    );
    window.history.replaceState(null, '', '/needs/need-219?adjuntos=fallo');
    render(<NeedDetailPage />);
    expect(await screen.findByText('El borrador se guardó, pero un documento no se adjuntó')).toBeDefined();
    expect(screen.getByText('contrato firmado.pdf')).toBeDefined();
    expect(screen.getByText(/acciones automáticas/)).toBeDefined();
    expect(screen.getByText(/El texto de la necesidad sí quedó guardado/)).toBeDefined();
    // Se leyó una vez: recargar no repite el aviso.
    expect(window.sessionStorage.getItem('vt:adjuntos-fallidos:need-219')).toBeNull();
  });

  it('sin detalle guardado sigue avisando, con la frase general', async () => {
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/needs/need-219?adjuntos=fallo');
    render(<NeedDetailPage />);
    expect(
      await screen.findByText('El borrador se guardó, pero algún documento no se pudo adjuntar'),
    ).toBeDefined();
  });

  it('un rechazo no convive con el «Documento adjunto» del archivo anterior', async () => {
    // Medido en el navegador el 02-10-2026: tras subir un PDF y luego un archivo
    // que el servidor rechazaba, la pantalla mostraba el éxito y el fallo juntos.
    vi.mocked(attachNeedDocument)
      .mockResolvedValueOnce({} as never)
      .mockRejectedValueOnce(new Error('Ese PDF lleva acciones automáticas dentro y no se admite.'));
    render(<NeedDetailPage />);
    const selector = await screen.findByLabelText('Adjuntar archivo');
    fireEvent.change(selector, {
      target: { files: [new File(['%PDF-1.4'], 'ficha.pdf', { type: 'application/pdf' })] },
    });
    expect(await screen.findByText(/Documento adjunto\./)).toBeDefined();
    fireEvent.change(screen.getByLabelText('Adjuntar archivo'), {
      target: { files: [new File(['%PDF-1.4'], 'otro.pdf', { type: 'application/pdf' })] },
    });
    expect(await screen.findByText(/acciones automáticas/)).toBeDefined();
    expect(screen.queryByText(/Documento adjunto\./)).toBeNull();
  });
});

describe('#311 · el selector de archivo es del producto, no del navegador', () => {
  it('el rótulo es «Adjuntar archivo» y el input sigue en el árbol y con foco', async () => {
    render(<NeedDetailPage />);
    const entrada = (await screen.findByLabelText('Adjuntar archivo')) as HTMLInputElement;
    expect(entrada.type).toBe('file');
    // Sigue siendo enfocable: recortado, nunca `display:none` ni `hidden`.
    expect(entrada.hidden).toBe(false);
    expect(entrada.getAttribute('tabindex')).not.toBe('-1');
    entrada.focus();
    expect(document.activeElement).toBe(entrada);
    // Y el rótulo lo envuelve: `:focus-within` puede pintar el anillo en él.
    expect(entrada.closest('label')?.textContent).toBe('Adjuntar archivo');
  });
});

/**
 * El recorrido que se midió en el navegador el 02-10-2026: la empresa crea la
 * necesidad y el gestor de la universidad abre esa misma ficha.
 *
 * Mientras la empresa NO la convierta, la necesidad ajena es 404: la
 * universidad sólo lee la convertida (decisión del dueño del 02-10-2026). No la
 * estructura ni la autoriza. La pantalla no puede abrir el flujo.
 */
describe('la universidad abre una necesidad que acaba de crear la empresa', () => {
  it('el 404 no ofrece guardar, estructurar ni convertir', async () => {
    // El espía es del módulo y las pruebas de arriba ya lo llamaron: se cuenta desde aquí.
    vi.mocked(getAuditLog).mockClear();
    sesion.role = 'gestor_institucional';
    vi.mocked(getNeed).mockRejectedValue(
      Object.assign(new Error('La necesidad no existe o no está disponible.'), {
        code: 'VT_NOT_FOUND',
        status: 404,
      }),
    );

    render(<NeedDetailPage />);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'La necesidad no existe o no está disponible.',
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Necesidad no disponible' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Necesidades' }).getAttribute('href')).toBe('/needs');
    expect(screen.queryByLabelText('Título')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Guardar borrador' })).toBeNull();
    expect(screen.queryByRole('region', { name: /Paso 2/ })).toBeNull();
    expect(screen.queryByRole('region', { name: /Paso 3/ })).toBeNull();
    expect(getAuditLog).not.toHaveBeenCalled();
  });
});

/**
 * La universidad abre la necesidad que la empresa YA convirtió (decisión del
 * dueño del 02-10-2026). Desde #329 (concilio del 13-10-2026) la ficha de una
 * necesidad ajena es de sólo lectura ESTRICTA: se lee, y nada más. Ni
 * documentos, ni enlace al desafío, ni pasos, ni historial.
 */
describe('la universidad lee la necesidad convertida de una empresa', () => {
  const convertidaAjena = {
    ...necesidad,
    status: 'converted',
    organizationName: 'Agrícola del Itata SpA',
    ownedByActiveOrganization: false,
    // El servidor no le entrega el desafío a quien no puede verlo.
    challengeId: null,
    challengeStatus: null,
  };

  beforeEach(() => {
    sesion.role = 'gestor_institucional';
    vi.mocked(getNeed).mockResolvedValue(convertidaAjena as never);
    // Espías de módulo: arrastran las llamadas de las pruebas anteriores.
    vi.mocked(getAuditLog).mockClear();
    vi.mocked(updateNeed).mockClear();
    vi.mocked(attachNeedDocument).mockClear();
    vi.mocked(listNeedDocuments).mockClear();
    vi.mocked(listNeedDocuments).mockResolvedValue([
      { id: 'd-1', fileName: 'informe.pdf', mimeType: 'application/pdf', sizeBytes: 2048, createdAt: 'x' },
    ] as never);
  });

  it('la ve en sólo lectura, con de quién es, y sin sus documentos', async () => {
    const { container } = render(<NeedDetailPage />);
    expect(await screen.findByRole('heading', { name: 'Lo que se registró' })).toBeDefined();
    expect(screen.queryByRole('button', { name: /descargar/i })).toBeNull();
    expect(container.textContent).not.toContain('informe.pdf');
    const texto = (container.textContent ?? '').replace(/\s+/g, ' ');
    expect(texto).toContain('Sólo lectura.');
    expect(texto).toContain('La registró Agrícola del Itata SpA.');
    expect(texto).toContain('no se puede modificar');
    expect(texto).toContain('Riego tecnificado');
    // Nada de lo que se le dice a la dueña: aquí sería falso.
    expect(texto).not.toMatch(/Guardar no publica|Visibilidad:|solo tu organización/i);
  });

  it('no puede escribir nada ni llega al desafío: sin campos, sin pasos, sin enlace', async () => {
    render(<NeedDetailPage />);
    await screen.findByRole('heading', { name: 'Lo que se registró' });
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryByText(/Paso 1|Paso 2|Paso 3/)).toBeNull();
    expect(screen.queryByRole('button', { name: /guardar|adjuntar|convert|estructur|revis/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /desafío/i })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Historial' })).toBeNull();
    expect(updateNeed).not.toHaveBeenCalled();
    expect(attachNeedDocument).not.toHaveBeenCalled();
  });

  it('no pide lo que no muestra: historial, sugerencias, desafíos ni documentos', async () => {
    render(<NeedDetailPage />);
    await screen.findByRole('heading', { name: 'Lo que se registró' });
    expect(getAuditLog).not.toHaveBeenCalled();
    expect(getNeedSuggestions).not.toHaveBeenCalled();
    expect(listChallenges).not.toHaveBeenCalled();
    expect(listNeedDocuments).not.toHaveBeenCalled();
  });

  it('pasa axe', async () => {
    const { container } = render(<NeedDetailPage />);
    await screen.findByRole('heading', { name: 'Lo que se registró' });
    expect(await axe(container)).toHaveNoViolations();
  });
});

/**
 * La necesidad de OTRA organización que lee quien revisa su desafío, en sólo
 * lectura. No hay flujo. Sus documentos los lee donde revisa: en la ficha del
 * DESAFÍO (`challenges/[id]`), no aquí (#329).
 */
describe('necesidad de otra organización, leída por quien revisa su desafío (0081)', () => {
  const ajena = {
    ...necesidad,
    status: 'converted',
    organizationName: 'Agrícola del Itata SpA',
    ownedByActiveOrganization: false,
  };

  beforeEach(() => {
    sesion.role = 'gestor_regional';
    vi.mocked(getNeed).mockResolvedValue(ajena as never);
    vi.mocked(getAuditLog).mockClear();
    vi.mocked(listNeedDocuments).mockClear();
    vi.mocked(listNeedDocuments).mockResolvedValue([
      { id: 'd-1', fileName: 'informe.pdf', mimeType: 'application/pdf', sizeBytes: 2048, createdAt: 'x' },
    ] as never);
  });

  it('se pinta en sólo lectura, diciendo de quién es y por qué se ve', async () => {
    const { container } = render(<NeedDetailPage />);
    expect(await screen.findByRole('heading', { name: 'Lo que se registró' })).toBeDefined();
    const texto = (container.textContent ?? '').replace(/\s+/g, ' ');
    expect(texto).toContain('Sólo lectura.');
    expect(texto).toContain('La registró Agrícola del Itata SpA.');
    expect(texto).toContain('Desde Agrícola Las Vegas se puede leer');
    expect(texto).not.toContain('Guardar no publica');
    expect(screen.queryByRole('button', { name: /descargar/i })).toBeNull();
  });

  it('sin nada que escribir: ni formulario, ni pasos, ni asistente, ni conversión, ni historial', async () => {
    render(<NeedDetailPage />);
    await screen.findByRole('heading', { name: 'Lo que se registró' });
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryByText(/Paso 1|Paso 2|Paso 3/)).toBeNull();
    expect(screen.queryByRole('button', { name: /guardar|adjuntar|convert|revis/i })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Historial' })).toBeNull();
  });

  it('no pide el historial ajeno: daría 404 y tumbaría la carga de la ficha', async () => {
    render(<NeedDetailPage />);
    await screen.findByRole('heading', { name: 'Lo que se registró' });
    expect(getAuditLog).not.toHaveBeenCalled();
    expect(getNeedSuggestions).not.toHaveBeenCalled();
    expect(listNeedDocuments).not.toHaveBeenCalled();
  });

  it('pasa axe', async () => {
    const { container } = render(<NeedDetailPage />);
    await screen.findByRole('heading', { name: 'Lo que se registró' });
    expect(await axe(container)).toHaveNoViolations();
  });
});

/*
 * La cabecera decía «Visibilidad: Privada · solo tu organización» de toda
 * necesidad propia. Desde que enviar un desafío a revisión lo comparte con la
 * Secretaría Técnica, ella lee también la necesidad de la que nació —y la sigue
 * leyendo después de decidir—: la ficha de la dueña tiene que decirlo.
 */
describe('la dueña lee quién puede ver su necesidad', () => {
  const convertida = { ...necesidad, status: 'converted' };
  const desafio = (status: string) =>
    [{ id: 'ch-1', needId: 'need-219', status, visibility: 'private' }] as never;
  const pagina = async () => {
    const { container } = render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    return (container.textContent ?? '').replace(/\s+/g, ' ');
  };

  it('sin convertir: sólo su organización, y no pregunta por los desafíos', async () => {
    expect(await pagina()).toContain(
      'Visibilidad: Privada · solo tu organización. Guardar no publica.',
    );
    expect(listChallenges).not.toHaveBeenCalled();
  });

  it('convertida, con el desafío enviado a revisión: también la lee la Secretaría Técnica', async () => {
    vi.mocked(getNeed).mockResolvedValue(convertida as never);
    vi.mocked(listChallenges).mockResolvedValue(desafio('submitted'));
    const texto = await pagina();
    expect(texto).toContain(
      'Visibilidad: Tu organización, la Secretaría Técnica y, si es una empresa, las universidades, que la leen sin poder cambiarla.',
    );
    expect(texto).not.toMatch(/solo tu organización/i);
  });

  it('la sigue leyendo cuando el desafío ya se revisó', async () => {
    vi.mocked(getNeed).mockResolvedValue(convertida as never);
    vi.mocked(listChallenges).mockResolvedValue(desafio('admissible'));
    expect(await pagina()).toContain(
      'Visibilidad: Tu organización, la Secretaría Técnica y, si es una empresa, las universidades, que la leen sin poder cambiarla.',
    );
  });

  // Decisión del dueño del 02-10-2026: convertida ya no es «solo tu organización».
  it('convertida, con el desafío todavía en borrador: la leen las universidades si es de una empresa', async () => {
    vi.mocked(getNeed).mockResolvedValue(convertida as never);
    vi.mocked(listChallenges).mockResolvedValue(desafio('draft'));
    const texto = await pagina();
    expect(texto).toContain(
      'Visibilidad: Tu organización y, si es una empresa, las universidades, que la leen sin poder cambiarla.',
    );
    expect(texto).not.toMatch(/solo tu organización/i);
    expect(texto).not.toContain('Secretaría Técnica');
    expect(listChallenges).toHaveBeenCalledTimes(1);
  });

  it('convertida: los documentos explican que las universidades pueden leerlos y no dice «Sólo <empresa> los ve» (#345)', async () => {
    vi.mocked(getNeed).mockResolvedValue(convertida as never);
    vi.mocked(listChallenges).mockResolvedValue(desafio('draft'));
    const texto = await pagina();
    expect(texto).toContain(
      'Al estar convertida, si Agrícola Las Vegas es una empresa, las universidades pueden leer estos documentos (sólo lectura).',
    );
    expect(texto).not.toContain('Sólo Agrícola Las Vegas los ve');
  });

  it('si los desafíos no se pueden leer, la ficha carga igual y no promete privacidad', async () => {
    vi.mocked(getNeed).mockResolvedValue(convertida as never);
    vi.mocked(listChallenges).mockRejectedValue(new Error('caído'));
    const texto = await pagina();
    expect(texto).toContain(
      'Visibilidad: Tu organización y, si es una empresa, las universidades; también la Secretaría Técnica si su desafío ya no está en borrador.',
    );
    expect(texto).not.toMatch(/solo tu organización/i);
  });

  it('ANTES de convertir se le dice quién podrá leer la necesidad convertida', async () => {
    const { container } = render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    const aviso =
      'Al convertirla, si tu organización es una empresa, las universidades podrán leer la necesidad y sus documentos, sin poder cambiarlos.';
    // En el paso 3, a la vista sin abrir nada…
    const paso = screen.getByRole('region', { name: /Paso 3/ });
    expect((paso.textContent ?? '').replace(/\s+/g, ' ')).toContain(`Quién podrá leerla. ${aviso}`);
    // …y otra vez en la revisión, que es lo último que se lee antes de confirmar.
    fireEvent.click(screen.getByRole('button', { name: 'Empezar la conversión' }));
    fireEvent.click(screen.getByRole('button', { name: 'Paso 4 de 4: Revisión' }));
    const revision = screen.getByText('Privado · no publicado').closest('dl');
    expect(revision?.textContent).toContain(aviso);
    // Sin nombres internos en lo que se lee.
    expect(container.textContent ?? '').not.toMatch(/008[123]|converted|vt\.alcance|kind/);
  });

  it('convertida y con su desafío en borrador: la ficha lleva al desafío y dice el siguiente paso', async () => {
    vi.mocked(getNeed).mockResolvedValue({
      ...convertida,
      challengeId: 'ch-1',
      challengeStatus: 'draft',
    } as never);
    vi.mocked(listChallenges).mockResolvedValue(desafio('draft'));
    await pagina();
    const enlace = screen.getByRole('link', { name: 'Continuar en el desafío' });
    expect(enlace.getAttribute('href')).toBe('/challenges/ch-1');
    expect(enlace.closest('p')?.textContent).toContain('enviarlo a revisión de admisibilidad');
  });
});

/**
 * #316 — bloqueo optimista. Hasta el 05-10-2026 la ficha guardaba sin decir qué
 * versión había leído: si dos personas abrían la misma necesidad, la segunda en
 * guardar pisaba a la primera y ninguna se enteraba. El API ya rechaza con 409
 * cuando recibe `expectedVersion`; faltaba mandarlo y saber qué hacer con el 409.
 */
describe('#316 · guardar dice qué versión leyó, y un conflicto no pisa ni pierde nada', () => {
  const AVISO = 'Otra persona guardó cambios en esta necesidad mientras la editabas.';
  const VER_ACTUAL = 'Descartar lo que escribí y ver la versión actual';
  /**
   * El 409 tal como lo deja `services/api.ts`. El motivo va en
   * `details[0].reason` (API f618ee1); un API anterior no manda `details`.
   */
  const conflicto = (mensaje: string, reason?: 'version_mismatch' | 'not_draft') =>
    Object.assign(new Error(mensaje), {
      code: 'VT_CONFLICT',
      status: 409,
      details: reason ? [{ reason }] : undefined,
    });
  const DE_VERSION = 'La necesidad fue modificada por otro usuario. Recarga y reinicia el cambio.';
  const lecturas = () => vi.mocked(getNeed).mock.calls.length;
  /** La versión con la que carga la ficha, y por tanto la que envía. */
  const ENVIADA = 3;

  const guardar = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));

  it('envía `expectedVersion` con la versión que la pantalla leyó', async () => {
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    guardar();
    await waitFor(() => expect(updateNeed).toHaveBeenCalledTimes(1));
    expect(vi.mocked(updateNeed).mock.calls[0][1].expectedVersion).toBe(3);
  });

  it('dos guardados seguidos: el segundo manda la versión NUEVA, no la que leyó al abrir', async () => {
    // El servidor de verdad: cada guardado sube la versión y la lectura la refleja.
    let enServidor = 3;
    vi.mocked(getNeed).mockImplementation(async () => ({ ...necesidad, version: enServidor }) as never);
    vi.mocked(updateNeed).mockImplementation(async () => {
      enServidor += 1;
      return { ...necesidad, version: enServidor } as never;
    });
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');

    guardar();
    await screen.findByText(/Borrador guardado/);
    guardar();
    await waitFor(() => expect(updateNeed).toHaveBeenCalledTimes(2));

    const versiones = vi.mocked(updateNeed).mock.calls.map((c) => c[1].expectedVersion);
    expect(versiones).toEqual([3, 4]);
    // Y no hay conflicto falso: el segundo también se guardó.
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it('si la relectura tras guardar falla, el siguiente guardado usa la versión que devolvió el PATCH', async () => {
    vi.mocked(updateNeed).mockResolvedValue({ ...necesidad, version: 4 } as never);
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    // Se guardó, pero la relectura posterior se cae: la versión leída al abrir (3) ya no vale.
    vi.mocked(getNeed).mockRejectedValueOnce(new Error('No se pudo conectar con el servidor.'));
    guardar();
    await screen.findByText('No se pudo conectar con el servidor.');
    guardar();
    await waitFor(() => expect(updateNeed).toHaveBeenCalledTimes(2));
    expect(vi.mocked(updateNeed).mock.calls[1][1].expectedVersion).toBe(4);
  });

  it('409 de versión: aviso con el foco, lo escrito sigue en los campos y no se ofrece pisar', async () => {
    render(<NeedDetailPage />);
    fireEvent.change(await screen.findByLabelText('Descripción'), {
      target: { value: 'lo que yo escribí y no se guardó' },
    });
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Mi título' } });
    // Otra persona guardó: el servidor rechaza la 3 y dice por qué.
    vi.mocked(updateNeed).mockRejectedValue(conflicto(DE_VERSION, 'version_mismatch'));
    const lecturasAntes = lecturas();
    guardar();

    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain(AVISO);
    // El motivo se LEE de la respuesta: no sale ninguna lectura de más.
    expect(lecturas()).toBe(lecturasAntes);
    expect(aviso.textContent).toContain('Tus cambios no se han guardado');
    await waitFor(() => expect(document.activeElement).toBe(aviso));

    // Lo que la persona escribió sigue ahí; lo del servidor NO se le puso encima.
    expect((screen.getByLabelText('Descripción') as HTMLTextAreaElement).value).toBe(
      'lo que yo escribí y no se guardó',
    );
    expect((screen.getByLabelText('Título') as HTMLInputElement).value).toBe('Mi título');

    // Sin códigos ni identificadores, y sin la frase del servidor («otro usuario», «reinicia»).
    expect(aviso.textContent).not.toMatch(/VT_|409|need-219|expectedVersion/);
    expect(aviso.textContent).not.toContain(DE_VERSION);
    // La única salida es ver la versión actual: nada de «guardar de todos modos».
    expect(within(aviso).getAllByRole('button').map((b) => b.textContent)).toEqual([VER_ACTUAL]);
    expect(screen.queryByText(/Borrador guardado/)).toBeNull();
  });

  it('«ver la versión actual» vuelve a pedir, trae lo del servidor y el guardado siguiente usa su versión', async () => {
    render(<NeedDetailPage />);
    fireEvent.change(await screen.findByLabelText('Título'), { target: { value: 'Mi título' } });
    vi.mocked(updateNeed).mockRejectedValueOnce(conflicto(DE_VERSION, 'version_mismatch'));
    vi.mocked(getNeed).mockResolvedValue({
      ...necesidad,
      title: 'Título de la otra persona',
      version: 4,
    } as never);
    guardar();
    const aviso = await screen.findByRole('alert');

    const lecturasAntes = vi.mocked(getNeed).mock.calls.length;
    fireEvent.click(within(aviso).getByRole('button', { name: VER_ACTUAL }));

    await waitFor(() =>
      expect((screen.getByLabelText('Título') as HTMLInputElement).value).toBe(
        'Título de la otra persona',
      ),
    );
    expect(vi.mocked(getNeed).mock.calls.length).toBeGreaterThan(lecturasAntes);
    expect(screen.queryByRole('alert')).toBeNull();
    // Se dice que lo no guardado se descartó, y el foco no se cae al <body>.
    const estado = screen.getByText(/Lo que habías escrito sin guardar se descartó/);
    await waitFor(() => expect(document.activeElement).toBe(estado));

    vi.mocked(updateNeed).mockResolvedValue({ ...necesidad, version: 5 } as never);
    guardar();
    await waitFor(() => expect(updateNeed).toHaveBeenCalledTimes(2));
    expect(vi.mocked(updateNeed).mock.calls[1][1].expectedVersion).toBe(4);
  });

  it('409 `not_draft`: el mensaje del servidor, no «otra persona guardó», y sin releer', async () => {
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    // Decide `reason`, no la frase: a propósito, una que habla de «otro usuario».
    const FRASE = 'La necesidad fue modificada por otro usuario y ya no está en borrador.';
    vi.mocked(updateNeed).mockRejectedValue(conflicto(FRASE, 'not_draft'));
    const lecturasAntes = lecturas();
    guardar();
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toBe(FRASE);
    expect(screen.queryByText(AVISO)).toBeNull();
    expect(screen.queryByRole('button', { name: VER_ACTUAL })).toBeNull();
    expect(lecturas()).toBe(lecturasAntes);
  });

  /*
   * La ventana de despliegue: empujar `main` publica la web y NO el API. Una web
   * nueva habla un rato con un API que aún no manda `reason`. Ahí la ficha
   * relee y decide con hechos, como antes de 946b71e.
   */
  it('409 sin `details` (API anterior) y el servidor va por otra versión: aviso de versión, lo escrito sigue en los campos', async () => {
    render(<NeedDetailPage />);
    fireEvent.change(await screen.findByLabelText('Descripción'), {
      target: { value: 'lo que yo escribí y no se guardó' },
    });
    vi.mocked(updateNeed).mockRejectedValue(conflicto(DE_VERSION));
    // Lo que hay en el servidor: lo de la otra persona, en la versión siguiente.
    vi.mocked(getNeed).mockResolvedValue({ ...necesidad, description: 'Lo de la otra persona', version: ENVIADA + 1 } as never);
    const lecturasAntes = lecturas();
    guardar();

    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain(AVISO);
    expect(aviso.textContent).not.toContain(DE_VERSION);
    expect(within(aviso).getAllByRole('button').map((b) => b.textContent)).toEqual([VER_ACTUAL]);
    await waitFor(() => expect(document.activeElement).toBe(aviso));
    // Una relectura, la que decide; y lo releído NO se puso en los campos.
    expect(lecturas()).toBe(lecturasAntes + 1);
    expect((screen.getByLabelText('Descripción') as HTMLTextAreaElement).value).toBe(
      'lo que yo escribí y no se guardó',
    );
    expect(screen.queryByText(/Borrador guardado/)).toBeNull();
  });

  it('409 sin `details` (API anterior) y el recurso ya no es editable: mensaje del servidor, sin aviso de versión', async () => {
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    const FRASE = 'La necesidad ya no está en borrador.';
    vi.mocked(updateNeed).mockRejectedValue(conflicto(FRASE));
    // La versión también difiere: manda el estado, que es lo que el API mira antes.
    vi.mocked(getNeed).mockResolvedValue({ ...necesidad, status: 'converted', version: ENVIADA + 1 } as never);
    const lecturasAntes = lecturas();
    guardar();
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toBe(FRASE);
    expect(screen.queryByText(AVISO)).toBeNull();
    expect(screen.queryByRole('button', { name: VER_ACTUAL })).toBeNull();
    expect(lecturas()).toBe(lecturasAntes + 1);
  });

  it('409 sin `details` y la misma versión en el servidor: no se afirma nada ni se adivina por el texto', async () => {
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    vi.mocked(updateNeed).mockRejectedValue(conflicto(DE_VERSION));
    guardar();
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toBe(DE_VERSION);
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it('409 sin `details` y la relectura falla: mensaje del servidor, no se afirma lo que no se midió', async () => {
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    vi.mocked(updateNeed).mockRejectedValue(conflicto(DE_VERSION));
    vi.mocked(getNeed).mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
    guardar();
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toBe(DE_VERSION);
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it('axe sin violaciones con el aviso de conflicto a la vista', async () => {
    const { container } = render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    await waitFor(() =>
      expect(
        (screen.getByRole('combobox', { name: 'Comuna (opcional)' }) as HTMLInputElement).value,
      ).toBe('San Carlos'),
    );
    vi.mocked(updateNeed).mockRejectedValue(conflicto(DE_VERSION, 'version_mismatch'));
    guardar();
    await screen.findByText(AVISO);
    expect(await axe(container)).toHaveNoViolations();
  });
});
