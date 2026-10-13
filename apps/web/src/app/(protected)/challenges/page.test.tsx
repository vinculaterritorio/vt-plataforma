/**
 * /challenges vacía — la salida depende del ROL del contexto activo (#224).
 *
 * La lista recibe `canConvert` y la página lo calcula con `canConvertNeed`,
 * espejo de la policy `need.convert` de `policy.guard.ts` (NEED_UPDATE_ROLES:
 * representante empresarial y gestor institucional). Se prueba la PÁGINA y no
 * sólo la lista porque el cableado es justo lo que se rompe en silencio: una
 * lista que sabe ofrecer la salida y una página que nunca se lo pide dejan el
 * callejón como estaba.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import ChallengesPage from './page';
import { useSession } from '@/contexts/SessionContext';
import { listChallenges } from '@/services/challenges';

vi.mock('@/contexts/SessionContext', () => ({ useSession: vi.fn() }));
vi.mock('@/services/challenges', async () => {
  const real = await vi.importActual<typeof import('@/services/challenges')>(
    '@/services/challenges',
  );
  // 0089: la lista pide además los desafíos a los que la organización fue
  // invitada. Aquí ninguna: lo que se mide es el vacío de los propios.
  return { ...real, listChallenges: vi.fn(), listInvitedChallenges: vi.fn(async () => []) };
});
vi.mock('next/link', () => ({
  default: ({ href, children, ...resto }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...resto}>
      {children}
    </a>
  ),
}));

const conRol = (role: string) => ({
  loading: false,
  session: {
    platformAdmin: false,
    activeContext: {
      membershipId: 'm-1',
      organizationId: 'o-1',
      organizationName: 'Agrícola San Carlos',
      role,
    },
  },
});

const SALIDA = 'Elegir una necesidad para convertir';

beforeEach(() => {
  vi.mocked(listChallenges).mockReset();
  vi.mocked(listChallenges).mockResolvedValue([]);
});

describe('/challenges vacía — salida según el rol', () => {
  it.each(['representante_empresarial', 'gestor_institucional'])(
    '%s (need.convert) ve el enlace a /needs',
    async (rol) => {
      vi.mocked(useSession).mockReturnValue(conRol(rol) as never);
      render(<ChallengesPage />);

      const salida = await screen.findByRole('link', { name: SALIDA });
      expect(salida.getAttribute('href')).toBe('/needs');
    },
  );

  it('gestor_regional (sin need.convert) no ve el enlace: el API le respondería 403', async () => {
    vi.mocked(useSession).mockReturnValue(conRol('gestor_regional') as never);
    render(<ChallengesPage />);

    await screen.findByRole('status');
    expect(screen.queryByRole('link', { name: SALIDA })).toBeNull();
    expect(screen.getByText(/quien tiene rol de Representante empresarial o Gestor institucional/)).toBeDefined();
  });
});
