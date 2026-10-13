/**
 * El retorno del acceso cuando el acceso NO se completó — S-001, WF-01.
 *
 * Lo que se mira aquí es a quién se manda a la persona cuando le falta el
 * acceso. Desde L-196 (decisión del dueño, 07-10-2026) ningún rol de
 * organización da membresías ni resuelve vinculaciones: sólo la administración
 * de la plataforma. Esta pantalla seguía mandando a quien administraba la
 * institución (N4 del CONTRA de #337).
 *
 * El barrido de todo el árbol está en `__tests__/quien-da-acceso.test.ts`, que
 * dice lo que ningún texto puede decir. Esto dice lo que ESTOS dos dicen, en
 * pantalla. Lo que la pantalla hace cuando el acceso sí se completó —a dónde
 * manda, y que el proveedor no abra un contexto por detrás— está en
 * `__tests__/ultimo-contexto.test.tsx`.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import CallbackPage from './page';

const { ruta, enrutador } = vi.hoisted(() => ({
  ruta: { parametros: '' },
  // Uno solo, como el de Next: el efecto de la pantalla depende de él.
  enrutador: { replace: () => undefined, push: () => undefined },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => enrutador,
  useSearchParams: () => new URLSearchParams(ruta.parametros),
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({ refreshSession: async () => null }),
}));

describe('retorno del acceso · a quién se manda cuando falta el acceso (L-196)', () => {
  it.each([
    { codigo: 'VT_AUTH_NO_MEMBERSHIP', quePaso: /todavía no pertenece a ninguna organización/ },
    { codigo: 'VT_AUTH_LINK_PENDING', quePaso: /coincide con una identidad existente/ },
  ])('$codigo: dice qué pasó y manda a la administración de la plataforma', async ({ codigo, quePaso }) => {
    ruta.parametros = `status=error&code=${codigo}`;
    render(<CallbackPage />);

    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toMatch(quePaso);
    expect(aviso.textContent).toContain('quien administra la plataforma');
    expect(aviso.textContent).not.toMatch(/tu instituci[oó]n|gestor/i);
    // Nunca el código (CLAUDE.md, «Reglas de producto»).
    expect(aviso.textContent).not.toContain('VT_');
    // Y la salida sigue ahí.
    expect(screen.getByRole('link', { name: 'Volver a la pantalla de acceso' })).toBeDefined();
  });
});
