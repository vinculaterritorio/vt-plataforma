/**
 * Sustituir una membresía — la búsqueda de la persona que entra (#310).
 *
 * Si la búsqueda fallaba, el `catch` dejaba la lista vacía y no decía nada:
 * quien buscaba a la sustituta veía un campo sin resultados y concluía que esa
 * persona no existía en la plataforma. «No se pudo buscar» no es «no existe».
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SubstituteMembership } from './SubstituteMembership';
import { searchPersons, type AdminMembership } from '@/services/memberships';

vi.mock('@/services/memberships', async (real) => ({
  ...(await real<Record<string, unknown>>()),
  searchPersons: vi.fn(),
  replaceMembership: vi.fn(),
}));

const buscar = vi.mocked(searchPersons);

const SALIENTE: AdminMembership = {
  membershipId: 'm-juan',
  personId: 'p-juan',
  fullName: 'Juan Pérez',
  role: 'representante_empresarial',
  status: 'active',
  validFrom: '2026-09-01T10:00:00Z',
};

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
  buscar.mockReset();
});

const escribir = (texto: string) =>
  fireEvent.change(screen.getByLabelText(/Quién sucede/), { target: { value: texto } });

describe('SubstituteMembership · buscar a la persona que entra', () => {
  it('si la búsqueda FALLA lo dice, y aclara que no significa que no exista', async () => {
    buscar.mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
    render(<SubstituteMembership membership={SALIENTE} onDone={() => {}} onCancel={() => {}} />);

    escribir('Ana');
    const nota = await screen.findByText(/No se pudo buscar personas/);
    expect(nota.closest('[role="status"]')?.textContent).toMatch(/No significa que no exista/);
  });

  it('si la búsqueda responde, no habla de fallo', async () => {
    buscar.mockResolvedValue({
      personas: [{ vtIdentityId: 'i-ana', fullName: 'Ana Soto' } as never],
      total: 1,
    });
    render(<SubstituteMembership membership={SALIENTE} onDone={() => {}} onCancel={() => {}} />);

    escribir('Ana');
    expect(await screen.findByRole('option', { name: 'Ana Soto' })).toBeDefined();
    expect(screen.queryByText(/No se pudo buscar personas/)).toBeNull();
  });

  it('al cambiar el texto, el aviso del fallo anterior se retira', async () => {
    buscar.mockRejectedValueOnce(new Error('caído'));
    render(<SubstituteMembership membership={SALIENTE} onDone={() => {}} onCancel={() => {}} />);

    escribir('Ana');
    await screen.findByText(/No se pudo buscar personas/);

    buscar.mockResolvedValue({ personas: [], total: 0 });
    escribir('Ana S');
    expect(screen.queryByText(/No se pudo buscar personas/)).toBeNull();
  });
});
