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
 *   · cada opción se rotulaba con el IDENTIFICADOR del rol
 *     («representante_empresarial») y no con su etiqueta. Aquí importa más que
 *     en ningún otro sitio: quien tiene dos membresías en la misma
 *     organización sólo las distingue por el rol, y esta pantalla es donde
 *     elige con cuál entra.
 *
 * Los servicios están doblados: lo que se mide es lo que la pantalla pinta con
 * lo que el servidor le contesta. Que active una sola membresía sin preguntar
 * y que ofrezca varias sin elegir lo mide `e2e/pantallas.spec.ts`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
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

describe('/contexto · con varias membresías, dos de ellas en la MISMA organización', () => {
  // María, como en `db/seed-dev.sql`: gestora y representante en la UnACh, y
  // gestora regional en la Secretaría Técnica.
  const MARIA = [
    {
      membershipId: 'm-secretaria',
      organizationId: 'org-secretaria',
      organizationName: 'Secretaría Técnica Ñuble',
      role: 'gestor_regional',
    },
    {
      membershipId: 'm-unach-gestora',
      organizationId: 'org-unach',
      organizationName: 'Universidad Adventista de Chile',
      role: 'gestor_institucional',
    },
    {
      membershipId: 'm-unach-representante',
      organizationId: 'org-unach',
      organizationName: 'Universidad Adventista de Chile',
      role: 'representante_empresarial',
    },
  ];

  it('rotula cada opción con la ETIQUETA del rol, nunca con su identificador', async () => {
    estado.contextos = MARIA;
    render(<ContextoPage />);

    const opciones = await screen.findAllByRole('button');
    expect(opciones).toHaveLength(3);
    expect(within(opciones[0]!).getByText('Gestor regional')).toBeDefined();
    expect(within(opciones[1]!).getByText('Gestor institucional')).toBeDefined();
    expect(within(opciones[2]!).getByText('Representante empresarial')).toBeDefined();
    // Un identificador snake_case es lo que se guarda y se manda al servidor;
    // en pantalla es una fuga de la base (data/roles.md §4.4).
    expect(
      screen.getByRole('main').textContent,
      'la pantalla enseña el identificador del rol en vez de su etiqueta',
    ).not.toMatch(/[a-z]+_[a-z]+/);
  });

  it('las dos de la misma organización se distinguen por el rol, y se activa la que se pulsa', async () => {
    estado.contextos = MARIA;
    render(<ContextoPage />);

    const deLaUnach = (await screen.findAllByRole('button')).filter((opcion) =>
      opcion.textContent?.includes('Universidad Adventista de Chile'),
    );
    expect(deLaUnach).toHaveLength(2);
    // Mismo nombre de organización: lo único que las separa es el rol, legible.
    const representante = deLaUnach.find((opcion) => within(opcion).queryByText('Representante empresarial'));
    const gestora = deLaUnach.find((opcion) => within(opcion).queryByText('Gestor institucional'));
    expect(representante, 'no se distingue cuál es la de representante').toBeDefined();
    expect(gestora, 'no se distingue cuál es la de gestora').toBeDefined();
    expect(representante).not.toBe(gestora);

    fireEvent.click(representante!);
    // Lo que viaja es la MEMBRESÍA; la organización la pone el servidor (ADR-026).
    await waitFor(() => expect(activateContext.mock.calls).toEqual([['m-unach-representante']]));
    await waitFor(() => expect(estado.reemplazos).toEqual(['/mi-trabajo']));
  });
});
