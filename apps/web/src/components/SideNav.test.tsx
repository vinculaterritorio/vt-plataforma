/**
 * La navegación — VT-UX-PR-001 y VT-UX-NAV-001.
 *
 * Estas pruebas fijan lo que el 13-09-2026 no existía y se acababa de arreglar,
 * porque nada impedía que volviera a perderse: la lista era PLANA y de TEXTO
 * PELADO, dieciséis rótulos del mismo peso sin una sola marca visual.
 *
 * No se prueba «que se vea bien» —eso no lo dice una prueba— sino las cuatro
 * cosas que sostienen que se vea bien y que un refactor puede tirar sin que
 * nadie se entere:
 *
 *   1. Cada destino lleva icono. La clase `.icon` de la hoja de estilos llevaba
 *      meses escrita y NINGÚN elemento la usaba; volver a quedarse sin iconos no
 *      rompería ni el tipado ni el build.
 *   2. Los grupos son encabezados de verdad (`<h2>`), no un `<div>` con aspecto
 *      de título. Es lo que deja saltar de sección con lector de pantalla.
 *   3. El icono NO es el nombre accesible: va `aria-hidden` y el rótulo sigue
 *      visible. Si alguien quitara el texto «para que quede más limpio», esto se
 *      pone rojo.
 *   4. La entrada activa se marca con `aria-current="page"` y no sólo con color.
 *
 * Y una quinta que es regla de casa: cero emojis como iconografía.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { SideNav } from './SideNav';

vi.mock('next/navigation', () => ({ usePathname: () => '/needs' }));

/**
 * La sesión es MUTABLE a propósito.
 *
 * Estaba congelada en una constante, así que estas pruebas sólo podían medir una
 * persona: gestora institucional, con contexto y sin capacidad de plataforma. La
 * navegación, en cambio, se arma con tres interruptores —`hasTenant`, el rol y
 * `platformAdmin`— y con una sola sesión no había forma de comprobar ninguno.
 * El defecto que esto vino a fijar el 14-09-2026 —que ni una de las diecisiete
 * entradas hablara de la propia cuenta— habría pasado igual con la sesión vieja.
 *
 * El mock lee la variable en cada render, no captura su valor: por eso el
 * `useSession` de abajo devuelve `sesion` y no una copia.
 */
interface SesionDePrueba {
  displayName: string;
  activeContext: {
    organizationId: string;
    organizationName: string;
    /** Como lo manda el servidor desde #333; un API anterior no lo trae. */
    organizationKind?: string;
    role: string;
  } | null;
  platformAdmin: boolean;
}

const GESTORA: SesionDePrueba = {
  displayName: 'Carla Muñoz',
  activeContext: {
    organizationId: 'org-1',
    organizationName: 'Universidad del Biobío',
    organizationKind: 'universidad',
    role: 'gestor_institucional',
  },
  platformAdmin: false,
};

const REPRESENTANTE: SesionDePrueba = {
  displayName: 'Rodrigo Pérez',
  activeContext: {
    organizationId: 'org-4',
    organizationName: 'Agrícola Las Vegas',
    organizationKind: 'empresa',
    role: 'representante_empresarial',
  },
  platformAdmin: false,
};

const SIN_CONTEXTO: SesionDePrueba = {
  displayName: 'Rodrigo Pérez',
  activeContext: null,
  platformAdmin: false,
};

let sesion: SesionDePrueba = GESTORA;

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({ session: sesion, loading: false }),
}));

beforeEach(() => {
  sesion = GESTORA;
});

const nav = () => screen.getByRole('navigation', { name: 'Principal' });

/** Los `href` de la navegación lateral, tal como los ve el navegador. */
const destinos = () =>
  within(nav())
    .getAllByRole('link')
    .map((a) => a.getAttribute('href'));

describe('la navegación del shell', () => {
  it('cada destino lleva su icono, y el icono no sustituye al rótulo', () => {
    render(<SideNav />);
    const enlaces = within(nav()).getAllByRole('link');
    expect(enlaces.length).toBeGreaterThan(0);

    for (const enlace of enlaces) {
      const icono = enlace.querySelector('svg');
      expect(icono, `«${enlace.textContent}» se quedó sin icono`).not.toBeNull();
      // Decorativo: el nombre accesible sale del texto, no del dibujo.
      expect(icono!.getAttribute('aria-hidden')).toBe('true');
      expect(enlace.textContent?.trim()).not.toBe('');
    }
  });

  it('los grupos son encabezados reales, no divs con pinta de título', () => {
    render(<SideNav />);
    const titulos = within(nav())
      .getAllByRole('heading', { level: 2 })
      .map((h) => h.textContent);
    // El primer bloque —«Mi trabajo»— va sin encabezado a propósito: es dónde se
    // empieza, no una categoría.
    expect(titulos).toContain('Territorio');
    expect(titulos).toContain('Ejecución');
    expect(titulos).toContain('Gestión');
    // «Tu cuenta» entra el 14-09-2026 y entra como los demás: un h2 de verdad,
    // no un div con pinta de título.
    expect(titulos).toContain('Tu cuenta');
  });

  it('no hay grupos vacíos: un encabezado sin destinos debajo es una promesa rota', () => {
    render(<SideNav />);
    for (const encabezado of within(nav()).getAllByRole('heading', { level: 2 })) {
      const grupo = encabezado.parentElement!;
      expect(
        grupo.querySelectorAll('a').length,
        `el grupo «${encabezado.textContent}» quedó sin destinos`,
      ).toBeGreaterThan(0);
    }
  });

  it('la entrada activa se anuncia con aria-current, no sólo con color', () => {
    render(<SideNav />);
    const actuales = within(nav())
      .getAllByRole('link')
      .filter((a) => a.getAttribute('aria-current') === 'page');
    expect(actuales).toHaveLength(1);
    expect(actuales[0]!.textContent).toContain('Necesidades');
  });

  it('cero emojis: la iconografía es un set, no caracteres sueltos', () => {
    render(<SideNav />);
    // Un emoji aquí sería el antipatrón «emojis como iconografía» de CLAUDE.md.
    // Se recorre punto de código a punto de código y no con una expresión
    // regular: el linter marca los rangos Unicode anchos como regex insegura, y
    // tiene razón — comparar números es más barato y no retrocede nunca.
    const esEmoji = (c: number) =>
      (c >= 0x1f300 && c <= 0x1faff) || (c >= 0x2600 && c <= 0x27bf);
    const hallado = [...(nav().textContent ?? '')].find((ch) => esEmoji(ch.codePointAt(0)!));
    expect(hallado, `hay un emoji en la navegación: ${hallado}`).toBeUndefined();
  });

  it('la tira del móvil lleva los mismos destinos y ningún encabezado', () => {
    render(<SideNav placement="bottom" />);
    const tira = screen.getByRole('navigation', { name: 'Principal móvil' });
    expect(within(tira).getAllByRole('link').length).toBeGreaterThan(0);
    // Títulos en una barra que se desplaza de lado son paradas que no llevan a
    // ninguna parte.
    expect(within(tira).queryAllByRole('heading')).toHaveLength(0);
  });
});

/**
 * La propia persona tiene puerta, y la postura del despliegue también.
 *
 * Medido el 14-09-2026 con Playwright sobre el producto en marcha: Rodrigo veía
 * trece enlaces, María catorce y Carla diecisiete, y NINGUNO era cuenta, sesión
 * ni seguridad. Estas cuatro pruebas fijan que no vuelva a perderse, y fijan
 * también el reparto: la cuenta es de cualquiera, la seguridad no.
 */
describe('la dirección 40 · acción primaria y tarjeta de contexto', () => {
  it('«Registrar necesidad» sólo lo ve quien PUEDE registrar', () => {
    /*
     * La dirección 40 lo describe «siempre visible», y aquí no lo es a
     * propósito: registrar necesidades es de la industria. Una gestora que
     * pulsara ese botón llegaría a `/needs/new` para que el API le contestara
     * `VT_AUTH_FORBIDDEN`, y un llamado a la acción que acaba en 403 es la
     * pantalla prometiendo lo que el servidor niega.
     */
    sesion = REPRESENTANTE;
    render(<SideNav />);
    const cta = within(nav()).getByRole('link', { name: /Registrar necesidad/ });
    expect(cta.getAttribute('href')).toBe('/needs/new');
  });

  it('la gestora institucional no lo ve, porque no puede registrar', () => {
    sesion = GESTORA;
    render(<SideNav />);
    expect(
      within(nav()).queryByRole('link', { name: /Registrar necesidad/ }),
    ).toBeNull();
  });

  /*
   * #333. Lo que el dueño vio en producción: el botón dentro de una
   * universidad. La membresía tenía el rol de quien registra —representante
   * empresarial— y la organización no era una empresa. El rol solo no basta.
   */
  it.each(['universidad', 'operador', 'estado'])(
    'con el rol de quien registra pero en una organización de tipo %s, NO lo ve',
    (tipo) => {
      sesion = {
        ...REPRESENTANTE,
        activeContext: { ...REPRESENTANTE.activeContext!, organizationKind: tipo },
      };
      render(<SideNav />);
      expect(
        within(nav()).queryByRole('link', { name: /Registrar necesidad/ }),
      ).toBeNull();
    },
  );

  it('si el API no manda el tipo de la organización (uno anterior a #333), NO se ofrece', () => {
    // Sin el campo no se sabe si es una empresa. No saberlo no autoriza a
    // pintar el botón: el servidor nuevo lo negaría y el viejo no debería darlo.
    const { organizationKind: _sinTipo, ...contextoSinTipo } = REPRESENTANTE.activeContext!;
    sesion = { ...REPRESENTANTE, activeContext: contextoSinTipo };
    render(<SideNav />);
    expect(
      within(nav()).queryByRole('link', { name: /Registrar necesidad/ }),
    ).toBeNull();
    // Y el resto del menú sigue ahí: lo que se quita es el alta, no la navegación.
    expect(within(nav()).getAllByRole('link').length).toBeGreaterThan(0);
  });

  it('la tarjeta del pie nombra la organización y enuncia la regla del contexto', () => {
    // «Cambiar de contexto recalcula permisos ya autorizados; no otorga nuevos»
    // vivía sólo en el aria-label del chip: quien mira la pantalla no lo leía.
    sesion = GESTORA;
    render(<SideNav />);
    const pie = within(nav()).getByText(/Estás viendo datos de/);
    expect(pie.textContent).toContain(GESTORA.activeContext!.organizationName);
    expect(pie.textContent).toMatch(/recalcula tus permisos/);
    expect(pie.textContent).toMatch(/no te da ninguno nuevo/);
  });

  it('sin contexto no se pinta la tarjeta: no hay organización que nombrar', () => {
    sesion = SIN_CONTEXTO;
    render(<SideNav />);
    expect(within(nav()).queryByText(/Estás viendo datos de/)).toBeNull();
  });

  it('no duplica el punto cuando la razón social ya termina en punto', () => {
    // «Agrícola Las Vegas Ltda.» + «.» daba «Ltda..». El nombre legal no se
    // recorta; lo que cambia es la puntuación de la frase, que sí es nuestra.
    sesion = {
      ...GESTORA,
      activeContext: { ...GESTORA.activeContext!, organizationName: 'Agrícola Las Vegas Ltda.' },
    };
    render(<SideNav />);
    expect(within(nav()).getByText(/Estás viendo datos de/).textContent).not.toContain('Ltda..');
  });
});

/**
 * La bandeja de procesos de la región (#331). La ve el gobierno regional —
 * gestor regional en una organización `estado` (I-2/I-3/I-4)— y nadie más:
 * la Secretaría Técnica comparte el rol pero no la fila de la tabla del dueño.
 */
describe('procesos de la región — la puerta del gobierno regional (#331)', () => {
  const GORE: SesionDePrueba = {
    displayName: 'Paola Soto',
    activeContext: {
      organizationId: 'org-gore',
      organizationName: 'Gobierno Regional de Ñuble',
      organizationKind: 'estado',
      role: 'gestor_regional',
    },
    platformAdmin: false,
  };

  it('gestor regional en un organismo del Estado la ve, bajo Territorio', () => {
    sesion = GORE;
    render(<SideNav />);
    const enlace = within(nav()).getByRole('link', { name: 'Procesos de la región' });
    expect(enlace.getAttribute('href')).toBe('/procesos');
  });

  it('la Secretaría Técnica —el MISMO rol en una organización operador— no la ve (I-2)', () => {
    sesion = {
      ...GORE,
      activeContext: { ...GORE.activeContext!, organizationKind: 'operador' },
    };
    render(<SideNav />);
    expect(within(nav()).queryByRole('link', { name: 'Procesos de la región' })).toBeNull();
  });

  it.each(['representante_empresarial', 'gestor_institucional'])(
    'otro rol (%s), aunque la organización sea del Estado: no la ve',
    (rol) => {
      sesion = {
        ...GORE,
        activeContext: { ...GORE.activeContext!, role: rol },
      };
      render(<SideNav />);
      expect(within(nav()).queryByRole('link', { name: 'Procesos de la región' })).toBeNull();
    },
  );

  it('gestor regional en otra organización (empresa, universidad): no la ve', () => {
    for (const tipo of ['empresa', 'universidad']) {
      sesion = {
        ...GORE,
        activeContext: { ...GORE.activeContext!, organizationKind: tipo },
      };
      const { unmount } = render(<SideNav />);
      expect(within(nav()).queryByRole('link', { name: 'Procesos de la región' })).toBeNull();
      unmount();
    }
  });

  it('si el API no manda el tipo de la organización, no se ofrece — y el resto del menú sigue', () => {
    const { organizationKind: _sinTipo, ...contextoSinTipo } = GORE.activeContext!;
    sesion = { ...GORE, activeContext: contextoSinTipo };
    render(<SideNav />);
    expect(within(nav()).queryByRole('link', { name: 'Procesos de la región' })).toBeNull();
    expect(within(nav()).getAllByRole('link').length).toBeGreaterThan(0);
  });
});

/**
 * Las cifras del territorio (#332 pieza D, I-11). La entrada es del gobierno
 * regional y de la plataforma; empresa, universidad y Secretaría Técnica no la
 * ven. La relación de observación no viaja en la sesión: un organismo del
 * Estado con el rol de su tipo y SIN relación (CORFO, SERCOTEC) ve la entrada
 * y el servidor le responde 403 — eso lo prueba la pantalla, no el menú.
 */
describe('cifras del territorio — la entrada del agregado (#332 pieza D)', () => {
  const ROTULO = 'Cifras del territorio';
  const GORE: SesionDePrueba = {
    displayName: 'Paola Soto',
    activeContext: {
      organizationId: 'org-gore',
      organizationName: 'Gobierno Regional de Ñuble',
      organizationKind: 'estado',
      role: 'gestor_regional',
    },
    platformAdmin: false,
  };

  it('el gobierno regional la ve, bajo Territorio, hacia /territorio/cifras', () => {
    sesion = GORE;
    render(<SideNav />);
    const enlace = within(nav()).getByRole('link', { name: ROTULO });
    expect(enlace.getAttribute('href')).toBe('/territorio/cifras');
    const territorio = within(nav()).getByRole('heading', { level: 2, name: 'Territorio' });
    expect(territorio.parentElement!.contains(enlace)).toBe(true);
  });

  it('la plataforma la ve, también sin contexto (6.7)', () => {
    sesion = { ...SIN_CONTEXTO, platformAdmin: true };
    render(<SideNav />);
    expect(within(nav()).getByRole('link', { name: ROTULO }).getAttribute('href')).toBe(
      '/territorio/cifras',
    );
  });

  it.each([
    ['una empresa', REPRESENTANTE],
    ['una universidad', GESTORA],
    [
      'la Secretaría Técnica (operador)',
      { ...GORE, activeContext: { ...GORE.activeContext!, organizationKind: 'operador' } },
    ],
    ['sin contexto y sin plataforma', SIN_CONTEXTO],
  ])('%s: no la ve', (_quien, s) => {
    sesion = s;
    render(<SideNav />);
    expect(within(nav()).queryByRole('link', { name: ROTULO })).toBeNull();
  });

  it('sin el tipo de la organización, no se ofrece', () => {
    const { organizationKind: _sinTipo, ...contextoSinTipo } = GORE.activeContext!;
    sesion = { ...GORE, activeContext: contextoSinTipo };
    render(<SideNav />);
    expect(within(nav()).queryByRole('link', { name: ROTULO })).toBeNull();
  });
});

describe('administrar membresías tiene puerta de menú (#255)', () => {
  // Desde #342 (decisión del dueño, L-196) ningún rol de organización administra
  // su organización: la puerta es de la administración de la plataforma, y sólo
  // donde tiene una membresía (opción A del 08-10).
  it('la administración de la plataforma, con membresía en la organización, ve /admin/memberships', () => {
    sesion = { ...GESTORA, platformAdmin: true };
    render(<SideNav />);
    expect(
      screen.getByRole('link', { name: 'Administrar membresías' }).getAttribute('href'),
    ).toBe('/admin/memberships');
  });

  it('una gestora institucional o regional ya no la ve: administrar no es de un rol de organización', () => {
    sesion = GESTORA;
    const { unmount } = render(<SideNav />);
    expect(destinos()).not.toContain('/admin/memberships');
    unmount();

    sesion = {
      ...GESTORA,
      activeContext: { ...GESTORA.activeContext!, role: 'gestor_regional' },
    };
    render(<SideNav />);
    expect(destinos()).not.toContain('/admin/memberships');
  });

  it('quien no puede no la ve: ni representante, ni plataforma sin rol', () => {
    sesion = REPRESENTANTE;
    const { unmount } = render(<SideNav />);
    expect(destinos()).not.toContain('/admin/memberships');
    unmount();

    // Plataforma sin rol en la organización: el API responde 403
    // VT_CONTEXT_INVALID. Ve «Membresías» (que le explica cómo salir), no ésta.
    sesion = {
      ...GESTORA,
      platformAdmin: true,
      activeContext: { ...GESTORA.activeContext!, role: '' },
    };
    render(<SideNav />);
    expect(destinos()).not.toContain('/admin/memberships');
  });
});

describe('la cuenta propia y la seguridad de la plataforma', () => {
  it('quien no administra la plataforma tiene su cuenta y no la postura del despliegue', () => {
    sesion = REPRESENTANTE;
    render(<SideNav />);

    expect(destinos()).toContain('/cuenta');
    expect(
      screen.getByRole('link', { name: 'Cuenta y sesión' }).getAttribute('href'),
    ).toBe('/cuenta');

    // Ni la entrada ni el grupo que la contiene: un encabezado «Plataforma» sin
    // nada debajo sería una puerta que se ve y no se abre.
    expect(destinos()).not.toContain('/admin/seguridad');
    expect(
      within(nav())
        .getAllByRole('heading', { level: 2 })
        .map((h) => h.textContent),
    ).not.toContain('Plataforma');
  });

  it('quien administra la plataforma tiene las dos, y «Seguridad» va dentro de Plataforma', () => {
    sesion = { ...GESTORA, platformAdmin: true };
    render(<SideNav />);

    expect(destinos()).toContain('/cuenta');
    expect(destinos()).toContain('/admin/seguridad');

    const encabezado = within(nav())
      .getAllByRole('heading', { level: 2 })
      .find((h) => h.textContent === 'Plataforma');
    expect(encabezado, 'no salió el grupo Plataforma').toBeDefined();

    const grupo = encabezado!.parentElement!;
    const dentro = [...grupo.querySelectorAll('a')].map((a) =>
      a.getAttribute('href'),
    );
    expect(dentro).toContain('/admin/seguridad');
    // El orden es parte de la decisión: operar (personas, altas), después
    // observar (postura, panel).
    expect(dentro.indexOf('/admin/seguridad')).toBeGreaterThan(
      dentro.indexOf('/admin'),
    );
    expect(dentro.indexOf('/admin/seguridad')).toBeLessThan(
      dentro.indexOf('/admin/dashboard'),
    );

    // Y «Cuenta y sesión» NO está ahí dentro: no es una herramienta de
    // plataforma, es de cualquiera.
    expect(dentro).not.toContain('/cuenta');
  });

  it('la firma de indicadores (#314 G4c) sólo la ve quien el guard deja firmar: platform.admin', () => {
    sesion = GESTORA;
    const { unmount } = render(<SideNav />);
    // Ni con contexto ni con rol de gestión: firmar es de plataforma.
    expect(destinos()).not.toContain('/admin/indicadores');
    unmount();

    sesion = { ...GESTORA, platformAdmin: true };
    render(<SideNav />);
    const encabezado = within(nav())
      .getAllByRole('heading', { level: 2 })
      .find((h) => h.textContent === 'Plataforma');
    const dentro = [...encabezado!.parentElement!.querySelectorAll('a')].map((a) =>
      a.getAttribute('href'),
    );
    expect(dentro).toContain('/admin/indicadores');
    // Con las de operar, antes de las de observar.
    expect(dentro.indexOf('/admin/indicadores')).toBeLessThan(dentro.indexOf('/admin/seguridad'));
    expect(
      screen.getAllByRole('link', { name: 'Firma de indicadores' })[0]!.getAttribute('href'),
    ).toBe('/admin/indicadores');
  });

  it('sin contexto activo la cuenta sigue estando: no depende de hasTenant', () => {
    sesion = SIN_CONTEXTO;
    render(<SideNav />);

    // Es el caso en el que más falta hace: la pantalla explica que no hay
    // contexto y por dónde se elige.
    expect(destinos()).toContain('/cuenta');
    // Comprobación de que el escenario es el que se cree: sin contexto no hay
    // estructura ni cifras.
    expect(destinos()).not.toContain('/units');
    expect(destinos()).not.toContain('/indicators');
  });

  it('«Tu cuenta» va después de «Gestión» y antes de «Plataforma»', () => {
    sesion = { ...GESTORA, platformAdmin: true };
    render(<SideNav />);

    const titulos = within(nav())
      .getAllByRole('heading', { level: 2 })
      .map((h) => h.textContent);

    expect(titulos.indexOf('Tu cuenta')).toBeGreaterThan(
      titulos.indexOf('Gestión'),
    );
    expect(titulos.indexOf('Tu cuenta')).toBeLessThan(
      titulos.indexOf('Plataforma'),
    );
  });
});

/**
 * Responsive — Alineación de breakpoints Shell/SideNav.
 *
 * Shell declara: <768 sin columna, 768-1279 riel 64px, ≥1280 columna 256px.
 * SideNav ahora declara: <768 tira móvil, ≥768 lateral.
 *
 * La regla es: .bottom display:flex SOLO en max-width:767px.
 * .nav visible desde min-width:768px.
 *
 * Los estilos responsivos viven en SideNav.module.css:
 * - @media (max-width: 767px): .nav display:none; .bottom display:flex
 * - @media (min-width: 768px): .nav visible con estilos de riel o completo
 */
describe('taxonomía de capacidades (#423)', () => {
  it('la administración de la plataforma ve /admin/taxonomia', () => {
    sesion = { ...GESTORA, platformAdmin: true };
    render(<SideNav />);
    expect(screen.getByRole('link', { name: 'Taxonomía' }).getAttribute('href')).toBe(
      '/admin/taxonomia',
    );
  });

  it.each([
    ['una universidad', GESTORA],
    ['una empresa', REPRESENTANTE],
    [
      'la Secretaría Técnica',
      {
        ...GESTORA,
        activeContext: { ...GESTORA.activeContext!, organizationKind: 'operador', role: 'gestor_regional' },
      },
    ],
  ])('%s no ve el enlace', (_quien, s) => {
    sesion = s;
    render(<SideNav />);
    expect(screen.queryByRole('link', { name: 'Taxonomía' })).toBeNull();
  });
});

describe('responsive — breakpoints SideNav', () => {
  it('placement="side" renderiza .nav para PC/tablet (≥768px)', () => {
    render(<SideNav placement="side" />);
    const nav = screen.getByRole('navigation', { name: 'Principal' });
    expect(nav.className).toContain('nav');
  });

  it('placement="bottom" renderiza .bottom para móvil (<768px)', () => {
    render(<SideNav placement="bottom" />);
    const nav = screen.getByRole('navigation', { name: 'Principal móvil' });
    expect(nav.className).toContain('bottom');
  });
});

