/**
 * `/contexto` — la pantalla donde la persona ELIGE con qué membresía trabaja.
 *
 * No tenía ninguna prueba de componente. La tocan dos hallazgos del CONTRA de
 * #337, y los dos son de lo que la pantalla le DICE a la persona:
 *
 *   · a quien no pertenece a ninguna organización le decía que pidiera acceso
 *     «a quien administra tu institución». Desde L-196 (decisión del dueño,
 *     07-10-2026) ningún rol de organización da membresías: sólo la
 *     administración de la plataforma.
 *
 * Los servicios están doblados: lo que se mide es lo que la pantalla pinta con
 * lo que el servidor le contesta. Que active una sola membresía sin preguntar
 * y que ofrezca varias sin elegir lo mide `e2e/pantallas.spec.ts`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import ContextoPage from './page';
import type { ContextOption } from '@/services/session';

const { estado, enrutador, activateContext } = vi.hoisted(() => {
  const estado = { contextos: [] as unknown[], reemplazos: [] as string[] };
  return {
    estado,
    // Estables, como los de verdad: la pantalla tiene un efecto que depende de ellos.
    enrutador: {
      push: () => undefined,
      replace: (destino: string) => {
        estado.reemplazos.push(destino);
      },
      refresh: () => undefined,
    },
    activateContext: vi.fn(async (_membershipId: string) => undefined),
  };
});

vi.mock('next/navigation', () => ({
  useRouter: () => enrutador,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({ activateContext }),
}));
vi.mock('@/services/session', () => ({
  getContexts: async () => estado.contextos as ContextOption[],
}));

beforeEach(() => {
  estado.contextos = [];
  estado.reemplazos.length = 0;
  activateContext.mockClear();
});

describe('/contexto · quien no pertenece a ninguna organización', () => {
  it('lee a quién pedir acceso: a la administración de la plataforma, no a «su institución» (L-196)', async () => {
    render(<ContextoPage />);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Todavía no perteneces a ninguna organización' }),
    ).toBeDefined();
    const principal = screen.getByRole('main').textContent ?? '';
    // Qué pasó.
    expect(principal).toContain('nadie te ha dado acceso a una organización todavía');
    // Qué hacer, y a quién: la única que da membresías.
    expect(principal).toContain('Pídeselo a quien administra la plataforma');
    expect(principal, 'sigue mandando a pedírselo a quien administra «tu institución»').not.toContain(
      'tu institución',
    );
    expect(principal).not.toMatch(/gestor/i);
    expect(activateContext).not.toHaveBeenCalled();
  });
});
