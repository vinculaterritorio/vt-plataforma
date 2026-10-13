/**
 * #329 · `NecesidadEnLectura` en la FICHA de una necesidad que no es propia.
 *
 * El componente nació para quien revisa la admisibilidad de un desafío: ahí la
 * necesidad es «de origen» y sus documentos se descargan (0081). En la ficha
 * `/needs/[id]` de una necesidad ajena el concilio del 13-10-2026 decidió sólo
 * lectura estricta: se lee el texto y nada más. Mismo bloque, otro modo.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { NecesidadEnLectura } from './NecesidadEnLectura';
import type { Need } from '@/services/needs';

expect.extend(toHaveNoViolations);

vi.mock('@/services/documents', () => ({ downloadNeedDocument: vi.fn() }));

const need: Need = {
  id: 'need-9',
  version: 1,
  title: 'Pérdida de fruta en poscosecha',
  description: 'Se pierde fruta por falta de frío en el packing.',
  originalText: 'se nos pudre la fruta',
  territory: 'Chillán',
  status: 'converted',
  visibility: 'private',
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
  organizationName: 'Agrícola Las Vegas Ltda.',
  ownedByActiveOrganization: false,
};

describe('#329 · NecesidadEnLectura, modo «ficha»', () => {
  it('se lee entera, con un título que no habla de «origen»', () => {
    render(<NecesidadEnLectura modo="ficha" need={need} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Lo que se registró' })).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'Necesidad de origen' })).toBeNull();
    expect(screen.getByText('Pérdida de fruta en poscosecha')).toBeDefined();
    expect(screen.getByText('Se pierde fruta por falta de frío en el packing.')).toBeDefined();
    expect(screen.getByText('Chillán')).toBeDefined();
  });

  it('no ofrece ni promete documentos', () => {
    const { container } = render(<NecesidadEnLectura modo="ficha" need={need} />);
    expect(screen.queryByRole('heading', { name: 'Documentos' })).toBeNull();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(container.textContent).not.toMatch(/descargar|documentos/i);
  });

  it('no repite quién la registró ni habla de un desafío: eso lo dice la cabecera de la ficha', () => {
    const { container } = render(
      <NecesidadEnLectura modo="ficha" need={{ ...need, organizationName: null }} />,
    );
    expect(container.textContent).not.toMatch(/presenta el desafío/);
  });

  it('teclado: no hay nada que enfocar; es un bloque de lectura', async () => {
    render(<NecesidadEnLectura modo="ficha" need={need} />);
    await userEvent.setup().tab();
    expect(document.activeElement).toBe(document.body);
  });

  it('pasa axe', async () => {
    const { container } = render(<NecesidadEnLectura modo="ficha" need={need} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
