/**
 * La lista de necesidades ofrece «Registrar necesidad» sólo a quien puede
 * registrar: representante empresarial EN una empresa (#333, decisión interina
 * I-4 del 07-10-2026).
 *
 * Es uno de los cuatro sitios donde el dueño veía el alta dentro de una
 * universidad. La página no pinta el botón: le dice a `NeedsList` si puede
 * (`canRegister`), y `NeedsList` ya tiene sus pruebas de qué hace con eso. Aquí
 * se mide lo que decide ESTA página, que es lo que cambió: qué le pasa.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import NeedsPage from './page';

const sesion = vi.hoisted(() => ({
  role: 'representante_empresarial',
  organizationKind: 'empresa' as string | undefined,
}));
const propsDeLaLista = vi.hoisted(() => ({ ultimas: null as null | Record<string, unknown> }));

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    loading: false,
    session: {
      platformAdmin: false,
      activeContext: {
        membershipId: 'm-1',
        organizationId: 'org-1',
        organizationName: 'Organización de prueba',
        role: sesion.role,
        ...(sesion.organizationKind === undefined
          ? {}
          : { organizationKind: sesion.organizationKind }),
      },
    },
  }),
}));
// La lista llama al API y no es el sujeto: se sustituye por un marcador que
// guarda lo que la página le pasó.
vi.mock('@/components/NeedsList', () => ({
  NeedsList: (props: Record<string, unknown>) => {
    propsDeLaLista.ultimas = props;
    return <div data-testid="lista" />;
  },
}));

beforeEach(() => {
  sesion.role = 'representante_empresarial';
  sesion.organizationKind = 'empresa';
  propsDeLaLista.ultimas = null;
});

const canRegister = () => {
  render(<NeedsPage />);
  expect(propsDeLaLista.ultimas, 'la página pintó la lista').not.toBeNull();
  return propsDeLaLista.ultimas!.canRegister;
};

describe('Necesidades · a quién se le ofrece registrar (#333)', () => {
  it('representante empresarial en una empresa: sí', () => {
    expect(canRegister()).toBe(true);
  });

  it.each(['universidad', 'operador', 'estado'])(
    'el MISMO rol en una organización de tipo %s: no',
    (tipo) => {
      sesion.organizationKind = tipo;
      expect(canRegister()).toBe(false);
    },
  );

  it('si el API no manda el tipo de la organización (uno anterior a #333): no', () => {
    sesion.organizationKind = undefined;
    expect(canRegister()).toBe(false);
  });

  it('un gestor institucional no registra, tampoco si la organización fuera una empresa', () => {
    sesion.role = 'gestor_institucional';
    expect(canRegister()).toBe(false);
  });
});

describe('Necesidades · una organización `estado` (#355, H1 y H2 del CONTRA)', () => {
  const props = () => {
    render(<NeedsPage />);
    return propsDeLaLista.ultimas!;
  };

  it('no se le ofrece el filtro de territorio (el API lo rechaza con 400) ni la descarga, que saldría vacía', () => {
    sesion.role = 'gestor_regional';
    sesion.organizationKind = 'estado';
    expect(props().conFiltroDeTerritorio).toBe(false);
    expect(props().canExport).toBe(false);
  });

  it('control: el mismo rol en una universidad sí descarga y sí filtra por territorio', () => {
    sesion.role = 'gestor_regional';
    sesion.organizationKind = 'universidad';
    expect(props().conFiltroDeTerritorio).toBe(true);
    expect(props().canExport).toBe(true);
  });
});

