/**
 * `/canal-territorial/nueva` — el alta del gestor territorial (#005, US1).
 *
 * La vista no se ofrece si la sesión no es `gestor_regional` de una
 * organización territorial (`canUseCanalTerritorial`). El envío exige la
 * declaración FR-020, dice que guardar no publica y que el deseo no es la
 * visibilidad vigente, y el cuerpo no lleva `organizationId`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import NuevaNecesidadTerritorialPage from './page';
import { useSession } from '@/contexts/SessionContext';
import { crearNecesidadDelCanal } from '@/services/canal-territorial';

const push = vi.hoisted(() => vi.fn());
const sesion = vi.hoisted(() => ({
  role: 'gestor_regional',
  organizationKind: 'territorial' as string,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  notFound: () => {
    throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
  },
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: vi.fn(),
}));
vi.mock('@/services/canal-territorial', () => ({
  crearNecesidadDelCanal: vi.fn(),
}));
vi.mock('@/services/territorio', () => ({
  getRegiones: vi.fn(async () => [
    { codigo: '16', nombre: 'Ñuble', nombreCorto: 'Ñuble', orden: 10 },
  ]),
  getComunas: vi.fn(async () => [{ cut: '16101', nombre: 'Chillán', region: '16' }]),
  getComunasParaCombobox: vi.fn(async () => [
    { cut: '16101', nombre: 'Chillán', region: '16' },
  ]),
  getSectoresDelCanal: vi.fn(async () => [{ code: 'salud', name: 'Salud' }]),
}));

const enviar = vi.mocked(crearNecesidadDelCanal);

function conSesion() {
  vi.mocked(useSession).mockReturnValue({
    loading: false,
    session: {
      platformAdmin: false,
      activeContext: {
        membershipId: 'm-chillan',
        organizationId: 'org-chillan',
        organizationName: 'Corporación Territorial de Chillán',
        organizationKind: sesion.organizationKind,
        role: sesion.role,
      },
    },
  } as never);
}

beforeEach(() => {
  sesion.role = 'gestor_regional';
  sesion.organizationKind = 'territorial';
  push.mockReset();
  enviar.mockReset();
  enviar.mockResolvedValue({ id: 'need-1' } as never);
  conSesion();
});

async function elegir(nombre: string, opcion: string) {
  const campo = screen.getByRole('combobox', { name: nombre });
  await waitFor(() => expect((campo as HTMLInputElement).disabled).toBe(false));
  fireEvent.focus(campo);
  fireEvent.click(await screen.findByRole('option', { name: opcion }));
}

async function rellenarSinDeclarar(omitir?: 'Título' | 'Tipo de beneficiario' | 'Urgencia') {
  render(<NuevaNecesidadTerritorialPage />);
  if (omitir !== 'Título') {
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Agua en el canal' } });
  }
  await elegir('Región (opcional)', 'Ñuble');
  await elegir('Comuna (opcional)', 'Chillán');
  await elegir('Sector', 'Salud');
  if (omitir !== 'Tipo de beneficiario') await elegir('Tipo de beneficiario', 'Personas');
  if (omitir !== 'Urgencia') await elegir('Urgencia', 'Media');
  fireEvent.change(screen.getByLabelText('El problema, con tus palabras'), {
    target: { value: 'Cuesta llegar al centro de salud.' },
  });
  fireEvent.change(screen.getByLabelText('Correo de tu organización'), {
    target: { value: 'gestion@corporacionchillan.cl' },
  });
}

describe('/canal-territorial/nueva', () => {
  it('no se ofrece si el rol o el tipo no son los del canal', () => {
    sesion.role = 'gestor_institucional';
    sesion.organizationKind = 'universidad';
    conSesion();
    expect(() => render(<NuevaNecesidadTerritorialPage />)).toThrow(/404/);

    sesion.role = 'gestor_regional';
    sesion.organizationKind = 'empresa';
    conSesion();
    expect(() => render(<NuevaNecesidadTerritorialPage />)).toThrow(/404/);

    // Territorial, pero con otro rol: tampoco. Hacen falta los dos.
    sesion.role = 'gestor_institucional';
    sesion.organizationKind = 'territorial';
    conSesion();
    expect(() => render(<NuevaNecesidadTerritorialPage />)).toThrow(/404/);

    // Sin contexto activo no hay a quién atribuir el borrador.
    vi.mocked(useSession).mockReturnValue({
      loading: false,
      session: { platformAdmin: false, activeContext: null },
    } as never);
    expect(() => render(<NuevaNecesidadTerritorialPage />)).toThrow(/404/);
    expect(enviar).not.toHaveBeenCalled();
  });

  it('dice que guardar no publica y que el deseo no es la visibilidad vigente', () => {
    render(<NuevaNecesidadTerritorialPage />);
    expect(screen.getAllByText(/Guardar no publica/).length).toBeGreaterThan(0);
    expect(screen.getByText(/se guarda como deseo/)).toBeTruthy();
    expect(screen.getAllByText(/decide la visibilidad/).length).toBeGreaterThan(0);
  });

  it('sin la declaración no envía', async () => {
    await rellenarSinDeclarar();
    const boton = screen.getByRole('button', { name: 'Enviar borrador' });
    expect((boton as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(boton);
    expect(enviar).not.toHaveBeenCalled();
  });

  it.each(['Título', 'Tipo de beneficiario', 'Urgencia'] as const)(
    'sin %s no envía, aunque esté declarada (título del contrato; FR-016)',
    async (falta) => {
      await rellenarSinDeclarar(falta);
      fireEvent.click(
        screen.getByRole('checkbox', { name: /Declaro que esta información se entrega/ }),
      );
      const boton = screen.getByRole('button', { name: 'Enviar borrador' });
      expect((boton as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(boton);
      expect(enviar).not.toHaveBeenCalled();
    },
  );

  it('el alta no lleva organizationId', async () => {
    await rellenarSinDeclarar();
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Declaro que esta información se entrega/ }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Enviar borrador' }));
    await waitFor(() => expect(enviar).toHaveBeenCalledTimes(1));
    const [cuerpo] = enviar.mock.calls[0]!;
    expect(cuerpo).toMatchObject({
      title: 'Agua en el canal',
      communeCut: '16101',
      sectorCode: 'salud',
      beneficiaryKind: 'personas',
      urgency: 'media',
      contactEmail: 'gestion@corporacionchillan.cl',
      consent: true,
    });
    expect(cuerpo).not.toHaveProperty('organizationId');
  });
});
