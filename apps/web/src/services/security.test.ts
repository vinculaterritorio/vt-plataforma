import { describe, it, expect, vi } from 'vitest';
import { apiClient } from './api';
import { registrarIncidente, decidirNotificacion, cambiarEstadoIncidente } from './security';
vi.mock('./api', () => ({ apiClient: { get: vi.fn(), post: vi.fn() } }));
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
