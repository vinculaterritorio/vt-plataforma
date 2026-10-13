/**
 * #329 · La bajada de «Necesidades» dice QUIÉN VE QUÉ, y no miente.
 *
 * Decía «Todas las de {organización}, en cualquier estado. Se ven sólo dentro
 * de la organización…». Desde #327 el listado trae también necesidades de otras
 * organizaciones (las convertidas de empresas de la región, a una universidad),
 * y una necesidad convertida de una empresa la leen las universidades de su
 * región: las dos frases eran falsas.
 *
 * La página no sabe si hay ajenas —eso lo sabe la lista, al cargar—, así que la
 * bajada tiene que ser verdad en los dos casos.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import NeedsPage from './page';

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    loading: false,
    session: {
      platformAdmin: false,
      activeContext: {
        membershipId: 'm-1',
        organizationId: 'org-1',
        organizationName: 'Universidad del Bío-Bío',
        role: 'gestor_institucional',
        organizationKind: 'universidad',
      },
    },
  }),
}));
vi.mock('@/components/NeedsList', () => ({ NeedsList: () => <div data-testid="lista" /> }));

const bajada = () => {
  const { container } = render(<NeedsPage />);
  expect(screen.getByRole('heading', { level: 1, name: 'Necesidades' })).toBeDefined();
  return (container.querySelector('header')?.textContent ?? '').replace(/\s+/g, ' ');
};

describe('#329 · Necesidades — la bajada dice quién ve qué', () => {
  it('ya no afirma que todas son de la organización ni que sólo se ven dentro de ella', () => {
    const texto = bajada();
    expect(texto).not.toMatch(/Todas las de Universidad del Bío-Bío/);
    expect(texto).not.toMatch(/Se ven sólo dentro de la organización/);
  });

  it('dice que cada fila nombra a su organización, y que lo ajeno sólo se lee', () => {
    const texto = bajada();
    expect(texto).toContain('Cada fila dice de qué organización es');
    expect(texto).toMatch(/de otras organizaciones se leen aquí sin poder cambiarlas/i);
  });

  it('dice quién lee las propias: la organización, y al convertirse, quién más', () => {
    const texto = bajada();
    expect(texto).toContain('Las de Universidad del Bío-Bío las ve sólo Universidad del Bío-Bío');
    expect(texto).toMatch(/universidades de su región/);
    expect(texto).toMatch(/Secretaría Técnica/);
    expect(texto).toMatch(/sin poder cambiarlas/);
  });
});
