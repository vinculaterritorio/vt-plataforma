import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import { IncidentsPanel } from './IncidentsPanel';
import { registrarIncidente, decidirNotificacion, cambiarEstadoIncidente, type Incidente } from '@/services/security';
import { listOrganizations } from '@/services/platform';
vi.mock('@/services/security', () => ({ registrarIncidente: vi.fn(), decidirNotificacion: vi.fn(), cambiarEstadoIncidente: vi.fn() }));
vi.mock('@/services/platform', () => ({ listOrganizations: vi.fn() }));
const fila = (over: Partial<Incidente> = {}): Incidente => ({ id: 'inc-1', detectedAt: '2026-10-01T12:00:00Z', severity: 'alta', title: 'Incidente registrado', scope: 'Sistema de pruebas', impact: 'Ningún dato personal', actions: 'Acceso ya contenido', affectedOrganizations: [], status: 'abierto', closedAt: null, closureNote: null, notificationDecision: 'pendiente', notifiedAgencyAt: null, notifiedSubjectsAt: null, notifyBefore: null, decisionReason: null, createdAt: '2026-10-01T12:00:00Z', ...over });
beforeEach(() => { vi.clearAllMocks(); vi.mocked(listOrganizations).mockResolvedValue([{ organizationId: 'org-1', organizationName: 'Organización afectada', kind: 'empresa' }]); });
afterEach(async () => { await act(async () => {}); });
function abrir(incidentes: Incidente[] | null = [fila()]) { const onChange = vi.fn(); const vista = render(<IncidentsPanel incidentes={incidentes} onChange={onChange} />); return { ...vista, onChange }; }
function completarRegistro() { fireEvent.change(screen.getByLabelText(/Título/), { target: { value: 'Incidente nuevo' } }); fireEvent.change(screen.getByLabelText(/Alcance/), { target: { value: 'Sistemas afectados' } }); fireEvent.change(screen.getByLabelText(/Impacto/), { target: { value: 'Impacto confirmado' } }); fireEvent.change(screen.getByLabelText(/Acciones tomadas/), { target: { value: 'Acceso bloqueado' } }); }
describe('incidentes #314 grupo 1', () => {
  it('registra y conserva la selección de organizaciones', async () => { const { onChange } = abrir([]); completarRegistro(); fireEvent.click(await screen.findByLabelText('Organización afectada')); vi.mocked(registrarIncidente).mockResolvedValue(fila()); fireEvent.click(screen.getByRole('button', { name: 'Registrar incidente' })); await waitFor(() => expect(onChange).toHaveBeenCalled()); expect(registrarIncidente).toHaveBeenCalledWith(expect.objectContaining({ title: 'Incidente nuevo', affectedOrganizations: ['org-1'], severity: 'media' })); expect(screen.getByRole('status').textContent).toMatch(/registrado/i); });
  it('rechaza campos cortos sin enviar petición', async () => { abrir([]); fireEvent.submit(screen.getByRole('form', { name: 'Registrar incidente' })); expect(registrarIncidente).not.toHaveBeenCalled(); expect(screen.getByRole('alert').textContent).toMatch(/8 caracteres/); await act(async () => {}); });
  it('no oculta el undécimo incidente', async () => { abrir(Array.from({ length: 11 }, (_, n) => fila({ id: `inc-${n}`, title: `Incidente número ${n}` }))); expect(screen.getByRole('heading', { name: 'Incidente número 10' })).toBeDefined(); await act(async () => {}); });
  it('no presenta una consulta fallida como lista vacía', async () => { abrir(null); expect(screen.getByText(/No se pudo consultar/)).toBeDefined(); expect(screen.queryByText('Ninguno registrado.')).toBeNull(); await act(async () => {}); });
  it('decide no notificar con motivo y no cierra de paso', async () => { const { onChange } = abrir(); const form = screen.getByRole('form', { name: 'Decidir notificación de Incidente registrado' }); fireEvent.change(within(form).getByLabelText(/Decisión/), { target: { value: 'no_corresponde' } }); fireEvent.change(within(form).getByLabelText(/Motivo/), { target: { value: 'No se afectaron datos personales' } }); vi.mocked(decidirNotificacion).mockResolvedValue(fila({ notificationDecision: 'no_corresponde' })); fireEvent.submit(form); await waitFor(() => expect(onChange).toHaveBeenCalled()); expect(decidirNotificacion).toHaveBeenCalledWith('inc-1', { decision: 'no_corresponde', reason: 'No se afectaron datos personales' }); expect(cambiarEstadoIncidente).not.toHaveBeenCalled(); });
  it('exige motivo suficiente para no notificar', async () => { abrir(); const form = screen.getByRole('form', { name: 'Decidir notificación de Incidente registrado' }); fireEvent.change(within(form).getByLabelText(/Decisión/), { target: { value: 'no_corresponde' } }); fireEvent.submit(form); expect(decidirNotificacion).not.toHaveBeenCalled(); expect(screen.getByRole('alert').textContent).toMatch(/20 caracteres/); await act(async () => {}); });
  it('exige fecha para dejar constancia de una notificación realizada', async () => { abrir(); const form = screen.getByRole('form', { name: 'Decidir notificación de Incidente registrado' }); fireEvent.change(within(form).getByLabelText(/Decisión/), { target: { value: 'notificada' } }); fireEvent.submit(form); expect(decidirNotificacion).not.toHaveBeenCalled(); expect(screen.getByRole('alert').textContent).toMatch(/fecha/); await act(async () => {}); });
  it('impide cerrar mientras la notificación está pendiente', async () => { abrir(); const form = screen.getByRole('form', { name: 'Cambiar estado de Incidente registrado' }); fireEvent.change(within(form).getByLabelText(/Nuevo estado/), { target: { value: 'cerrado' } }); fireEvent.submit(form); expect(cambiarEstadoIncidente).not.toHaveBeenCalled(); expect(screen.getByRole('alert').textContent).toMatch(/decidir/); await act(async () => {}); });
  it('exige nota y confirmación explícita antes de cerrar', async () => { const { onChange } = abrir([fila({ notificationDecision: 'no_corresponde' })]); const form = screen.getByRole('form', { name: 'Cambiar estado de Incidente registrado' }); fireEvent.change(within(form).getByLabelText(/Nuevo estado/), { target: { value: 'cerrado' } }); fireEvent.submit(form); expect(cambiarEstadoIncidente).not.toHaveBeenCalled(); fireEvent.change(within(form).getByLabelText(/Nota de cierre/), { target: { value: 'Se verificó la solución definitiva' } }); fireEvent.submit(form); expect(cambiarEstadoIncidente).not.toHaveBeenCalled(); fireEvent.click(within(form).getByLabelText(/Confirmo/)); vi.mocked(cambiarEstadoIncidente).mockResolvedValue(fila({ status: 'cerrado' })); fireEvent.submit(form); await waitFor(() => expect(onChange).toHaveBeenCalled()); expect(cambiarEstadoIncidente).toHaveBeenCalledWith('inc-1', { status: 'cerrado', closureNote: 'Se verificó la solución definitiva' }); });
  it('un incidente cerrado se conserva como sólo lectura', async () => { abrir([fila({ status: 'cerrado', closureNote: 'Cierre debidamente documentado' })]); expect(screen.queryByRole('form', { name: /Decidir notificación/ })).toBeNull(); expect(screen.queryByRole('form', { name: /Cambiar estado/ })).toBeNull(); expect(screen.getByText('Cierre debidamente documentado')).toBeDefined(); await act(async () => {}); });
  it('conserva el formulario ante error y no muestra mensajes técnicos', async () => { abrir([]); completarRegistro(); vi.mocked(registrarIncidente).mockRejectedValue(new Error('SQL internal stack')); fireEvent.click(screen.getByRole('button', { name: 'Registrar incidente' })); await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/No se pudo registrar/)); expect(screen.getByLabelText(/Título/).getAttribute('value')).toBe('Incidente nuevo'); expect(screen.queryByText(/SQL/)).toBeNull(); });
  it('axe sin violaciones', async () => { const { container } = abrir(); await screen.findByLabelText('Organización afectada'); expect((await axe(container)).violations).toEqual([]); });
  it('guarda la notificación realizada con su fecha ISO', async () => {
    abrir(); const form = screen.getByRole('form', { name: /Decidir notificación/ });
    fireEvent.change(within(form).getByLabelText(/Decisión/), { target: { value: 'notificada' } });
    fireEvent.change(within(form).getByLabelText('Fecha y hora de notificación a la Agencia'), { target: { value: '2026-10-01T12:00' } });
    vi.mocked(decidirNotificacion).mockResolvedValue(fila({ notificationDecision: 'notificada' }));
    fireEvent.submit(form);
    await waitFor(() => expect(decidirNotificacion).toHaveBeenCalledWith('inc-1', { decision: 'notificada', reason: '', notifiedAgencyAt: new Date('2026-10-01T12:00').toISOString() }));
    expect(await screen.findByText(/Decisión registrada/)).toBeDefined();
  });
  it('actualiza a contenido y presenta el estado devuelto', async () => {
    const { rerender } = abrir();
    const updated = fila({ status: 'contenido' });
    const onChange = vi.fn(i => rerender(<IncidentsPanel incidentes={[i]} onChange={onChange} />));
    rerender(<IncidentsPanel incidentes={[fila()]} onChange={onChange} />);
    vi.mocked(cambiarEstadoIncidente).mockResolvedValue(updated);
    const form = screen.getByRole('form', { name: /Cambiar estado/ });
    fireEvent.change(within(form).getByLabelText(/Nuevo estado/), { target: { value: 'contenido' } });
    fireEvent.submit(form);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(updated));
    expect(screen.getByText(/Alta · Contenido/)).toBeDefined();
  });
  it.each([401, 403, 409, 0])('explica el error %s sin mensaje interno y conserva el foco', async status => {
    abrir([]); completarRegistro();
    vi.mocked(registrarIncidente).mockRejectedValue(Object.assign(new Error('SQL UUID secreto'), { status }));
    fireEvent.submit(screen.getByRole('form', { name: 'Registrar incidente' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).not.toMatch(/SQL|UUID|secreto/);
    // El foco se mueve en un efecto: se espera a que llegue en vez de leerlo en el acto (rojo intermitente con la máquina cargada, 09-10).
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect(screen.getByLabelText('Título')).toHaveProperty('value', 'Incidente nuevo');
  });
  it('bloquea envíos repetidos mientras espera respuesta', async () => {
    abrir([]); completarRegistro();
    let resolve!: (i: Incidente) => void;
    vi.mocked(registrarIncidente).mockImplementation(() => new Promise(r => { resolve = r; }));
    const form = screen.getByRole('form', { name: 'Registrar incidente' });
    fireEvent.submit(form); fireEvent.submit(form);
    expect(registrarIncidente).toHaveBeenCalledOnce();
    expect(screen.getByLabelText('Título')).toHaveProperty('disabled', true);
    await act(async () => resolve(fila()));
    expect(screen.getByLabelText('Título')).toHaveProperty('disabled', false);
  });
  it('el cierre recibido del servidor retira las acciones y enfoca la confirmación', async () => {
    const original = fila({ notificationDecision: 'no_corresponde' });
    const { rerender, container } = abrir([original]);
    const onChange = vi.fn(i => rerender(<IncidentsPanel incidentes={[i]} onChange={onChange} />));
    rerender(<IncidentsPanel incidentes={[original]} onChange={onChange} />);
    const closed = fila({ status: 'cerrado', notificationDecision: 'no_corresponde', closureNote: 'Se verificó la solución definitiva', closedAt: '2026-10-08T12:00:00Z' });
    vi.mocked(cambiarEstadoIncidente).mockResolvedValue(closed);
    const form = screen.getByRole('form', { name: /Cambiar estado/ });
    fireEvent.change(within(form).getByLabelText('Nuevo estado'), { target: { value: 'cerrado' } });
    fireEvent.change(within(form).getByLabelText('Nota de cierre'), { target: { value: closed.closureNote } });
    fireEvent.click(within(form).getByLabelText(/Confirmo/));
    fireEvent.submit(form);
    const confirmation = await screen.findByText('Incidente cerrado. El registro ya no admite cambios.');
    expect(confirmation.getAttribute('role')).toBe('status');
    expect(confirmation.textContent).toMatch(/Incidente cerrado/);
    // El foco se mueve en un efecto: se espera a que llegue en vez de leerlo en el acto (rojo intermitente con la máquina cargada, 09-10).
    await waitFor(() => expect(document.activeElement).toBe(confirmation));
    expect(screen.queryByRole('form', { name: /Cambiar estado/ })).toBeNull();
    expect(screen.queryByRole('form', { name: /Decidir notificación/ })).toBeNull();
    expect(screen.getByText(closed.closureNote!)).toBeDefined();
    expect(screen.getByText(/Registro cerrado: sólo lectura/)).toBeDefined();
    expect((await axe(container)).violations).toEqual([]);
  });
  it('conserva motivo y decisión cuando falla su guardado', async () => {
    const { container } = abrir();
    const form = screen.getByRole('form', { name: /Decidir notificación/ });
    fireEvent.change(within(form).getByLabelText('Decisión de notificación'), { target: { value: 'no_corresponde' } });
    fireEvent.change(within(form).getByLabelText('Motivo de la decisión'), { target: { value: 'No se afectaron datos personales' } });
    vi.mocked(decidirNotificacion).mockRejectedValue(new Error('SQL secreto id-interno'));
    fireEvent.submit(form);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/No se pudo registrar la decisión/);
    expect(alert.textContent).not.toMatch(/SQL|secreto|id-interno/);
    // El foco se mueve en un efecto: se espera a que llegue en vez de leerlo en el acto (rojo intermitente con la máquina cargada, 09-10).
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect(within(form).getByLabelText('Motivo de la decisión')).toHaveProperty('value', 'No se afectaron datos personales');
    expect(within(form).getByLabelText('Decisión de notificación')).toHaveProperty('value', 'no_corresponde');
    expect(cambiarEstadoIncidente).not.toHaveBeenCalled();
    expect((await axe(container)).violations).toEqual([]);
  });
  it('conserva la nota y la confirmación ante un conflicto de cierre', async () => {
    abrir([fila({ notificationDecision: 'no_corresponde' })]);
    const form = screen.getByRole('form', { name: /Cambiar estado/ });
    fireEvent.change(within(form).getByLabelText('Nuevo estado'), { target: { value: 'cerrado' } });
    fireEvent.change(within(form).getByLabelText('Nota de cierre'), { target: { value: 'Se verificó la solución definitiva' } });
    fireEvent.click(within(form).getByLabelText(/Confirmo/));
    vi.mocked(cambiarEstadoIncidente).mockRejectedValue(Object.assign(new Error('SQL secreto'), { status: 409 }));
    fireEvent.submit(form);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/vuelve a cargar la página/);
    expect(alert.textContent).not.toMatch(/SQL|secreto/);
    // El foco se mueve en un efecto: se espera a que llegue en vez de leerlo en el acto (rojo intermitente con la máquina cargada, 09-10).
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect(within(form).getByLabelText('Nota de cierre')).toHaveProperty('value', 'Se verificó la solución definitiva');
    expect(within(form).getByLabelText(/Confirmo/)).toHaveProperty('checked', true);
    expect(screen.queryByText(/Registro cerrado: sólo lectura/)).toBeNull();
  });
  it('anuncia la carga del directorio y distingue su fallo de un directorio vacío', async () => {
    let reject!: (error: Error) => void;
    vi.mocked(listOrganizations).mockImplementation(() => new Promise((_, r) => { reject = r; }));
    const { container } = abrir([]);
    expect(screen.getByRole('status').textContent).toMatch(/Cargando organizaciones/);
    await act(async () => reject(new Error('directorio interno')));
    expect(screen.getByText(/No se pudo cargar el directorio/)).toBeDefined();
    expect(screen.getByRole('alert').textContent).toMatch(/No se pudo cargar el directorio/);
    expect(screen.queryByText(/No hay organizaciones disponibles/)).toBeNull();
    expect((await axe(container)).violations).toEqual([]);
  });
});
