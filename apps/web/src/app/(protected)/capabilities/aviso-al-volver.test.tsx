/**
 * El aviso sobrevive a la navegación edición → listado, y no reaparece al
 * recargar (#344 punto 2, criterio 2 del paso «Web»).
 *
 * Las dos mitades tienen su prueba por separado —qué deja la página de edición
 * (`[id]/editar/page.test.tsx`) y qué pinta el listado con lo que encuentra
 * (`CapabilitiesSearch.test.tsx`)—. Lo que se mide aquí es que encajan: las
 * dos pantallas de verdad, una detrás de otra, con el almacén de verdad en
 * medio. Sólo el API es un doble.
 *
 * jsdom no navega: «volver al listado» es desmontar una página y montar la
 * otra, que es lo que hace el router. Que `router.push('/capabilities')` lleve
 * ahí lo fija la primera línea de cada prueba.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EditCapabilityPage from './[id]/editar/page';
import { CapabilitiesSearch } from '@/components/CapabilitiesSearch';
import {
  getCapability,
  updateCapability,
  searchCapabilities,
  type Capability,
} from '@/services/capabilities';
import { recogerAvisoAlVolver } from '@/lib/aviso-de-capacidad';

const push = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useParams: () => ({ id: 'cap-1' }),
}));

vi.mock('@/services/capabilities', () => ({
  getCapability: vi.fn(),
  updateCapability: vi.fn(),
  listTaxonomy: vi.fn(async () => []),
  searchCapabilities: vi.fn(),
  setValidationStatus: vi.fn(),
  setVisibility: vi.fn(),
}));

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    loading: false,
    session: {
      platformAdmin: false,
      activeContext: {
        membershipId: 'm-1',
        organizationId: 'org-1',
        organizationName: 'Universidad del Biobío',
        role: 'gestor_institucional',
        organizationKind: 'universidad',
      },
    },
  }),
}));

const capacidad = (over: Partial<Capability> = {}): Capability => ({
  id: 'cap-1',
  organizationId: 'org-1',
  organizationName: 'Universidad del Biobío',
  subjectType: 'organizacion',
  subjectUnit: null,
  personName: null,
  title: 'Laboratorio de Fabricación',
  description: 'Prototipado rápido y corte láser',
  taxonomyId: null,
  taxonomyLabel: null,
  createdAt: '2026-10-01T12:00:00.000Z',
  availability: null,
  visibility: 'institucional',
  validationStatus: 'validada',
  ownedByMe: true,
  puedeValidar: false,
  motivoNoPuedeValidar: 'Motivo de ejemplo que manda el servidor.',
  puedeRetirarDictamen: false,
  motivoNoPuedeRetirarDictamen: 'Motivo de ejemplo que manda el servidor.',
  ...over,
});

const avisoAlVolver = () => document.querySelector('[data-aviso-al-volver]') as HTMLElement | null;

/** Edita la descripción y guarda, con esa respuesta del servidor. Devuelve cómo quedó. */
async function editarYGuardar(validacionAnulada: 'sello_anulado' | 'revision_anulada' | null) {
  const comoQueda = capacidad({
    validationStatus: validacionAnulada ? 'declarada' : 'validada',
    description: 'Prototipado rápido y corte láser, y más',
    puedeValidar: false,
  });
  vi.mocked(getCapability).mockResolvedValue(capacidad());
  vi.mocked(updateCapability).mockResolvedValue({ ...comoQueda, validacionAnulada });

  const user = userEvent.setup();
  const edicion = render(<EditCapabilityPage />);
  await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
  await user.type(screen.getByLabelText('Descripción'), ', y más');
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await waitFor(() => expect(push).toHaveBeenCalledWith('/capabilities'));
  edicion.unmount();
  return comoQueda;
}

/** Monta el listado, que es adonde lleva `router.push('/capabilities')`. */
async function abrirElListado(fila: Capability) {
  vi.mocked(searchCapabilities).mockResolvedValue({ capacidades: [fila], total: 1 });
  const listado = render(<CapabilitiesSearch canManage={true} membershipId="m-1" />);
  await screen.findByTestId('cap-cap-1');
  return listado;
}

beforeEach(() => {
  push.mockReset();
  vi.mocked(getCapability).mockReset();
  vi.mocked(updateCapability).mockReset();
  vi.mocked(searchCapabilities).mockReset();
  recogerAvisoAlVolver(null);
});

describe('editar una capacidad y volver al listado', () => {
  it('si la edición anuló el sello, el listado lo dice al llegar, y no al recargar', async () => {
    const comoQueda = await editarYGuardar('sello_anulado');

    const listado = await abrirElListado(comoQueda);
    const aviso = avisoAlVolver()!;
    expect(aviso).not.toBeNull();
    expect(aviso.getAttribute('role')).toBe('status');
    expect(aviso.textContent).toContain('Se anuló la validación o el rechazo de «Laboratorio de Fabricación»');
    expect(aviso.textContent).toContain('Puedes pedir revisión desde su fila.');
    // Y la fila ofrece justo eso.
    expect(screen.getByRole('button', { name: /^Pedir revisión «/ })).toBeDefined();

    // Recargar: el listado se monta otra vez sin pasar por la edición.
    listado.unmount();
    await abrirElListado(comoQueda);
    expect(avisoAlVolver()).toBeNull();
  });

  it('si anuló una revisión pedida, lo dice', async () => {
    const comoQueda = await editarYGuardar('revision_anulada');
    await abrirElListado(comoQueda);
    expect(avisoAlVolver()!.textContent).toContain(
      'Se anuló la revisión pedida para «Laboratorio de Fabricación»',
    );
  });

  it('si no anuló nada, confirma el guardado y no habla de anulación', async () => {
    const comoQueda = await editarYGuardar(null);
    await abrirElListado(comoQueda);
    const aviso = avisoAlVolver()!;
    expect(aviso.textContent).toContain('Se guardaron los cambios de «Laboratorio de Fabricación»');
    expect(aviso.textContent).toContain('Sigue visible sólo para tu institución.');
    expect(aviso.textContent).not.toMatch(/anul/i);
  });

  it('guardar sin cambios no navega ni deja aviso para la próxima visita al listado', async () => {
    vi.mocked(getCapability).mockResolvedValue(capacidad());
    const user = userEvent.setup();
    const edicion = render(<EditCapabilityPage />);
    await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await screen.findByText(/No cambiaste ningún dato/);
    expect(push).not.toHaveBeenCalled();
    edicion.unmount();

    await abrirElListado(capacidad());
    expect(avisoAlVolver()).toBeNull();
  });
});
