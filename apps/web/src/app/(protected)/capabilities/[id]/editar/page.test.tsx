/**
 * Pruebas de la página de edición de capacidades (/capabilities/[id]/editar)
 * #344 Punto 2, I-16 (página dedicada, accesible y con axe).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import EditCapabilityPage from './page';
import {
  getCapability,
  updateCapability,
  listTaxonomy,
  type Capability,
} from '@/services/capabilities';

expect.extend(toHaveNoViolations);

const push = vi.hoisted(() => vi.fn());
const params = vi.hoisted(() => ({ id: 'cap-1' }));
const sesion = vi.hoisted(() => ({
  role: 'gestor_institucional',
  organizationKind: 'universidad' as string | undefined,
  organizationName: 'Universidad del Biobío',
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useParams: () => params,
}));

vi.mock('@/services/capabilities', () => ({
  getCapability: vi.fn(),
  updateCapability: vi.fn(),
  listTaxonomy: vi.fn(async () => []),
}));

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    loading: false,
    session: {
      activeContext: {
        membershipId: 'm-1',
        organizationId: 'org-1',
        organizationName: sesion.organizationName,
        role: sesion.role,
        ...(sesion.organizationKind === undefined
          ? {}
          : { organizationKind: sesion.organizationKind }),
      },
      platformAdmin: false,
    },
  }),
}));

const mockCapacidad = (over: Partial<Capability> = {}): Capability => ({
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
  validationStatus: 'declarada',
  ownedByMe: true,
  puedeValidar: true,
  motivoNoPuedeValidar: null,
  puedeRetirarDictamen: false,
  motivoNoPuedeRetirarDictamen: null,
  ...over,
});

beforeEach(() => {
  sesion.role = 'gestor_institucional';
  sesion.organizationKind = 'universidad';
  sesion.organizationName = 'Universidad del Biobío';
  params.id = 'cap-1';
  push.mockReset();
  vi.mocked(getCapability).mockReset().mockResolvedValue(mockCapacidad());
  vi.mocked(updateCapability).mockReset().mockResolvedValue(mockCapacidad());
  vi.mocked(listTaxonomy).mockReset().mockResolvedValue([]);
});

describe('/capabilities/[id]/editar · accesibilidad y flujo (#344, I-16)', () => {
  it('renderiza con datos iniciales y pasa axe sin violaciones', async () => {
    const { container } = render(<EditCapabilityPage />);
    await waitFor(() => {
      expect(screen.getByLabelText('Título')).toBeDefined();
    });
    expect((screen.getByLabelText('Título') as HTMLInputElement).value).toBe(
      'Laboratorio de Fabricación',
    );
    expect(
      (screen.getByLabelText('Descripción') as HTMLTextAreaElement).value,
    ).toBe('Prototipado rápido y corte láser');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('valida título obligatorio y pone el foco en el campo con error', async () => {
    const user = userEvent.setup();
    render(<EditCapabilityPage />);
    await waitFor(() => {
      expect(screen.getByLabelText('Título')).toBeDefined();
    });

    const tituloInput = screen.getByLabelText('Título');
    await user.clear(tituloInput);

    const guardarBtn = screen.getByRole('button', { name: 'Guardar cambios' });
    await user.click(guardarBtn);

    expect(screen.getByText('La capacidad necesita un título.')).toBeDefined();
    expect(document.activeElement).toBe(tituloInput);
    expect(updateCapability).not.toHaveBeenCalled();
  });

  it('guarda exitosamente y redirige a /capabilities', async () => {
    const user = userEvent.setup();
    render(<EditCapabilityPage />);
    await waitFor(() => {
      expect(screen.getByLabelText('Título')).toBeDefined();
    });

    const descInput = screen.getByLabelText('Descripción');
    await user.clear(descInput);
    await user.type(descInput, 'Descripción editada');

    const guardarBtn = screen.getByRole('button', { name: 'Guardar cambios' });
    await user.click(guardarBtn);

    await waitFor(() => {
      expect(updateCapability).toHaveBeenCalledWith('cap-1', {
        title: 'Laboratorio de Fabricación',
        description: 'Descripción editada',
        subjectType: 'organizacion',
        subjectUnit: null,
        taxonomyId: null,
      });
      expect(push).toHaveBeenCalledWith('/capabilities');
    });
  });

  it('informa en texto visible de que está compartida, y dice «la región», no «el ecosistema» (M8, I-6)', async () => {
    // `ecosistema` es el valor del wire; a la persona se le dice «la región».
    vi.mocked(getCapability).mockResolvedValue(
      mockCapacidad({ visibility: 'ecosistema' }),
    );
    render(<EditCapabilityPage />);
    await waitFor(() => {
      expect(screen.getByLabelText('Título')).toBeDefined();
    });
    expect(
      screen.getByText(/Esta capacidad está compartida con la región/i),
    ).toBeDefined();
    expect(document.body.textContent).not.toMatch(/ecosistema/i);
  });

  it('reservada a la institución: lo dice, y nombra el paso de compartir como «la región» (I-6)', async () => {
    render(<EditCapabilityPage />);
    await waitFor(() => {
      expect(screen.getByLabelText('Título')).toBeDefined();
    });
    expect(
      screen.getByText(/visible sólo para Universidad del Biobío\. Compartirla con la región es un paso aparte/i),
    ).toBeDefined();
    expect(document.body.textContent).not.toMatch(/ecosistema/i);
  });

  it('informa en texto visible sobre el reseteo de validada a declarada (I-13)', async () => {
    vi.mocked(getCapability).mockResolvedValue(
      mockCapacidad({ validationStatus: 'validada' }),
    );
    render(<EditCapabilityPage />);
    await waitFor(() => {
      expect(screen.getByLabelText('Título')).toBeDefined();
    });
    expect(
      screen.getByText(/volverá al estado «declarada» para ser validada nuevamente/i),
    ).toBeDefined();
  });

  it('bloquea edición si la capacidad no es propia (ownedByMe: false)', async () => {
    vi.mocked(getCapability).mockResolvedValue(
      mockCapacidad({ ownedByMe: false }),
    );
    render(<EditCapabilityPage />);
    await waitFor(() => {
      expect(
        screen.getByText('No tienes permisos para editar esta capacidad.'),
      ).toBeDefined();
    });
    expect(screen.queryByLabelText('Título')).toBeNull();
  });
});
