/**
 * #223 (VT-09) — lo obligatorio se marca igual en todos los formularios, y SÓLO
 * lo que el API rechaza vacío.
 *
 * Esta suite cubre las altas que no tenían archivo de prueba propio. Cada caso
 * cita la regla del API que lo justifica: marcar lo que el API acepta vacío es
 * prometer una regla que no existe (X-01), y no marcar lo que rechaza es dejar
 * que la persona lo descubra con un error.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { esperaObligatorio, esperaOpcional, leyendaEn } from './obligatorio';

const sesion = vi.hoisted(() => ({
  valor: {
    session: {
      platformAdmin: false,
      activeContext: {
        organizationId: 'org-1',
        organizationName: 'Agrícola Las Vegas Ltda.',
        // #333: registrar es rol Y tipo de organización. Sin el tipo —que manda
        // el servidor— `/needs/new` ya no pinta el formulario.
        organizationKind: 'empresa',
        role: 'representante_empresarial',
      },
    },
    loading: false,
  } as Record<string, unknown>,
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/contexts/SessionContext', () => ({ useSession: () => sesion.valor }));
vi.mock('@/services/needs', () => ({ createNeed: vi.fn() }));
vi.mock('@/services/projects', () => ({ createProject: vi.fn() }));
vi.mock('@/services/capabilities', () => ({
  createCapability: vi.fn(),
  listTaxonomy: vi.fn().mockResolvedValue([]),
}));
vi.mock('@/services/territorio', () => ({
  getRegiones: vi.fn().mockResolvedValue([]),
  getComunas: vi.fn().mockResolvedValue([]),
  getComunasParaCombobox: vi.fn().mockResolvedValue([]),
  getSectoresDelCanal: vi.fn().mockResolvedValue([{ code: 'agro', name: 'Agroindustria' }]),
  nombreDeComunaElegida: vi.fn(),
}));
vi.mock('@/services/units', () => ({
  listUnits: vi.fn().mockResolvedValue([]),
  createUnit: vi.fn(),
  deactivateUnit: vi.fn(),
  enArbol: () => [],
}));

import NewNeedPage from '@/app/(protected)/needs/new/page';
import NewProjectPage from '@/app/(protected)/projects/new/page';
import NewCapabilityPage from '@/app/(protected)/capabilities/new/page';
import UnitsPage from '@/app/(protected)/units/page';

function conRol(role: string, organizationKind = 'empresa') {
  const s = sesion.valor.session as { activeContext: { role: string; organizationKind: string } };
  s.activeContext.role = role;
  s.activeContext.organizationKind = organizationKind;
}

beforeEach(() => conRol('representante_empresarial', 'empresa'));

describe('#223 — indicador de obligatorio, formulario por formulario', () => {
  it('/needs/new: NADA es obligatorio — el API guarda un borrador sin título ni descripción (S-005)', () => {
    // need.service.ts crearNecesidad: `input.title ?? ""`, sin validación de
    // presencia. La pantalla lo dice: «Puedes guardarlo incompleto».
    render(<NewNeedPage />);
    esperaOpcional(screen.getByLabelText('Título'));
    esperaOpcional(screen.getByLabelText('Descripción'));
    // Sin asterisco a mano en la etiqueta: aed805a lo escribía en el texto.
    expect(screen.queryByText(/\*/)).toBeNull();
    expect(leyendaEn(document.body)).toBeNull();
  });

  it('/projects/new: el título sí (project.service «El proyecto necesita un título»), el resumen no', () => {
    render(<NewProjectPage />);
    esperaObligatorio(screen.getByLabelText('Título'));
    esperaOpcional(screen.getByLabelText('Resumen'));
    expect(leyendaEn(document.querySelector('form')!)).not.toBeNull();
  });

  it('/capabilities/new: título y, si es de una unidad, su nombre; descripción no', async () => {
    conRol('gestor_institucional', 'universidad');
    render(<NewCapabilityPage />);
    esperaObligatorio(screen.getByLabelText('Título'));
    esperaOpcional(screen.getByLabelText('Descripción'));
    expect(leyendaEn(document.querySelector('form')!)).not.toBeNull();
    fireEvent.change(screen.getByLabelText(/De quién es la capacidad/), {
      target: { value: 'unidad' },
    });
    // capability.service: «Una capacidad de unidad necesita el nombre de la unidad».
    esperaObligatorio(await screen.findByLabelText('Nombre de la unidad'));
  });

  it('/projects/new: al fallar validación marca aria-invalid y enfoca el título (#345)', async () => {
    const { createProject } = await import('@/services/projects');
    vi.mocked(createProject).mockRejectedValueOnce(new Error('El proyecto necesita un título.'));
    render(<NewProjectPage />);
    const input = screen.getByLabelText('Título');
    expect(input.getAttribute('aria-invalid')).not.toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Crear proyecto' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('El proyecto necesita un título.');
    });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(input);
  });

  it('/capabilities/new: al fallar validación marca aria-invalid y enfoca el primer campo con error (#345)', async () => {
    conRol('gestor_institucional', 'universidad');
    const { createCapability } = await import('@/services/capabilities');
    vi.mocked(createCapability).mockRejectedValueOnce(new Error('La capacidad necesita un título.'));
    render(<NewCapabilityPage />);
    const input = screen.getByLabelText('Título');
    expect(input.getAttribute('aria-invalid')).not.toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar capacidad' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('La capacidad necesita un título.');
    });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(input);
  });

  it('/units: el nombre sí, «cuelga de» no (vacío = raíz)', async () => {
    conRol('gestor_institucional');
    render(<UnitsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /\+ Nueva unidad/i }));
    const nombre = await screen.findByLabelText('Nombre de la unidad');
    esperaObligatorio(nombre);
    esperaOpcional(screen.getByLabelText('Cuelga de'));
    await waitFor(() => expect(leyendaEn(document.querySelector('form')!)).not.toBeNull());
  });
});
