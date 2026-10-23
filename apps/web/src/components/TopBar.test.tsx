/**
 * El chip de contexto de la barra superior — data/roles.md §4.4 punto 3.
 *
 * Hay una sola cosa que fijar aquí y vale la prueba entera: el chip dice la
 * ETIQUETA del rol, no su identificador.
 *
 * Hasta el 14-09-2026 pintaba `ctx.role` a pelo, así que en TODAS las pantallas
 * del producto —el chip está en el shell— se leía «representante_empresarial»,
 * y lo mismo oía quien usa lector de pantalla, porque el `aria-label` repetía el
 * mismo valor. Un id snake_case es lo que se persiste y lo que viaja al
 * servidor; en pantalla es una fuga del modelo de datos.
 *
 * No se prueba con un rol inventado: se prueban los tres del catálogo, que son
 * los que existen (`ROLE_LABELS`). Y se prueba el caso raro —un rol que no está
 * en el catálogo— porque ahí la regla es que se enseñe el id crudo antes que
 * inventar una etiqueta bonita para algo que nadie definió.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import { TopBar, inicialesDe } from './TopBar';

expect.extend(toHaveNoViolations);

interface CtxDePrueba {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  organizationKind?: string;
  role: string;
}

let contexto: CtxDePrueba | null = null;

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: { displayName: 'Rodrigo Pérez', activeContext: contexto },
    loading: false,
  }),
}));

vi.mock('@/services/session', () => ({
  logout: vi.fn(async () => ({ logoutUrl: '/login' })),
}));

// El buscador pide al API en cuanto se teclea; aquí no es el sujeto de la
// prueba y montarlo de verdad sólo añadiría peticiones que nadie mira.
vi.mock('./BuscadorGlobal', () => ({
  BuscadorGlobal: () => null,
}));

const conRol = (role: string): CtxDePrueba => ({
  membershipId: 'm-1',
  organizationId: 'org-4',
  organizationName: 'Agrícola Las Vegas',
  role,
});

beforeEach(() => {
  contexto = conRol('representante_empresarial');
});

const chip = () => screen.getByRole('button', { name: /Contexto activo|elegido un contexto/ });

describe('el botón de cerrar sesión', () => {
  it('está presente en la barra (accesible en todos los breakpoints)', () => {
    render(<TopBar />);

    // El aria-label garantiza que quien usa lector de pantalla ve la acción.
    const logoutButtons = screen.getAllByRole('button', { name: /Cerrar sesión/ });
    expect(logoutButtons.length).toBeGreaterThan(0);
  });

  it('es accesible en todos los breakpoints (dos botones: texto e icono)', () => {
    render(<TopBar />);

    // Usa queryAllByRole porque en el HTML hay dos botones (texto e icono),
    // pero solo uno es visible según breakpoint. queryAll no falla si hay varios.
    const buttons = screen.queryAllByRole('button', { name: /Cerrar sesión/ });
    expect(buttons.length).toBeGreaterThan(0);
  });
});

describe('el chip de contexto', () => {
  it('enseña la etiqueta del catálogo, nunca el id snake_case', () => {
    render(<TopBar />);

    expect(screen.getByText('Representante empresarial')).toBeTruthy();
    expect(screen.queryByText('representante_empresarial')).toBeNull();
  });

  it('el nombre accesible tampoco lleva el id: lo que se lee es lo que se oye', () => {
    render(<TopBar />);

    const etiqueta = chip().getAttribute('aria-label') ?? '';
    expect(etiqueta).toContain('Representante empresarial');
    expect(etiqueta).not.toContain('representante_empresarial');
    // La regla de producto viaja con el chip: cambiar de contexto recalcula.
    expect(etiqueta).toContain('no otorga nuevos');
  });

  it('vale para los tres roles del catálogo, no sólo para uno', () => {
    for (const [id, esperado] of [
      ['gestor_institucional', 'Gestor institucional'],
      ['gestor_regional', 'Gestor regional'],
      ['representante_empresarial', 'Representante empresarial'],
    ] as const) {
      contexto = conRol(id);
      const { unmount } = render(<TopBar />);
      expect(screen.getByText(esperado), `${id} no se tradujo`).toBeTruthy();
      expect(screen.queryByText(id)).toBeNull();
      unmount();
    }
  });

  it('el chip dice el tipo junto al rol: el gestor territorial no se lee como la Secretaría Técnica (#469)', () => {
    contexto = { ...conRol('gestor_regional'), organizationKind: 'territorial' };
    const { unmount } = render(<TopBar />);
    expect(screen.getByText('Gestor regional · Organización territorial')).toBeTruthy();
    unmount();

    contexto = { ...conRol('gestor_regional'), organizationKind: 'operador' };
    render(<TopBar />);
    expect(screen.getByText('Gestor regional · Operador')).toBeTruthy();
  });

  it('axe sin violaciones con el tipo junto al rol (#469)', async () => {
    contexto = { ...conRol('gestor_regional'), organizationKind: 'territorial' };
    const { container } = render(<TopBar />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('un rol fuera del catálogo se enseña crudo antes que inventarle nombre', () => {
    contexto = conRol('rol_que_nadie_definio');
    render(<TopBar />);

    // `getRoleLabel` devuelve el id cuando no lo conoce. Que se vea feo es la
    // señal: significa que hay un rol en la base que el catálogo no contempla.
    expect(screen.getByText('rol_que_nadie_definio')).toBeTruthy();
  });

  it('sin contexto elegido no se inventa ningún rol', () => {
    contexto = null;
    render(<TopBar />);

    expect(screen.getByText('Elegir contexto')).toBeTruthy();
    expect(screen.getByText('Sin contexto activo')).toBeTruthy();
  });
});

describe('las iniciales del chip y de la cuenta', () => {
  it('toma dos letras y descarta las partículas', () => {
    /*
     * «Universidad de Chile» daría «UD» si se cogieran las dos primeras
     * palabras, y lo que la gente reconoce es «UC». Las partículas no se
     * abrevian en ningún idioma en que esto se vaya a usar.
     */
    expect(inicialesDe('Universidad Adventista de Chile')).toBe('UA');
    expect(inicialesDe('Universidad de Chile')).toBe('UC');
    expect(inicialesDe('Secretaría Técnica de Vinculación Ñuble')).toBe('ST');
    expect(inicialesDe('María Fuentes')).toBe('MF');
  });

  it('con una sola palabra sale una letra, no un relleno', () => {
    expect(inicialesDe('Cibersecurity')).toBe('C');
  });

  it('sin nada utilizable no dibuja un signo raro: dibuja nada', () => {
    // Un «?» o un «—» dentro del avatar se lee como un error del sistema.
    expect(inicialesDe('   ')).toBe('');
    expect(inicialesDe('de la')).toBe('');
  });
});
