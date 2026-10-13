/**
 * Registrar capacidad (/capabilities/new) exige gestor institucional en una universidad
 * (#330, decisión interina I-4 del 07-10-2026).
 *
 * Si el usuario no tiene ese rol o esa organización, no ve el formulario y recibe
 * una explicación clara de qué pasó y qué hacer.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import NewCapabilityPage from './page';

expect.extend(toHaveNoViolations);
import { createCapability, listTaxonomy } from '@/services/capabilities';

const push = vi.hoisted(() => vi.fn());
const sesion = vi.hoisted(() => ({
  role: 'gestor_institucional',
  organizationKind: 'universidad' as string | undefined,
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/services/capabilities', () => ({
  createCapability: vi.fn(),
  listTaxonomy: vi.fn(async () => []),
}));

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    loading: false,
    session: {
      activeContext: {
        membershipId: 'm-1',
        organizationId: 'org-1',
        organizationName: 'Universidad del Biobío',
        role: sesion.role,
        ...(sesion.organizationKind === undefined
          ? {}
          : { organizationKind: sesion.organizationKind }),
      },
      platformAdmin: false,
    },
  }),
}));

beforeEach(() => {
  sesion.role = 'gestor_institucional';
  sesion.organizationKind = 'universidad';
  push.mockReset();
  vi.mocked(createCapability).mockReset().mockResolvedValue({ id: 'cap-1' } as never);
  vi.mocked(listTaxonomy).mockReset().mockResolvedValue([]);
});

describe('/capabilities/new · autorización (#330)', () => {
  it('gestor institucional en una universidad: sí ve el formulario', async () => {
    render(<NewCapabilityPage />);
    expect(screen.getByLabelText('Título')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Registrar capacidad' })).toBeDefined();
    expect(screen.queryByText(/El registro de capacidades corresponde a las universidades/)).toBeNull();
  });

  it('dice quién la verá al registrarla, y nombra el paso de compartir como «la región» (I-6)', () => {
    // Guardar no es publicar: nace visible sólo para la institución. Y el
    // alcance de compartir es la región, no «el ecosistema».
    const { container } = render(<NewCapabilityPage />);
    const texto = container.textContent ?? '';
    expect(texto).toMatch(/visible sólo para Universidad del Biobío\./);
    expect(texto).toMatch(/Validarla y compartirla con la región son pasos aparte\./);
    expect(texto).not.toMatch(/ecosistema/i);
  });

  it.each(['empresa', 'operador', 'estado'])(
    'gestor institucional en una organización de tipo %s: no ve el formulario y recibe aviso',
    (tipo) => {
      sesion.organizationKind = tipo;
      render(<NewCapabilityPage />);
      expect(screen.queryByLabelText('Título')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Registrar capacidad' })).toBeNull();
      expect(
        screen.getByText(/Las capacidades las registra y mantiene una universidad, y Universidad del Biobío no lo es/),
      ).toBeDefined();
      expect(screen.getByText(/cambia a ese contexto desde la barra superior/)).toBeDefined();
      expect(createCapability).not.toHaveBeenCalled();
    },
  );

  it('si el API no manda el tipo de la organización (uno anterior a #333), tampoco se ofrece', () => {
    sesion.organizationKind = undefined;
    render(<NewCapabilityPage />);
    expect(screen.queryByLabelText('Título')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Registrar capacidad' })).toBeNull();
    expect(
      screen.getByText(/No se pudo comprobar el tipo de organización\. Recarga la página\./),
    ).toBeDefined();
    expect(createCapability).not.toHaveBeenCalled();
  });

  it('un representante empresarial no ve el formulario, tampoco en una universidad', () => {
    sesion.role = 'representante_empresarial';
    render(<NewCapabilityPage />);
    expect(screen.queryByLabelText('Título')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Registrar capacidad' })).toBeNull();
    expect(
      screen.getByText(/El registro de capacidades corresponde a las universidades \(gestor institucional\)/),
    ).toBeDefined();
    expect(createCapability).not.toHaveBeenCalled();
  });

  it('un gestor regional no ve el formulario, tampoco en una universidad', () => {
    sesion.role = 'gestor_regional';
    render(<NewCapabilityPage />);
    expect(screen.queryByLabelText('Título')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Registrar capacidad' })).toBeNull();
    expect(
      screen.getByText(/El registro de capacidades corresponde a las universidades \(gestor institucional\)/),
    ).toBeDefined();
    expect(createCapability).not.toHaveBeenCalled();
  });
});

describe('/capabilities/new · teclado y axe tras pasar a la hoja propia (#344, criterios 8 y 12)', () => {
  it('axe sin violaciones con el formulario a la vista', async () => {
    const { container } = render(<NewCapabilityPage />);
    expect(screen.getByLabelText('Título')).toBeDefined();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('axe sin violaciones cuando no se ofrece el formulario', async () => {
    sesion.role = 'gestor_regional';
    const { container } = render(<NewCapabilityPage />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('una sola cabecera de primer nivel, la del sistema, y sin repetir el título en la línea de sitio', () => {
    render(<NewCapabilityPage />);
    const h1 = screen.getAllByRole('heading', { level: 1 });
    expect(h1.map((h) => h.textContent)).toEqual(['Registrar capacidad']);
    // Antes decía «Universidad del Biobío · Registrar capacidad».
    expect(screen.queryByText('Universidad del Biobío · Registrar capacidad')).toBeNull();
    expect(screen.getByText('Universidad del Biobío')).toBeDefined();
  });

  it('el tabulador recorre el formulario en el orden en que se ve', async () => {
    const user = userEvent.setup();
    render(<NewCapabilityPage />);
    const recorrido: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      await user.tab();
      const el = document.activeElement as HTMLElement;
      if (el === document.body) {
        recorrido.push('(fuera)');
        continue;
      }
      const etiqueta = el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent : null;
      recorrido.push((etiqueta ?? el.textContent ?? '').replace(/\s*\*.*$/, '').trim());
    }
    expect(recorrido).toEqual([
      '¿De quién es la capacidad?',
      'Título',
      'Descripción',
      'Registrar capacidad',
      '(fuera)',
    ]);
  });
});
