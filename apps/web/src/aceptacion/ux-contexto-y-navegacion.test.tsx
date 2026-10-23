/**
 * Aceptación 1:1 — Ola 6 · requisitos UX P0 de contexto, navegación y búsqueda.
 *
 * Las aserciones se escriben contra la obligación y el criterio de
 * `tests/aceptacion/requisitos.json` (que viene de `definicion/`), no contra
 * la implementación. Lo que aquí se monta es el componente concreto que
 * ejerce cada obligación (chip de contexto, selector, navegación, buscador),
 * con los servicios doblados en el límite del API: el servidor sigue siendo
 * quien filtra por permisos; la web se mide sobre lo que él devuelve.
 *
 * Cubre: VT-UX-IAM-001, VT-UX-PR-001, VT-UX-CTX-001, VT-UX-CTX-002,
 * VT-UX-NAV-001, VT-UX-SRCH-001.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, act } from '@testing-library/react';
import { TopBar } from '@/components/TopBar';
import { ContextSwitcher } from '@/components/ContextSwitcher';
import { SideNav } from '@/components/SideNav';
import { BuscadorGlobal } from '@/components/BuscadorGlobal';
import type { ContextOption } from '@/services/session';

/* ── Sesión mutable: cada test fija la persona que le toca ─────────────── */

interface SesionDePrueba {
  displayName: string;
  platformAdmin: boolean;
  activeContext: {
    membershipId: string;
    organizationId: string;
    organizationName: string;
    organizationKind?: string;
    role: string;
  } | null;
}

const EMPRESA: NonNullable<SesionDePrueba['activeContext']> = {
  membershipId: 'm-emp',
  organizationId: 'org-emp',
  organizationName: 'Agrícola Las Vegas Ltda.',
  organizationKind: 'empresa',
  role: 'representante_empresarial',
};

const UNIVERSIDAD: NonNullable<SesionDePrueba['activeContext']> = {
  membershipId: 'm-uni',
  organizationId: 'org-uni',
  organizationName: 'Universidad Adventista de Chile',
  organizationKind: 'universidad',
  role: 'gestor_institucional',
};

let sesion: SesionDePrueba = {
  displayName: 'María Cortés',
  platformAdmin: false,
  activeContext: EMPRESA,
};

const activateContext = vi.fn();

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({ session: sesion, activateContext, loading: false }),
}));

/* El buscador de la barra se dobla a su frontera: nada de peticiones reales. */
const pedirBusqueda = vi.fn();
vi.mock('@/services/busqueda', () => ({ buscar: (...args: unknown[]) => pedirBusqueda(...args) }));

vi.mock('@/services/session', () => ({
  logout: vi.fn(async () => ({ logoutUrl: '/login' })),
  getContexts: vi.fn(),
}));

const empujar = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: empujar }),
  usePathname: () => '/mi-trabajo',
}));

import { getContexts } from '@/services/session';
const contextos = vi.mocked(getContexts);

/* El buscador se remonta al cambiar de contexto; aquí la clave es mutable. */
let claveDeContexto = 'clave-A';
vi.mock('@/contexts/clave-de-contexto', () => ({
  useClaveDeContexto: () => claveDeContexto,
}));

beforeEach(() => {
  sesion = { displayName: 'María Cortés', platformAdmin: false, activeContext: EMPRESA };
  activateContext.mockReset();
  pedirBusqueda.mockReset();
  contextos.mockReset();
  claveDeContexto = 'clave-A';
});

/* jsdom no implementa <dialog> nativo; el componente sólo lo abre y lo cierra. */
beforeEach(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
  }
});

/**
 * VT-UX-IAM-001 (P0) · «La interfaz debe mostrar el contexto activo y evitar
 * confusión entre organizaciones, ecosistemas o funciones».
 */
describe('VT-UX-IAM-001 · contexto activo visible y sin confusión entre organizaciones', () => {
  it('VT-UX-IAM-001 · el chip de la barra nombra la organización y el rol activos, con la etiqueta del catálogo', () => {
    render(<TopBar />);
    const chip = screen.getByRole('button', {
      name: /Contexto activo: Agrícola Las Vegas Ltda\., Representante empresarial/,
    });
    expect(within(chip).getByText('Agrícola Las Vegas Ltda.')).toBeDefined();
    // Con el tipo de la organización desde #469: el rol solo no distingue a
    // dos gestor_regional de tipos distintos.
    expect(within(chip).getByText('Representante empresarial · Empresa')).toBeDefined();
    // Un id de rol snake_case sería una fuga del modelo: se prohíbe en pantalla.
    expect(chip.textContent).not.toMatch(/representante_empresarial/);
  });

  it('VT-UX-IAM-001 · al cambiar de organización la barra declara la nueva: no mezcla datos de dos contextos', () => {
    const { rerender } = render(<TopBar />);
    expect(screen.getByRole('button', { name: /Contexto activo: Agrícola Las Vegas Ltda\./ }));

    sesion = { ...sesion, activeContext: UNIVERSIDAD };
    rerender(<TopBar />);

    const chip = screen.getByRole('button', {
      name: /Contexto activo: Universidad Adventista de Chile, Gestor institucional/,
    });
    expect(chip.textContent).toContain('Universidad Adventista de Chile');
    expect(chip.textContent, 'quedó resto del contexto anterior').not.toContain(
      'Agrícola Las Vegas',
    );
  });

  it('VT-UX-IAM-001 · sin contexto activo la barra no atribuye los datos a ninguna organización', () => {
    sesion = { ...sesion, activeContext: null };
    render(<TopBar />);
    const chip = screen.getByRole('button', { name: /Todavía no has elegido un contexto/ });
    expect(within(chip).getByText('Elegir contexto')).toBeDefined();
    expect(within(chip).getByText('Sin contexto activo')).toBeDefined();
    expect(chip.textContent, 'no se puede inventar una organización activa').not.toMatch(
      /Ltda|Universidad|Secretaría/,
    );
  });

  it('VT-UX-IAM-001 · la navegación declara de qué organización son los datos que se están viendo', () => {
    render(<SideNav />);
    expect(
      screen.getByText(/Estás viendo datos de/),
      'la navegación no dice de qué organización son los datos visibles',
    ).toBeDefined();
    expect(screen.getByText('Agrícola Las Vegas Ltda.')).toBeDefined();
  });
});

/**
 * VT-UX-CTX-001 (P0) · «Ofrecer selector de contexto cuando existan múltiples
 * ámbitos de actuación».
 */
describe('VT-UX-CTX-001 · selector de contexto con múltiples ámbitos', () => {
  const DOS_AMBITOS: ContextOption[] = [
    {
      membershipId: 'm-uni',
      organizationId: 'org-uni',
      organizationName: 'Universidad Adventista de Chile',
      organizationKind: 'universidad',
      role: 'gestor_institucional',
    },
    {
      membershipId: 'm-emp',
      organizationId: 'org-emp',
      organizationName: 'Agrícola Las Vegas Ltda.',
      organizationKind: 'empresa',
      role: 'representante_empresarial',
    },
  ];

  it('VT-UX-CTX-001 · con dos membresías ofrece las dos opciones y marca cuál está activa', async () => {
    sesion = { ...sesion, activeContext: EMPRESA };
    contextos.mockResolvedValue(DOS_AMBITOS);
    render(<ContextSwitcher onClose={() => {}} />);

    const universidad = await screen.findByRole('button', {
      name: 'Universidad Adventista de Chile, Gestor institucional · Universidad',
      hidden: true,
    });
    const empresa = await screen.findByRole('button', {
      name: 'Agrícola Las Vegas Ltda., Representante empresarial · Empresa',
      hidden: true,
    });

    expect(empresa.getAttribute('aria-pressed'), 'la opción activa no se marca').toBe('true');
    expect(universidad.getAttribute('aria-pressed')).toBe('false');
    expect(within(universidad).getByText('Universidad Adventista de Chile')).toBeDefined();
    expect(within(empresa).getByText('Agrícola Las Vegas Ltda.')).toBeDefined();
  });

  it('VT-UX-CTX-001 · elegir una opción activa exactamente esa membresía', async () => {
    contextos.mockResolvedValue(DOS_AMBITOS);
    render(<ContextSwitcher onClose={() => {}} />);

    const universidad = await screen.findByRole('button', {
      name: 'Universidad Adventista de Chile, Gestor institucional · Universidad',
      hidden: true,
    });
    fireEvent.click(universidad);

    await waitFor(() => expect(activateContext).toHaveBeenCalledWith('m-uni'));
    expect(activateContext).toHaveBeenCalledTimes(1);
  });

  it('VT-UX-CTX-001 · mientras los contextos cargan no afirma que no tienes ninguno', () => {
    contextos.mockReturnValue(new Promise(() => {}));
    render(<ContextSwitcher onClose={() => {}} />);
    expect(screen.getByRole('status', { hidden: true }).textContent).toContain('Cargando');
    expect(screen.queryByText(/No tienes organizaciones asignadas/)).toBeNull();
  });
});

/**
 * VT-UX-CTX-002 (P0) · «Diferenciar claramente contextos organizacionales o
 * regionales».
 */
describe('VT-UX-CTX-002 · diferenciar contextos organizacionales o regionales', () => {
  /*
   * La Secretaría Técnica regional (gestor_regional, organización operador) y
   * una empresa del territorio (representante_empresarial) son dos ámbitos con
   * funciones distintas: el selector tiene que poder distinguirlos de un
   * vistazo y para quien no ve la pantalla.
   */
  const REGIONAL_Y_EMPRESARIAL: ContextOption[] = [
    {
      membershipId: 'm-st',
      organizationId: 'org-st',
      organizationName: 'Secretaría Técnica de Ñuble',
      organizationKind: 'operador',
      role: 'gestor_regional',
      ecosystemId: 'eco-1',
      ecosystemName: 'Ecosistema Ñuble',
    },
    {
      membershipId: 'm-emp',
      organizationId: 'org-emp',
      organizationName: 'Agrícola Las Vegas Ltda.',
      organizationKind: 'empresa',
      role: 'representante_empresarial',
      ecosystemId: 'eco-1',
      ecosystemName: 'Ecosistema Ñuble',
    },
  ];

  it('VT-UX-CTX-002 · cada opción se anuncia con organización y función: la regional no se confunde con la empresarial', async () => {
    contextos.mockResolvedValue(REGIONAL_Y_EMPRESARIAL);
    render(<ContextSwitcher onClose={() => {}} />);

    const regional = await screen.findByRole('button', {
      name: 'Secretaría Técnica de Ñuble, Gestor regional · Operador',
      hidden: true,
    });
    const empresarial = await screen.findByRole('button', {
      name: 'Agrícola Las Vegas Ltda., Representante empresarial · Empresa',
      hidden: true,
    });

    // Nombres accesibles distintos: con lector de pantalla no hay ambigüedad.
    expect(regional.getAttribute('aria-label')).not.toBe(empresarial.getAttribute('aria-label'));
    // Y a la vista: cada opción dice su organización y su función.
    expect(within(regional).getByText('Gestor regional · Operador')).toBeDefined();
    expect(within(empresarial).getByText('Representante empresarial · Empresa')).toBeDefined();
    expect(
      within(regional).queryByText(/Representante empresarial/),
      'las funciones se mezclan entre opciones',
    ).toBeNull();
  });

  it('VT-UX-CTX-002 · el ecosistema de cada ámbito se ve dentro de su propia opción', async () => {
    contextos.mockResolvedValue(REGIONAL_Y_EMPRESARIAL);
    render(<ContextSwitcher onClose={() => {}} />);

    const regional = await screen.findByRole('button', {
      name: 'Secretaría Técnica de Ñuble, Gestor regional · Operador',
      hidden: true,
    });
    expect(within(regional).getByText('Ecosistema Ñuble')).toBeDefined();
  });
});

/**
 * VT-UX-NAV-001 (P0) · «Mostrar navegación según permisos y relevancia».
 */
describe('VT-UX-NAV-001 · navegación según permisos y relevancia', () => {
  const nav = () => screen.getByRole('navigation', { name: 'Principal' });
  const destinos = () =>
    within(nav())
      .getAllByRole('link')
      .map((a) => a.textContent?.trim());

  it('VT-UX-NAV-001 · la gestora institucional no ve las puertas de plataforma ni de administrar membresías', () => {
    sesion = { ...sesion, activeContext: UNIVERSIDAD };
    render(<SideNav />);

    expect(destinos(), 'se ofrece una puerta que el servidor va a negar').not.toContain(
      'Administrar membresías',
    );
    expect(destinos()).not.toContain('Personas');
    expect(destinos()).not.toContain('Panel de plataforma');
    // Y lo suyo sí lo ve: la navegación es la de su contexto, no un menú vacío.
    expect(destinos()).toContain('Membresías');
    expect(destinos()).toContain('Estructura');
  });

  it('VT-UX-NAV-001 · quien administra la plataforma ve el grupo Plataforma completo', () => {
    sesion = { displayName: 'Admin', platformAdmin: true, activeContext: null };
    render(<SideNav />);

    const grupo = screen.getByRole('group', { name: 'Plataforma' });
    const enlaces = within(grupo)
      .getAllByRole('link')
      .map((a) => a.textContent?.trim());
    expect(enlaces).toContain('Personas');
    expect(enlaces).toContain('Organizaciones');
    expect(enlaces).toContain('Panel de plataforma');
    expect(enlaces).toContain('Seguridad');
  });

  it('VT-UX-NAV-001 · «Registrar necesidad» sólo se ofrece al rol que puede registrarla', () => {
    sesion = { ...sesion, activeContext: EMPRESA };
    const { unmount } = render(<SideNav />);
    expect(
      screen.getByRole('link', { name: /Registrar necesidad/ }),
      'al representante empresarial no se le ofrece registrar',
    ).toBeDefined();
    unmount();

    sesion = { ...sesion, activeContext: UNIVERSIDAD };
    render(<SideNav />);
    expect(
      screen.queryByRole('link', { name: /Registrar necesidad/ }),
      'a la gestora institucional se le ofrece un camino que termina en 403',
    ).toBeNull();
  });

  it('VT-UX-NAV-001 · sin contexto caen las entradas que llevarían a un 403 y se ofrece elegir uno', () => {
    sesion = { ...sesion, activeContext: null };
    render(<SideNav />);

    const vistos = destinos();
    expect(vistos).toContain('Elegir contexto');
    // Sin inquilino no hay ejecutivo que gestionar: el grupo entero desaparece.
    expect(screen.queryByRole('group', { name: 'Ejecución' })).toBeNull();
    expect(vistos).not.toContain('Proyectos');
    expect(vistos).not.toContain('Capacidades');
  });
});

/**
 * VT-UX-PR-001 (P0) · «Organizar navegación prioritariamente por tareas y
 * objetivos, no por módulos técnicos».
 */
describe('VT-UX-PR-001 · navegación por tareas y objetivos, no por módulos técnicos', () => {
  it('VT-UX-PR-001 · los rótulos son tareas u objetos de trabajo y «Mi trabajo» abre la navegación', () => {
    sesion = { ...sesion, activeContext: UNIVERSIDAD };
    render(<SideNav />);

    const nav = screen.getByRole('navigation', { name: 'Principal' });
    const enlaces = within(nav).getAllByRole('link');
    expect(enlaces.length).toBeGreaterThan(0);

    const primerRotulo = enlaces[0]!.textContent?.trim();
    expect(primerRotulo, 'la primera entrada no es una tarea de arranque').toBe('Mi trabajo');

    for (const enlace of enlaces) {
      const rotulo = enlace.textContent?.trim() ?? '';
      expect(
        rotulo,
        `«${rotulo}» suena a módulo técnico, no a una tarea u objetivo`,
      ).not.toMatch(/^(M\d{2}|Módulo|Module|Admin|CRUD)/i);
      expect(enlace.getAttribute('href'), `«${rotulo}» apunta a una ruta de módulo`).not.toMatch(
        /\/m\d{2}/i,
      );
    }
  });

  it('VT-UX-PR-001 · los grupos se titulan por el trabajo que organizan', () => {
    sesion = { ...sesion, activeContext: UNIVERSIDAD };
    render(<SideNav />);

    const titulos = within(screen.getByRole('navigation', { name: 'Principal' }))
      .getAllByRole('heading', { level: 2 })
      .map((h) => h.textContent);
    for (const esperado of ['Territorio', 'Ejecución', 'Gestión', 'Tu cuenta']) {
      expect(titulos, `falta el grupo «${esperado}»`).toContain(esperado);
    }
  });
});

/**
 * VT-UX-SRCH-001 (P0) · «La búsqueda no revela metadatos de objetos no
 * autorizados».
 *
 * El filtro por permisos lo aplica el servidor (RLS + políticas): la web no
 * tiene otro catálogo que el que él devuelve. Lo que se mide aquí es la parte
 * que le toca a la interfaz: pinta exactamente la respuesta filtrada —ni un
 * objeto que el API retuvo ni un metadato que él no envió— y suelta lo que se
 * encontró bajo otro contexto cuando éste cambia.
 */
describe('VT-UX-SRCH-001 · la búsqueda no revela metadatos de objetos no autorizados', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const item = (over: Record<string, unknown> = {}) => ({
    tipo: 'need',
    etiqueta: 'Necesidad',
    id: 'n-1',
    titulo: 'Riego tecnificado para arándanos',
    contexto: 'draft',
    enlace: '/needs/n-1',
    ...over,
  });

  const escribir = async (texto: string) => {
    const campo = screen.getByRole('combobox');
    fireEvent.change(campo, { target: { value: texto } });
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
  };

  it('VT-UX-SRCH-001 · la lista pinta exactamente lo que el API devuelve filtrado: lo que retiene no aparece', async () => {
    /*
     * El servidor ya aplicó permisos: la respuesta contiene SOLO lo autorizado.
     * «Plan de expansión Andina» es de otra organización y el API lo retuvo;
     * la interfaz no puede mostrarlo porque no tiene de dónde sacarlo.
     */
    pedirBusqueda.mockResolvedValue({
      items: [item()],
      consulta: 'riego:*',
      minimo: 2,
    });
    render(<BuscadorGlobal />);
    await escribir('riego');

    const lista = await screen.findByRole('listbox', { name: 'Resultados' });
    const opciones = within(lista).getAllByRole('option');
    expect(opciones, 'se pintó algo que el API no devolvió').toHaveLength(1);
    expect(within(lista).getByText('Riego tecnificado para arándanos')).toBeDefined();
    expect(
      within(lista).queryByText(/Plan de expansión Andina/),
      'un objeto que el servidor filtró deja metadatos visibles',
    ).toBeNull();
    // Y lo que no hay, se dice sin inventar: la región en vivo cuenta la verdad.
    expect(screen.getByText('1 resultado')).toBeDefined();
  });

  it('VT-UX-SRCH-001 · cada resultado muestra sólo los metadatos que envía el servidor, en castellano', async () => {
    pedirBusqueda.mockResolvedValue({
      items: [item({ id: 'n-9', titulo: 'Secado de fruta para exportación', contexto: 'draft' })],
      consulta: 'secado:*',
      minimo: 2,
    });
    render(<BuscadorGlobal />);
    await escribir('secado');

    const lista = await screen.findByRole('listbox', { name: 'Resultados' });
    const opcion = within(lista).getByRole('option');
    // Etiqueta del tipo y estado: lo que el API mandó, traducido con el mapa
    // común de la casa —el valor crudo `draft` no se pinta.
    expect(within(opcion).getByText('Necesidad')).toBeDefined();
    expect(within(opcion).getByText('Borrador')).toBeDefined();
    expect(opcion.textContent, 'fuga del valor crudo de la columna').not.toMatch(/\bdraft\b/);
  });

  it('VT-UX-SRCH-001 · al cambiar de contexto se descartan los resultados hallados en el ámbito anterior', async () => {
    pedirBusqueda
      .mockResolvedValueOnce({
        items: [item({ id: 'n-priv', titulo: 'Necesidad interna de la universidad' })],
        consulta: 'necesidad:*',
        minimo: 2,
      })
      .mockResolvedValueOnce({
        items: [item({ id: 'n-otra', titulo: 'Riego por goteo en cerezos' })],
        consulta: 'necesidad:*',
        minimo: 2,
      });

    const { rerender } = render(<BuscadorGlobal />);
    await escribir('necesidad');
    const listaAntes = await screen.findByRole('listbox', { name: 'Resultados' });
    expect(within(listaAntes).getByText('Necesidad interna de la universidad')).toBeDefined();

    // La barra no se remonta al cambiar de contexto: el buscador suelta por su
    // cuenta lo que encontró para el ámbito anterior (#321) y repregunta.
    claveDeContexto = 'clave-B';
    rerender(<BuscadorGlobal />);
    await act(async () => {
      vi.advanceTimersByTime(300);
    });

    await waitFor(() => {
      const lista = screen.getByRole('listbox', { name: 'Resultados' });
      expect(
        within(lista).queryByText('Necesidad interna de la universidad'),
        'el resultado del contexto anterior sigue visible bajo el contexto nuevo',
      ).toBeNull();
    });
    expect(pedirBusqueda).toHaveBeenCalledTimes(2);
  });
});
