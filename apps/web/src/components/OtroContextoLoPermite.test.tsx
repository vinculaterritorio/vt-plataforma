/**
 * El aviso «puedes desde otro contexto», por sus cinco lados.
 *
 * Las que importan son las que comprueban lo que NO dice: que no afirma que no
 * hay salida cuando no ha podido comprobarlo, y que no ofrece el contexto en el
 * que ya estás —que sería ofrecer volver al sitio donde te acaban de decir que
 * no.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import { OtroContextoLoPermite } from './OtroContextoLoPermite';

const getContexts = vi.fn();
const activateContext = vi.fn();
let sesion: unknown = {
  activeContext: { membershipId: 'm-industria', organizationId: 'o1', role: 'representante_empresarial' },
};

vi.mock('@/services/session', () => ({
  getContexts: (...a: unknown[]) => getContexts(...a),
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({ session: sesion, activateContext }),
}));

const GESTORES = ['gestor_institucional', 'gestor_regional'] as const;

const CONTEXTOS = [
  {
    membershipId: 'm-industria',
    organizationId: 'o1',
    organizationName: 'Universidad Adventista de Chile',
    role: 'representante_empresarial',
  },
  {
    membershipId: 'm-gestora',
    organizationId: 'o1',
    organizationName: 'Universidad Adventista de Chile',
    role: 'gestor_institucional',
  },
  {
    membershipId: 'm-regional',
    organizationId: 'o2',
    organizationName: 'Secretaría Técnica Ñuble',
    role: 'gestor_regional',
  },
];

describe('OtroContextoLoPermite', () => {
  beforeEach(() => {
    getContexts.mockReset();
    activateContext.mockReset();
    sesion = {
      activeContext: { membershipId: 'm-industria', organizationId: 'o1', role: 'representante_empresarial' },
    };
  });

  it('el caso de María: dice cuáles de sus contextos sí pueden, con nombre humano', async () => {
    getContexts.mockResolvedValue(CONTEXTOS);
    render(<OtroContextoLoPermite rolesQuePermiten={GESTORES} accion="administrar membresías" />);

    expect(
      await screen.findByRole('button', { name: /gestor institucional en universidad adventista/i }),
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: /gestor regional en secretaría técnica ñuble/i }),
    ).toBeDefined();

    // El rol se dice en castellano, no con el identificador de la base.
    expect(
      screen.queryByText(/gestor_institucional/),
      'enseñó el identificador crudo del catálogo a una persona',
    ).toBeNull();
  });

  it('NO ofrece el contexto en el que ya estás', async () => {
    // Sería mandar de vuelta al sitio donde acaban de decirte que no.
    getContexts.mockResolvedValue(CONTEXTOS);
    render(<OtroContextoLoPermite rolesQuePermiten={['representante_empresarial']} accion="registrar necesidades" />);

    expect(
      await screen.findByText(/ninguno de tus contextos permite registrar necesidades/i),
    ).toBeDefined();
  });

  it('si de verdad ninguno sirve, lo dice: cerrar la puerta con claridad ahorra la búsqueda', async () => {
    getContexts.mockResolvedValue([CONTEXTOS[0]]);
    render(<OtroContextoLoPermite rolesQuePermiten={GESTORES} accion="administrar membresías" />);

    expect(
      await screen.findByText(/ninguno de tus contextos permite administrar membresías/i),
    ).toBeDefined();
  });

  it('si no se pudo comprobar, NO afirma que no hay ninguno', async () => {
    // El defecto de `.catch(() => [])`: un fallo disfrazado de buena noticia.
    getContexts.mockRejectedValue(new Error('se cayó la red'));
    render(<OtroContextoLoPermite rolesQuePermiten={GESTORES} accion="administrar membresías" />);

    expect(await screen.findByText(/no se pudo comprobar/i)).toBeDefined();
    expect(
      screen.queryByText(/ninguno de tus contextos/i),
      'un fallo se leyó como «no tienes ninguno»',
    ).toBeNull();
  });

  it('mientras comprueba no afirma nada', async () => {
    let resolver: (v: unknown) => void = () => {};
    getContexts.mockReturnValue(new Promise((r) => { resolver = r; }));
    const { container } = render(
      <OtroContextoLoPermite rolesQuePermiten={GESTORES} accion="administrar membresías" />,
    );

    // Un «ninguno» que aparece medio segundo y luego se desmiente es peor que
    // esperar callado.
    expect(container.textContent?.trim(), 'afirmó algo antes de saberlo').toBe('');
    resolver(CONTEXTOS);
    await waitFor(() => expect(container.textContent?.trim()).not.toBe(''));
  });

  it('el botón lleva al contexto elegido', async () => {
    getContexts.mockResolvedValue(CONTEXTOS);
    activateContext.mockResolvedValue(undefined);
    render(<OtroContextoLoPermite rolesQuePermiten={GESTORES} accion="administrar membresías" />);

    const boton = await screen.findByRole('button', {
      name: /gestor institucional en universidad adventista/i,
    });
    await act(async () => {
      fireEvent.click(boton);
    });
    expect(activateContext).toHaveBeenCalledWith('m-gestora');
  });

  it('y si el cambio falla, se dice: no se queda como si nada', async () => {
    getContexts.mockResolvedValue(CONTEXTOS);
    activateContext.mockRejectedValue(new Error('Tu sesión expiró.'));
    render(<OtroContextoLoPermite rolesQuePermiten={GESTORES} accion="administrar membresías" />);

    const boton = await screen.findByRole('button', {
      name: /gestor regional en secretaría técnica ñuble/i,
    });
    await act(async () => {
      fireEvent.click(boton);
    });
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Tu sesión expiró.');
  });
});
