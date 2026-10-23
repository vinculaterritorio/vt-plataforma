/**
 * Buscar una persona y no encontrarla NO significa que no esté.
 *
 * La búsqueda corta en 10. Medido el 11-09-2026: «Gest» casaba 21 y la pantalla
 * enseñaba 10, en silencio. Quien busca a alguien, no lo ve y concluye que no
 * está dado de alta, da de alta un DUPLICADO — y esto es la pantalla de otorgar
 * membresías, así que el duplicado viene con permisos.
 *
 * Se prueba por los dos lados: que avisa cuando falta gente y que CALLA cuando
 * no. Un aviso permanente se ignora, y entonces deja de avisar.
 *
 * Esta prueba no existió hasta el 12-09-2026 y no por descuido: los componentes
 * de `@vt/ui` reventaban aquí con «React is not defined», porque
 * `apps/web/vitest.config.ts` no llevaba el plugin de react y el `jsx:
 * react-jsx` de su tsconfig no alcanza a los archivos de otro paquete.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AddMembershipModal } from './AddMembershipModal';

vi.mock('@/services/memberships', async (real) => ({
  ...(await real<Record<string, unknown>>()),
  searchPersons: vi.fn(),
  createMembership: vi.fn(),
}));

import { searchPersons } from '@/services/memberships';
const buscar = vi.mocked(searchPersons);

/** `showModal` no existe en jsdom. */
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn();
  HTMLDialogElement.prototype.close = vi.fn();
  buscar.mockReset();
});

const abrir = () =>
  render(
    <AddMembershipModal open onClose={() => {}} onSuccess={() => {}} onError={() => {}} />,
  );

const escribir = (texto: string) =>
  fireEvent.change(screen.getByLabelText(/buscar persona/i), { target: { value: texto } });

const personas = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ vtIdentityId: `id-${i}`, fullName: `Gestora ${i}` }));

describe('AddMembershipModal · la búsqueda dice cuántas hay', () => {
  it('avisa cuando hay más personas de las que caben', async () => {
    buscar.mockResolvedValue({ personas: personas(10), total: 21 });
    abrir();
    escribir('Gest');
    await waitFor(() => expect(screen.getByText(/se muestran 10 de 21/i)).toBeDefined());
  });

  it('y calla cuando están todas: un aviso permanente se ignora', async () => {
    buscar.mockResolvedValue({ personas: personas(3), total: 3 });
    abrir();
    escribir('Gest');
    await screen.findByText('Gestora 0');
    expect(screen.queryByText(/se muestran/i)).toBeNull();
  });

  it('si el total no consta, sigue avisando al llegar al tope', async () => {
    // `null` es «no sé cuántas hay» —la cabecera no llegó— y NO es cero. Callar
    // ahí sería afirmar que están todas justo cuando no se sabe.
    buscar.mockResolvedValue({ personas: personas(10), total: null });
    abrir();
    escribir('Gest');
    await waitFor(() => expect(screen.getByText(/se muestran las primeras 10/i)).toBeDefined());
  });
});

/*
 * #333 (decisión interina I-4): el diálogo ofrecía los tres roles del catálogo.
 * Ahora ofrece el del tipo de la organización, que le dice la pantalla que lo
 * abre con lo que manda el servidor en el contexto activo.
 */
describe('AddMembershipModal · el rol que se ofrece es el del tipo de la organización (#333)', () => {
  const opciones = () =>
    [...(screen.getByLabelText(/^Rol/) as HTMLSelectElement).options].map((o) => o.textContent);

  it.each([
    ['empresa', 'Representante empresarial'],
    ['universidad', 'Gestor institucional'],
    ['operador', 'Gestor regional'],
    ['estado', 'Gestor regional'],
    // 0118 (#005, #469): la organización territorial recibe el MISMO rol que la
    // Secretaría Técnica; lo que la distingue es el tipo, no un rol nuevo.
    ['territorial', 'Gestor regional'],
  ])('en una organización de tipo %s: sólo %s', (tipo, rol) => {
    render(
      <AddMembershipModal
        open
        organizationKind={tipo}
        onClose={() => {}}
        onSuccess={() => {}}
        onError={() => {}}
      />,
    );
    expect(opciones()).toEqual([rol]);
  });

  it('si el API no manda el tipo (uno anterior a #333) no ofrece ninguno, y lo dice', () => {
    render(<AddMembershipModal open onClose={() => {}} onSuccess={() => {}} onError={() => {}} />);
    expect(opciones()).toEqual([]);
    // Por texto y no por rol: el <dialog> de la prueba no está abierto de verdad
    // (`showModal` es un doble), así que su contenido no entra en el árbol accesible.
    expect(screen.getByText(/No se pudo comprobar el tipo de organización\. Recarga la página\./)).toBeTruthy();
  });
});
