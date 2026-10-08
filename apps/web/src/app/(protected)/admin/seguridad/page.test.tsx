import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import SeguridadPage from './page';
import { getPosturaDeSeguridad, listarIncidentes, registrarIncidente } from '@/services/security';
import { listOrganizations } from '@/services/platform';

const state = vi.hoisted(() => ({ session: { platformAdmin: true }, loading: false }));
vi.mock('@/contexts/SessionContext', () => ({ useSession: () => state }));
vi.mock('@/services/security', () => ({ getPosturaDeSeguridad: vi.fn(), listarIncidentes: vi.fn(), registrarIncidente: vi.fn(), decidirNotificacion: vi.fn(), cambiarEstadoIncidente: vi.fn() }));
vi.mock('@/services/platform', () => ({ listOrganizations: vi.fn() }));
const saved = { id: 'interno', title: 'Incidente guardado', severity: 'alta', status: 'abierto', notificationDecision: 'pendiente', affectedOrganizations: [], detectedAt: '2026-10-01T12:00:00Z' };
beforeEach(() => {
  vi.resetAllMocks(); state.session.platformAdmin = true;
  vi.mocked(getPosturaDeSeguridad).mockRejectedValue(new Error('no disponible'));
  vi.mocked(listarIncidentes).mockResolvedValue([]);
  vi.mocked(listOrganizations).mockResolvedValue([]);
  vi.mocked(registrarIncidente).mockResolvedValue(saved as never);
});
async function guardar() {
  await screen.findByRole('form', { name: 'Registrar incidente' });
  for (const label of ['Título', 'Alcance: sistemas y datos afectados', 'Impacto: qué pudo verse o cambiarse', 'Acciones tomadas']) {
    fireEvent.change(screen.getByLabelText(label), { target: { value: 'Descripción del incidente' } });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Registrar incidente' }));
  await waitFor(() => expect(registrarIncidente).toHaveBeenCalledOnce());
}
describe('#314 acciones accesibles en la pantalla', () => {
  it('permite registrar aunque la postura falle y ofrece las otras dos acciones', async () => {
    render(<SeguridadPage />); await guardar();
    expect(await screen.findByRole('heading', { name: saved.title })).toBeDefined();
    expect(screen.getByRole('form', { name: `Decidir notificación de ${saved.title}` })).toBeDefined();
    expect(screen.getByRole('form', { name: `Cambiar estado de ${saved.title}` })).toBeDefined();
    expect(screen.queryByText(saved.id)).toBeNull();
  });
  it('no afirma que conoce la lista completa tras guardar si falló la consulta', async () => {
    vi.mocked(listarIncidentes).mockRejectedValue(new Error('fallo consulta'));
    render(<SeguridadPage />); await guardar();
    expect(await screen.findByText(/Incidente registrado\. Sólo/)).toBeDefined();
    expect(screen.getByText(/No se pudo consultar el registro/)).toBeDefined();
    expect(screen.queryByText('Ninguno registrado.')).toBeNull();
  });
  it('no ofrece acciones ni consulta registros sin administración de plataforma', () => {
    state.session.platformAdmin = false; render(<SeguridadPage />);
    expect(screen.queryByRole('form', { name: 'Registrar incidente' })).toBeNull();
    expect(listarIncidentes).not.toHaveBeenCalled(); expect(listOrganizations).not.toHaveBeenCalled();
  });
});
