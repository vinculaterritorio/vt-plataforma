/**
 * /capabilities ofrece «Registrar una capacidad» y gestión sólo a quien puede:
 * gestor institucional EN una universidad (#330, decisión interina I-4 del 07-10-2026).
 *
 * Mismo patrón que /needs (#333): la página decide si ofrece y le pasa
 * `canManage` a CapabilitiesSearch.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import CapabilitiesPage from './page';

const sesion = vi.hoisted(() => ({
  role: 'gestor_institucional',
  organizationKind: 'universidad' as string | undefined,
}));
const propsDeLaBusqueda = vi.hoisted(() => ({ ultimas: null as null | Record<string, unknown> }));

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    loading: false,
    session: {
      platformAdmin: false,
      activeContext: {
        membershipId: 'm-1',
        organizationId: 'org-1',
        organizationName: 'Universidad del Biobío',
        role: sesion.role,
        ...(sesion.organizationKind === undefined
          ? {}
          : { organizationKind: sesion.organizationKind }),
      },
    },
  }),
}));

vi.mock('@/components/CapabilitiesSearch', () => ({
  CapabilitiesSearch: (props: Record<string, unknown>) => {
    propsDeLaBusqueda.ultimas = props;
    return <div data-testid="busqueda-capacidades" />;
  },
}));

beforeEach(() => {
  sesion.role = 'gestor_institucional';
  sesion.organizationKind = 'universidad';
  propsDeLaBusqueda.ultimas = null;
});

const renderPagina = () => {
  render(<CapabilitiesPage />);
  expect(propsDeLaBusqueda.ultimas, 'la página pintó el buscador').not.toBeNull();
  return {
    canManage: propsDeLaBusqueda.ultimas!.canManage,
    enlaceRegistrar: screen.queryByRole('link', { name: /Registrar una capacidad/i }),
  };
};

describe('Capacidades · a quién se le ofrece registrar y gestionar (#330)', () => {
  it('gestor institucional en una universidad: sí ofrece registrar y pasa canManage=true', () => {
    const { canManage, enlaceRegistrar } = renderPagina();
    expect(canManage).toBe(true);
    expect(enlaceRegistrar).not.toBeNull();
  });

  it('le pasa al listado la membresía del contexto activo: con ella recoge sólo el aviso de ESTE contexto (H-4)', () => {
    renderPagina();
    expect(propsDeLaBusqueda.ultimas!.membershipId).toBe('m-1');
  });

  it.each(['empresa', 'operador', 'estado'])(
    'el MISMO rol en una organización de tipo %s: no ofrece registrar y canManage=false',
    (tipo) => {
      sesion.organizationKind = tipo;
      const { canManage, enlaceRegistrar } = renderPagina();
      expect(canManage).toBe(false);
      expect(enlaceRegistrar).toBeNull();
    },
  );

  it('si el API no manda el tipo de la organización (uno anterior a #333): no ofrece registrar', () => {
    sesion.organizationKind = undefined;
    const { canManage, enlaceRegistrar } = renderPagina();
    expect(canManage).toBe(false);
    expect(enlaceRegistrar).toBeNull();
  });

  it('un representante empresarial no registra ni gestiona, tampoco en una universidad', () => {
    sesion.role = 'representante_empresarial';
    const { canManage, enlaceRegistrar } = renderPagina();
    expect(canManage).toBe(false);
    expect(enlaceRegistrar).toBeNull();
  });

  it('un gestor regional no registra ni gestiona, tampoco en una universidad', () => {
    sesion.role = 'gestor_regional';
    const { canManage, enlaceRegistrar } = renderPagina();
    expect(canManage).toBe(false);
    expect(enlaceRegistrar).toBeNull();
  });
});

describe('Capacidades · con quién se comparte, dicho a la persona (I-6)', () => {
  it('la cabecera dice «la región», no «el ecosistema»', () => {
    renderPagina();
    expect(
      screen.getByText(/las que otras han compartido con la región/i),
    ).toBeDefined();
    expect(document.body.textContent).not.toMatch(/ecosistema/i);
  });
});
