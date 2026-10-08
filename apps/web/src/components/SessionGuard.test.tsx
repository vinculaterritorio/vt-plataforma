/**
 * SessionGuard — estado de carga accesible (#311).
 *
 * Durante la primera carga de sesión, pinta el marco (TopBar + frame),
 * anuncia la carga como región de estado (`role="status"`) y mantiene
 * un encabezado de nivel 1 accesible para cumplir axe sin violaciones.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import { SessionGuard } from './SessionGuard';

expect.extend(toHaveNoViolations);

let estadoSesion = {
  session: null as unknown,
  loading: true,
  error: null as unknown,
};

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => estadoSesion,
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/needs',
}));

vi.mock('./TopBar', () => ({
  TopBar: () => <header>VinculaTerritorio</header>,
}));

describe('SessionGuard · estado de carga accesible (#311)', () => {
  beforeEach(() => {
    estadoSesion = {
      session: null,
      loading: true,
      error: null,
    };
  });

  it('mientras carga la sesión anuncia role="status" y provee h1 accesible', () => {
    render(
      <SessionGuard>
        <p>Contenido protegido</p>
      </SessionGuard>,
    );

    const status = screen.getByRole('status');
    expect(status.textContent).toContain('Cargando tu sesión…');

    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.textContent).toBe('VinculaTerritorio');

    expect(screen.queryByText('Contenido protegido')).toBeNull();
  });

  it('axe sin violaciones durante la carga de sesión', async () => {
    const { container } = render(
      <SessionGuard>
        <p>Contenido protegido</p>
      </SessionGuard>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('con sesión activa renderiza a los hijos', () => {
    estadoSesion = {
      session: { identityId: 'id-1', displayName: 'Carla Muñoz' },
      loading: false,
      error: null,
    };

    render(
      <SessionGuard>
        <p>Contenido protegido</p>
      </SessionGuard>,
    );

    expect(screen.getByText('Contenido protegido')).toBeDefined();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
