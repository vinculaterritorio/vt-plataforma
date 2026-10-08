import { describe, it, expect, vi, beforeEach } from 'vitest';
import { apiClient } from './api';
import { registrarIncidente, decidirNotificacion, cambiarEstadoIncidente } from './security';
vi.mock('./api', () => ({ apiClient: { get: vi.fn(), post: vi.fn() } }));
beforeEach(() => vi.resetAllMocks());
describe('operaciones de incidentes #314', () => {
  it('registra los campos del incidente sin enviar contexto como autoridad', async () => {
    const input = { title: 'Incidente de prueba', severity: 'alta' as const, scope: 'Sistemas afectados', impact: 'Datos afectados', actions: 'Acciones realizadas', affectedOrganizations: ['org-1'] };
    await registrarIncidente(input);
    expect(apiClient.post).toHaveBeenCalledWith('/admin/incidents', input);
  });
  it('decide la notificación como acción separada', async () => {
    const input = { decision: 'no_corresponde' as const, reason: 'No se afectaron datos personales' };
    await decidirNotificacion('inc-1', input);
    expect(apiClient.post).toHaveBeenCalledWith('/admin/incidents/inc-1/actions/decide-notification', input);
  });
  it('cambia estado con nota de cierre', async () => {
    const input = { status: 'cerrado' as const, closureNote: 'Se verificó la solución definitiva' };
    await cambiarEstadoIncidente('inc-1', input);
    expect(apiClient.post).toHaveBeenCalledWith('/admin/incidents/inc-1/actions/set-status', input);
  });
});

describe('respuestas de las acciones', () => {
  it('devuelve el registro guardado para actualizar la pantalla', async () => {
    const saved = { id: 'guardado', status: 'contenido' };
    vi.mocked(apiClient.post).mockResolvedValue(saved);
    expect(await cambiarEstadoIncidente('id/con espacio', { status: 'contenido' })).toEqual(saved);
    expect(apiClient.post).toHaveBeenCalledWith('/admin/incidents/id%2Fcon%20espacio/actions/set-status', { status: 'contenido' });
    expect(await decidirNotificacion('id', { decision: 'pendiente', reason: '' })).toEqual(saved);
    expect(await registrarIncidente({ title: 'Registro', severity: 'alta', scope: 'Sistemas', impact: 'Impacto', actions: 'Medidas', affectedOrganizations: [] })).toEqual(saved);
  });
  it('propaga el rechazo para conservar el formulario', async () => {
    vi.mocked(apiClient.post).mockRejectedValue(new Error('sin respuesta'));
    await expect(cambiarEstadoIncidente('id', { status: 'contenido' })).rejects.toThrow('sin respuesta');
    await expect(decidirNotificacion('id', { decision: 'pendiente', reason: '' })).rejects.toThrow('sin respuesta');
    await expect(registrarIncidente({ title: 'Registro', severity: 'alta', scope: 'Sistemas', impact: 'Impacto', actions: 'Medidas', affectedOrganizations: [] })).rejects.toThrow('sin respuesta');
  });
});
