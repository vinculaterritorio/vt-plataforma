/**
 * /admin/indicadores — la firma de un indicador (#314 G4c, I-31).
 *
 * Lo que se mide, con el API simulado en la frontera del servicio (`listDefinitions`
 * y `firmarDefinicion`; los ayudantes de piezas son los de verdad):
 *
 *  · las seis piezas que el API exige, cada una con forma y palabra;
 *  · que sólo una propuesta completa ofrece «Firmar», y que la incompleta dice
 *    qué falta; firmada y retirada sin acción, y retirada dice que es final;
 *  · el modal: qué queda fijo, que la firma no se rehace y quién firma;
 *  · 400 con `details[].field`, los tres 409, el 404 y el 403, traducidos;
 *  · que tras firmar se vuelve a pedir la lista (revalidar contra el servidor);
 *  · sin permiso de plataforma: la explicación, sin pedir nada al servidor;
 *  · teclado: el foco entra en «Cancelar» y vuelve al botón que abrió;
 *  · `axe` sin violaciones en lista y en modal.
 *
 * jsdom no implementa `showModal`/`close`: el apaño pone `open` y nada más. El
 * fondo inerte y el `::backdrop` los mide `e2e/dialogo.spec.ts` en un navegador.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import type { IndicatorDefinition } from '@/services/indicator-catalog';

const { ESTADO, servicio } = vi.hoisted(() => ({
  ESTADO: { session: null as unknown, loading: false },
  servicio: {
    listDefinitions: vi.fn(),
    firmarDefinicion: vi.fn(),
  },
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ESTADO,
}));
vi.mock('@/services/indicator-catalog', async (original) => ({
  ...((await original()) as object),
  listDefinitions: servicio.listDefinitions,
  firmarDefinicion: servicio.firmarDefinicion,
}));
// El catálogo M-0x bajo la firma tiene su propia suite; aquí no es el sujeto y
// también llama a `listDefinitions`, que inflaría el conteo de revalidación.
vi.mock('@/components/IndicatorCatalog', () => ({ IndicatorCatalog: () => null }));

import FirmaDeIndicadoresPage from './page';

const ADMIN = {
  identityId: 'id-carla',
  displayName: 'Carla Muñoz',
  platformAdmin: true,
  activeContext: {
    membershipId: 'm-1',
    organizationId: 'org-1',
    organizationName: 'Universidad del Biobío',
    role: 'gestor_institucional',
  },
};

const completa = (over: Partial<IndicatorDefinition> = {}): IndicatorDefinition => ({
  code: 'M-05',
  name: 'Conversión necesidad → desafío',
  description: null,
  formulaNumerator: 'necesidades con desafío en la ventana',
  formulaDenominator: 'necesidades creadas en la ventana',
  exclusions: 'archivadas antes de la ventana',
  windowLabel: 'mes calendario',
  freshnessHours: 24,
  unit: 'porcentaje',
  scopeLevel: 'organizacion',
  sourceRef: 'data/metricas.md §M-05',
  status: 'propuesta',
  signedAt: null,
  ...over,
});

/** Le faltan el denominador (sólo espacios cuenta como ausente) y la fuente. */
const incompleta = completa({
  code: 'M-07',
  name: 'Uso de la asistencia de IA',
  formulaDenominator: '   ',
  sourceRef: null,
});
const firmada = completa({
  code: 'M-03',
  name: 'Necesidades registradas',
  status: 'firmada',
  signedAt: '2026-10-01T12:00:00.000Z',
});
const retirada = completa({ code: 'M-01', name: 'Indicador viejo', status: 'retirada' });

const errorDelApi = (status: number, message: string, details: unknown[] = []) =>
  Object.assign(new Error(message), { status, code: 'X', details });

beforeEach(() => {
  ESTADO.session = ADMIN;
  ESTADO.loading = false;
  servicio.listDefinitions.mockReset();
  servicio.firmarDefinicion.mockReset();
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
});

const tarjeta = (code: string) => screen.getByTestId(`firma-${code}`);
const texto = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ');
const botonFirmar = (nombre: string) =>
  screen.getByRole('button', { name: `Firmar la fórmula de ${nombre}` });

async function montar(defs: IndicatorDefinition[]) {
  servicio.listDefinitions.mockResolvedValue(defs);
  const vista = render(<FirmaDeIndicadoresPage />);
  await screen.findByText(/^De \d+ definiciones/);
  return vista;
}

async function abrirYConfirmar(nombre: string) {
  const user = userEvent.setup();
  await user.click(botonFirmar(nombre));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sí, firmar la fórmula' }));
  return user;
}

describe('las piezas de cada propuesta', () => {
  it('cuenta las seis y dice de cada una si está escrita o falta, con forma y palabra', async () => {
    await montar([completa(), incompleta]);

    const lista = within(tarjeta('M-07')).getByRole('list', { name: /Piezas de/ });
    const filas = within(lista).getAllByRole('listitem').map(texto);
    expect(filas).toEqual([
      'Numeradorescrita',
      'Denominadorfalta',
      'Exclusionesescrita',
      'Ventanaescrita',
      'Frescuraescrita',
      'Fuentefalta',
    ]);
    expect(texto(tarjeta('M-07'))).toContain('Piezas para firmar: 4 de 6 escritas.');
    expect(texto(tarjeta('M-05'))).toContain('Piezas para firmar: 6 de 6 escritas.');
    // Forma, no sólo color: cada fila lleva su icono, decorativo.
    for (const icono of lista.querySelectorAll('svg')) {
      expect(icono.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('la completa ofrece firmar; la incompleta no, y dice qué le falta', async () => {
    await montar([completa(), incompleta]);
    expect(botonFirmar('Conversión necesidad → desafío')).toBeDefined();
    expect(within(tarjeta('M-07')).queryByRole('button')).toBeNull();
    expect(texto(tarjeta('M-07'))).toContain(
      'Todavía no se puede firmar: le falta el denominador y la fuente.',
    );
  });

  it('firmada y retirada, sin acción; la retirada dice que es final', async () => {
    await montar([firmada, retirada]);
    expect(within(tarjeta('M-03')).queryByRole('button')).toBeNull();
    expect(within(tarjeta('M-01')).queryByRole('button')).toBeNull();
    expect(texto(tarjeta('M-03'))).toContain('Firmada el');
    expect(texto(tarjeta('M-03'))).toContain('Una firma no se rehace');
    expect(texto(tarjeta('M-01'))).toContain('Retirada: es final.');
  });

  it('resume el catálogo contando, no afirmando', async () => {
    await montar([completa(), incompleta, firmada, retirada]);
    expect(screen.getByText(/^De 4 definiciones/).textContent).toBe(
      'De 4 definiciones: 2 propuestas (1 con sus seis piezas, listas para firmar), 1 firmadas y 1 retiradas.',
    );
  });
});

describe('el modal de lo irreversible', () => {
  it('dice quién firma, qué queda fijo y que la firma no se rehace', async () => {
    const user = userEvent.setup();
    await montar([completa()]);
    await user.click(botonFirmar('Conversión necesidad → desafío'));

    const dialogo = screen.getByRole('dialog');
    expect(within(dialogo).getByRole('heading', { level: 2 }).textContent).toBe(
      '¿Firmar la fórmula de «Conversión necesidad → desafío»?',
    );
    const descripcion = document.getElementById(dialogo.getAttribute('aria-describedby')!)!;
    expect(texto(descripcion)).toContain('Firmas tú, Carla Muñoz, con la identidad de esta sesión.');
    expect(texto(dialogo)).toContain('Una firma no se rehace ni se borra');
    expect(texto(dialogo)).toContain('ya no se pueden cambiar');
    // Lo que queda fijo, con su valor: las seis piezas y el código.
    expect(texto(dialogo)).toContain('Denominadornecesidades creadas en la ventana');
    expect(texto(dialogo)).toContain('Frescura24 horas');
    // El código técnico (M-05…) no se muestra: es jerga interna.
    expect(texto(dialogo)).not.toMatch(/\bM-0\d\b/);
    // No promete pantallas que no existen (X-01).
    expect(texto(dialogo)).not.toMatch(/podrás (editar|corregir)/);
  });

  it('confirmar firma ese código, cierra y revalida contra el servidor', async () => {
    await montar([completa()]);
    servicio.firmarDefinicion.mockResolvedValue(completa({ status: 'firmada' }));
    servicio.listDefinitions.mockResolvedValue([
      completa({ status: 'firmada', signedAt: '2026-10-19T12:00:00.000Z' }),
    ]);
    await abrirYConfirmar('Conversión necesidad → desafío');

    expect(servicio.firmarDefinicion).toHaveBeenCalledWith('M-05');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // La lista se pidió dos veces: al montar y después de firmar.
    expect(servicio.listDefinitions).toHaveBeenCalledTimes(2);
    expect(within(tarjeta('M-05')).queryByRole('button')).toBeNull();
    const aviso = await screen.findByRole('status');
    expect(texto(aviso)).toContain('Firmada: «Conversión necesidad → desafío»');
  });

  it('«Cancelar» no firma nada', async () => {
    const user = userEvent.setup();
    await montar([completa()]);
    await user.click(botonFirmar('Conversión necesidad → desafío'));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(servicio.firmarDefinicion).not.toHaveBeenCalled();
  });
});

describe('lo que responde el servidor, en «qué pasó y qué hacer»', () => {
  const nombre = 'Conversión necesidad → desafío';

  it('400: nombra las piezas de details[].field, sin el código ni el campo crudo', async () => {
    await montar([completa()]);
    servicio.firmarDefinicion.mockRejectedValue(
      errorDelApi(400, 'No se firma una definición incompleta…', [
        { field: 'exclusions' },
        { field: 'freshnessHours' },
        { field: 'campoDesconocido' },
      ]),
    );
    await abrirYConfirmar(nombre);

    const aviso = await screen.findByRole('alert');
    expect(texto(aviso)).toContain(`No se firmó «${nombre}»: está incompleta`);
    expect(texto(aviso)).toContain('Al servidor le falta las exclusiones y la frescura.');
    expect(texto(aviso)).toContain('Hay que completar esas piezas');
    expect(texto(aviso)).not.toMatch(/freshnessHours|exclusions|campoDesconocido|VT_/);
    expect(servicio.listDefinitions).toHaveBeenCalledTimes(2);
  });

  it('409 y ahora está firmada: alguien la firmó antes', async () => {
    await montar([completa()]);
    servicio.firmarDefinicion.mockRejectedValue(errorDelApi(409, 'Ese indicador ya está firmado.'));
    servicio.listDefinitions.mockResolvedValue([completa({ status: 'firmada' })]);
    await abrirYConfirmar(nombre);
    const aviso = await screen.findByRole('alert');
    expect(texto(aviso)).toContain(`«${nombre}» ya estaba firmada`);
    expect(texto(aviso)).toContain('Una firma no se rehace');
  });

  it('409 y ahora está retirada: es final', async () => {
    await montar([completa()]);
    servicio.firmarDefinicion.mockRejectedValue(errorDelApi(409, 'retirado'));
    servicio.listDefinitions.mockResolvedValue([completa({ status: 'retirada' })]);
    await abrirYConfirmar(nombre);
    const aviso = await screen.findByRole('alert');
    expect(texto(aviso)).toContain(`«${nombre}» está retirada`);
    expect(texto(aviso)).toContain('es final y no se vuelve a firmar');
  });

  it('409 sin caso claro: cambió mientras se firmaba, y ofrece recargar', async () => {
    const user = userEvent.setup();
    await montar([completa()]);
    servicio.firmarDefinicion.mockRejectedValue(errorDelApi(409, 'cambió'));
    await abrirYConfirmar(nombre);
    const aviso = await screen.findByRole('alert');
    expect(texto(aviso)).toContain('cambió mientras se firmaba');
    expect(servicio.listDefinitions).toHaveBeenCalledTimes(2);
    await user.click(within(aviso).getByRole('button', { name: 'Recargar el catálogo' }));
    await waitFor(() => expect(servicio.listDefinitions).toHaveBeenCalledTimes(3));
  });

  it('404: no existe, sin repetir nada interno', async () => {
    await montar([completa()]);
    servicio.firmarDefinicion.mockRejectedValue(errorDelApi(404, 'No existe ese indicador.'));
    await abrirYConfirmar(nombre);
    const aviso = await screen.findByRole('alert');
    expect(texto(aviso)).toContain(`«${nombre}» no existe en el catálogo`);
    expect(texto(aviso)).toContain('no se firmó nada');
  });

  it('403: la sesión ya no administra la plataforma, con qué hacer', async () => {
    await montar([completa()]);
    servicio.firmarDefinicion.mockRejectedValue(errorDelApi(403, 'prohibido'));
    await abrirYConfirmar(nombre);
    const aviso = await screen.findByRole('alert');
    expect(texto(aviso)).toContain('No tienes permiso para firmar');
    expect(texto(aviso)).toContain('pídeselo a quien administra la plataforma');
  });
});

describe('sin permiso o sin contexto', () => {
  it('sin capacidad de plataforma enseña el 403 con qué hacer y no pide nada al servidor', () => {
    ESTADO.session = { ...ADMIN, platformAdmin: false };
    render(<FirmaDeIndicadoresPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Firma de indicadores');
    expect(screen.getByText(/No tienes permiso para firmar indicadores/)).toBeDefined();
    expect(screen.getByText(/pídeselo a quien la administra/)).toBeDefined();
    expect(screen.getByRole('link', { name: 'Cifras de operación' }).getAttribute('href')).toBe(
      '/indicators',
    );
    expect(servicio.listDefinitions).not.toHaveBeenCalled();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('administra la plataforma sin contexto: dice por qué no hay lista y no la pide', () => {
    ESTADO.session = { ...ADMIN, activeContext: null };
    render(<FirmaDeIndicadoresPage />);
    expect(screen.getByText(/necesitas un contexto de trabajo/)).toBeDefined();
    expect(screen.getByRole('link', { name: 'Elegir contexto' }).getAttribute('href')).toBe('/contexto');
    expect(servicio.listDefinitions).not.toHaveBeenCalled();
  });

  it('la lista que no se pudo leer no se pinta como vacía', async () => {
    servicio.listDefinitions.mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
    render(<FirmaDeIndicadoresPage />);
    expect(await screen.findByText('No se pudo cargar el catálogo de indicadores.')).toBeDefined();
    expect(screen.queryByText(/no tiene definiciones/)).toBeNull();
  });
});

describe('teclado y foco', () => {
  it('el foco entra en «Cancelar», Tab llega a confirmar, y al cancelar vuelve al botón que abrió', async () => {
    const user = userEvent.setup();
    await montar([completa()]);
    const abrir = botonFirmar('Conversión necesidad → desafío');
    abrir.focus();
    await user.keyboard('{Enter}');

    const dialogo = screen.getByRole('dialog');
    const cancelar = within(dialogo).getByRole('button', { name: 'Cancelar' });
    expect(document.activeElement).toBe(cancelar);
    await user.tab();
    expect(document.activeElement).toBe(
      within(dialogo).getByRole('button', { name: 'Sí, firmar la fórmula' }),
    );
    await user.tab({ shift: true });
    await user.keyboard('{Enter}');

    expect(screen.queryByRole('dialog')).toBeNull();
    // jsdom: el polyfill de `HTMLDialogElement.close` no restaura el foco como
    // el navegador. Que el diálogo cerró y el botón de firmar sigue ahí basta;
    // la vuelta del foco la mide `e2e/dialogo.spec.ts`.
    expect(botonFirmar('Conversión necesidad → desafío')).toBeDefined();
  });

  it('tras firmar, el foco va al aviso (el botón que abrió ya no existe)', async () => {
    await montar([completa()]);
    servicio.firmarDefinicion.mockResolvedValue(completa({ status: 'firmada' }));
    servicio.listDefinitions.mockResolvedValue([completa({ status: 'firmada' })]);
    await abrirYConfirmar('Conversión necesidad → desafío');
    await waitFor(() =>
      expect(texto(document.activeElement!)).toContain('Firmada: «Conversión necesidad → desafío»'),
    );
    expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');
  });
});

describe('axe', () => {
  it('la lista, con los tres estados, sin violaciones', async () => {
    const { container } = await montar([completa(), incompleta, firmada, retirada]);
    expect((await axe(container)).violations).toEqual([]);
  });

  it('con el modal abierto, sin violaciones', async () => {
    const user = userEvent.setup();
    await montar([completa()]);
    await user.click(botonFirmar('Conversión necesidad → desafío'));
    expect((await axe(document.body)).violations).toEqual([]);
  });

  it('el aviso de un rechazo, sin violaciones', async () => {
    const { container } = await montar([completa()]);
    servicio.firmarDefinicion.mockRejectedValue(errorDelApi(400, 'x', [{ field: 'sourceRef' }]));
    await abrirYConfirmar('Conversión necesidad → desafío');
    await screen.findByRole('alert');
    expect((await axe(container)).violations).toEqual([]);
  });
});
