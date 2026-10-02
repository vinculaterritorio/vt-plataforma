/**
 * /admin — cada sección tiene su propio nombre y su propio ancla (EP-5, #308).
 *
 * «Acción rápida» repetía el `id` y el `aria-labelledby` de «Consumo de IA»
 * (`consumo-ia` / `titulo-consumo-ia`): dos ids iguales en la página, el ancla
 * `#consumo-ia` con dos destinos, y un `aria-labelledby` que el navegador
 * resuelve contra el PRIMER id, así que la segunda región se anunciaba como
 * «Consumo de IA». Salió al quitar el `style` en línea de esa sección.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import PlatformAdminPage from './page';

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({ session: { platformAdmin: true }, loading: false }),
}));
vi.mock('@/components/AiUsagePanel', () => ({
  AiUsagePanel: () => <p>Panel de consumo</p>,
}));

describe('/admin · secciones', () => {
  it('ningún id se repite y el ancla «Consumo de IA» tiene un solo destino', () => {
    const { container } = render(<PlatformAdminPage />);
    const ids = [...container.querySelectorAll('[id]')].map((el) => el.id);
    expect(ids.length).toBeGreaterThan(3);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);

    const ancla = screen.getByRole('link', { name: 'Consumo de IA' });
    expect(ancla.getAttribute('href')).toBe('#consumo-ia');
    expect(container.querySelectorAll('#consumo-ia')).toHaveLength(1);
  });

  it('cada región se anuncia con SU título', () => {
    render(<PlatformAdminPage />);
    expect(screen.getByRole('region', { name: 'Consumo de IA' }).textContent).toContain(
      'Panel de consumo',
    );
    expect(screen.getByRole('region', { name: 'Acción rápida' }).textContent).toContain(
      'Las operaciones de mantenimiento',
    );
  });

  it('sin violaciones de axe', async () => {
    const { container } = render(<PlatformAdminPage />);
    expect((await axe(container)).violations).toEqual([]);
  });
});
