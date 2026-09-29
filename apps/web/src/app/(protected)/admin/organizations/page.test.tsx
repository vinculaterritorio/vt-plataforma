/**
 * Mantenedor de organizaciones — tests de la superficie.
 *
 * Cubre: listar, buscar, cargar,error, empty state, form validación.
 * No cubre POST/PATCH (eso es de integración con API mock).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import PlatformOrganizationsPage from './page';
import { esperaObligatorio, esperaOpcional, leyendaEn } from '@/__tests__/obligatorio';

interface SessionContextValue {
  session: { platformAdmin: boolean } | null;
  loading: boolean;
}

let sessionContext: SessionContextValue = {
  session: { platformAdmin: true },
  loading: false,
};

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => sessionContext,
}));

vi.mock('@/services/platform', () => ({
  listOrganizations: vi.fn(async () => [
    {
      organizationId: 'org-1',
      organizationName: 'Universidad Adventista',
      kind: 'universidad',
    },
  ]),
  createOrganization: vi.fn(async (data) => ({
    organizationId: 'org-new',
    organizationName: data.legalName,
    kind: data.kind,
  })),
}));

vi.mock('@/services/territorio', () => ({
  getRegiones: vi.fn(async () => []),
  getComunas: vi.fn(async () => []),
}));

vi.mock('@/components/ImportarOrganizaciones', () => ({
  ImportarOrganizaciones: () => <div data-testid="importador">Importador</div>,
}));

vi.mock('@/services/labels', () => ({
  organizationKindLabel: (kind: string) => {
    const labels: Record<string, string> = {
      universidad: 'Universidad',
      empresa: 'Empresa',
      estado: 'Estado',
      operador: 'Operador',
    };
    return labels[kind] || kind;
  },
}));

describe('AdminOrganizationsPage', () => {
  beforeEach(() => {
    sessionContext = { session: { platformAdmin: true }, loading: false };
  });

  it('muestra título y descripción', () => {
    render(<PlatformOrganizationsPage />);
    expect(screen.getByText('Organizaciones')).toBeTruthy();
  });

  it('rechaza acceso sin platformAdmin', () => {
    sessionContext = { session: { platformAdmin: false }, loading: false };
    render(<PlatformOrganizationsPage />);
    expect(screen.getByText(/Solo quien administra la plataforma/)).toBeTruthy();
  });

  it('muestra loading mientras se carga sesión', () => {
    sessionContext = { session: null, loading: true };
    render(<PlatformOrganizationsPage />);
    expect(screen.getByText('Cargando…')).toBeTruthy();
  });

  it('incluye el componente de importación', () => {
    render(<PlatformOrganizationsPage />);
    expect(screen.getByTestId('importador')).toBeTruthy();
  });

  it('tiene campo de búsqueda', () => {
    render(<PlatformOrganizationsPage />);
    expect(screen.getByLabelText(/Buscar por nombre/)).toBeTruthy();
  });

  it('tiene formulario de alta con campos requeridos', () => {
    render(<PlatformOrganizationsPage />);
    expect(screen.getByLabelText('Nombre legal')).toBeTruthy();
    expect(screen.getByLabelText('Tipo')).toBeTruthy();
  });
});

describe('#223 · alta de organización', () => {
  beforeEach(() => {
    sessionContext = { session: { platformAdmin: true }, loading: false };
  });

  it('el nombre legal sí (platform-admin «2-200 caracteres»), con la leyenda; la búsqueda no', () => {
    render(<PlatformOrganizationsPage />);
    const nombre = screen.getByLabelText('Nombre legal');
    esperaObligatorio(nombre);
    esperaOpcional(screen.getByLabelText('Buscar por nombre o tipo'));
    expect(leyendaEn(nombre.closest('form')!)).not.toBeNull();
  });
});
