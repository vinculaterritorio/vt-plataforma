/**
 * `/canal-territorial/validacion` — la cola y el acto de validar (#005, US2, T017).
 *
 * La página no decide el permiso: con contexto monta y lee la cola, y lo que
 * cada sesión lee lo decide el servidor (sin mandato: 200 con cola vacía). Lo
 * que se mide aquí, con los servicios doblados:
 *
 *   · La cola se pide con el estado de la URL y pinta el deseo del gestor como
 *     NOTA — «no es la visibilidad vigente» —, nunca como visibilidad (FR-003),
 *     y el contacto no aparece en ninguna parte de la cola (FR-001).
 *   · La ficha individual trae el texto, la organización y el `contactEmail`.
 *   · Admitir manda acción y visibilidad (defecto «Del ecosistema»; pública o
 *     privada sólo eligiéndola) y recarga la cola.
 *   · Pedir antecedentes manda la nota opcional y el borrador sigue pendiente.
 *   · Archivar pide confirmación en un diálogo.
 *   · Un 409 —decidida por otra persona entre la lectura y el envío— avisa con
 *     la frase del API y recarga la cola.
 *   · Sin contexto la vista no se ofrece: `notFound()`, sin preguntar nada.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import ValidacionDelCanalPage from './page';
import { useSession } from '@/contexts/SessionContext';
import {
  listarColaDelCanal,
  obtenerBorradorDelCanal,
  validarBorradorDelCanal,
} from '@/services/canal-territorial';

expect.extend(toHaveNoViolations);

const { estado, enrutador, SECTORES } = vi.hoisted(() => ({
  estado: { parametros: '' as string, reemplazos: [] as string[] },
  enrutador: {
    push: () => undefined,
    replace: (destino: string) => {
      estado.reemplazos.push(destino);
    },
    refresh: () => undefined,
  },
  SECTORES: [
    { code: 'medioambiente', name: 'Medioambiente' },
    { code: 'educacion', name: 'Educación' },
  ],
}));

const cola = vi.hoisted(() => ({
  listarColaDelCanal: vi.fn(),
  obtenerBorradorDelCanal: vi.fn(),
  validarBorradorDelCanal: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => enrutador,
  useSearchParams: () => new URLSearchParams(estado.parametros),
  // El real lanza NEXT_HTTP_ERROR_FALLBACK;404, que React deja subir hasta el
  // boundary not-found. En jsdom basta un throw que la prueba sabe reconocer.
  notFound: () => {
    throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
  },
}));
vi.mock('@/contexts/SessionContext', () => ({ useSession: vi.fn() }));
vi.mock('@/services/canal-territorial', () => cola);
vi.mock('@/services/territorio', () => ({
  getSectoresDelCanal: vi.fn(async () => SECTORES),
}));

const pedirCola = vi.mocked(listarColaDelCanal);
const pedirFicha = vi.mocked(obtenerBorradorDelCanal);
const mandarActo = vi.mocked(validarBorradorDelCanal);

/** La sesión de quien valida en el piloto (UNACH). La página no la distingue
 *  de cualquier otra con contexto: el permiso lo tiene la base, no la sesión. */
const conContexto = () =>
  ({
    loading: false,
    session: {
      platformAdmin: false,
      activeContext: {
        membershipId: 'm-unach',
        organizationId: 'org-unach',
        organizationName: 'Universidad Adventista de Chile',
        organizationKind: 'universidad',
        role: 'gestor_regional',
      },
    },
  }) as never;

const EN_COLA = {
  id: 'b1',
  title: 'Pérdidas de agua en canales de riego',
  sectorCode: 'medioambiente',
  communeCut: '16101',
  communeName: 'Chillán',
  createdAt: '2026-10-20T14:30:00.000Z',
  desiredVisibility: 'public' as const,
};

const EN_COLA_SIN_DESEO = {
  id: 'b2',
  title: 'Escuela rural sin conectividad',
  sectorCode: 'educacion',
  communeCut: '16102',
  communeName: 'Bulnes',
  createdAt: '2026-10-19T09:00:00.000Z',
  desiredVisibility: null,
};

const FICHA = {
  ...EN_COLA,
  description: 'El canal principal de la comuna pierde agua en tres puntos.',
  status: 'draft' as const,
  visibility: 'private' as const,
  organizationName: 'Municipalidad de Chillán',
  contactEmail: 'contacto@mchillan.cl',
};

/*
 * jsdom no trae `showModal`/`close` (el modal de verdad se prueba en e2e);
 * sin este apaño el diálogo de confirmación revienta al abrirse.
 */
const showModalDeVerdad = HTMLDialogElement.prototype.showModal;
const closeDeVerdad = HTMLDialogElement.prototype.close;
beforeEach(() => {
  vi.clearAllMocks();
  estado.parametros = '';
  estado.reemplazos.length = 0;
  vi.mocked(useSession).mockReset();
  vi.mocked(useSession).mockReturnValue(conContexto());
  pedirCola.mockResolvedValue({ items: [EN_COLA, EN_COLA_SIN_DESEO], total: 2 });
  pedirFicha.mockResolvedValue(FICHA);
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
});

afterEach(() => {
  HTMLDialogElement.prototype.showModal = showModalDeVerdad;
  HTMLDialogElement.prototype.close = closeDeVerdad;
});

async function abrirFicha() {
  fireEvent.click(await screen.findByRole('button', { name: /Pérdidas de agua/ }));
  await screen.findByRole('link', { name: 'contacto@mchillan.cl' });
}

describe('/canal-territorial/validacion · la cola', () => {
  it('pide la cola con el estado de la URL y pinta el deseo como nota, no como visibilidad', async () => {
    const { container } = render(<ValidacionDelCanalPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Validación del canal territorial' })).not.toBeNull();
    expect(pedirCola).toHaveBeenCalledWith('draft');

    const fila = screen.getByRole('button', { name: /Pérdidas de agua/ }).closest('tr')!;
    // Ficha mínima: sector (nombre del catálogo), comuna y fecha.
    expect(fila.textContent).toContain('Medioambiente');
    expect(fila.textContent).toContain('Chillán');
    expect(fila.textContent).toContain('20-10-2026');
    // El deseo del gestor, como nota — con su advertencia (FR-003).
    expect(fila.textContent).toContain('pública — no es la visibilidad vigente');
    // La cola no pinta ninguna «visibilidad vigente»: el deseo no gobierna.
    expect(fila.textContent).not.toContain('Visibilidad vigente');
    // El contacto jamás viaja en listados (FR-001, SC-005).
    expect(screen.queryByText(/contacto@mchillan/)).toBeNull();
    // La fila sin deseo no inventa una nota.
    expect(screen.getByRole('button', { name: /Escuela rural/ }).closest('tr')!.textContent).not.toContain('Deseo del gestor');
    // El recuento sale del total del servidor.
    expect(screen.getByText('2 borradores')).not.toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('sin mandato la cola viene vacía: la vista se ofrece y dice que no hay nada', async () => {
    pedirCola.mockResolvedValue({ items: [], total: 0 });
    render(<ValidacionDelCanalPage />);
    expect(await screen.findByText('No hay borradores pendientes')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Validación del canal territorial' })).not.toBeNull();
  });

  it('el filtro Pendientes / Archivados cambia la vista y la ruta', async () => {
    estado.parametros = 'estado=archivados';
    render(<ValidacionDelCanalPage />);
    await waitFor(() => expect(pedirCola).toHaveBeenCalledWith('archivados'));

    fireEvent.click(screen.getByRole('button', { name: 'Pendientes' }));
    expect(estado.reemplazos).toEqual(['/canal-territorial/validacion?estado=draft']);
  });

  it('un fallo de lectura no se pinta como cola vacía', async () => {
    pedirCola.mockRejectedValue(new Error('No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.'));
    render(<ValidacionDelCanalPage />);
    expect(await screen.findByText(/No se pudo cargar la cola de validación./)).not.toBeNull();
    expect(screen.queryByText('No hay borradores pendientes')).toBeNull();
  });

  it('un 404 indistinguible no nombra el mandato', async () => {
    pedirCola.mockRejectedValue(new Error('La necesidad no existe o no está disponible.'));
    render(<ValidacionDelCanalPage />);
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain('La necesidad no existe o no está disponible.');
    expect(aviso.textContent).not.toMatch(/mandato|canal_validador|no tienes permiso para este canal/i);
  });
});

describe('/canal-territorial/validacion · la ficha individual', () => {
  it('trae el texto, la organización y el contacto que la cola no lleva', async () => {
    const { container } = render(<ValidacionDelCanalPage />);
    await abrirFicha();
    expect(pedirFicha).toHaveBeenCalledWith('b1');
    expect(screen.getByText('El canal principal de la comuna pierde agua en tres puntos.')).not.toBeNull();
    expect(screen.getByText('Municipalidad de Chillán')).not.toBeNull();
    const contacto = screen.getByRole('link', { name: 'contacto@mchillan.cl' });
    expect(contacto.getAttribute('href')).toBe('mailto:contacto@mchillan.cl');
    expect(screen.getByText(/Es un deseo, no la visibilidad vigente/)).not.toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('/canal-territorial/validacion · los tres actos', () => {
  it('admitir manda acción y visibilidad por defecto del ecosistema, y recarga la cola', async () => {
    mandarActo.mockResolvedValue({ ...FICHA, status: 'structured', visibility: 'ecosystem' });
    render(<ValidacionDelCanalPage />);
    await abrirFicha();

    fireEvent.click(screen.getByRole('button', { name: 'Admitir' }));
    await waitFor(() =>
      expect(mandarActo).toHaveBeenCalledWith('b1', { accion: 'admitir', visibility: 'ecosystem' }),
    );
    // La fila sale de la cola: ésta se vuelve a pedir.
    await waitFor(() => expect(pedirCola).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Borrador admitido.')).not.toBeNull();
  });

  it('admitir como pública sólo eligiéndola', async () => {
    mandarActo.mockResolvedValue({ ...FICHA, status: 'structured', visibility: 'public' });
    render(<ValidacionDelCanalPage />);
    await abrirFicha();

    fireEvent.click(screen.getByRole('radio', { name: 'Pública' }));
    fireEvent.click(screen.getByRole('button', { name: 'Admitir' }));
    await waitFor(() =>
      expect(mandarActo).toHaveBeenCalledWith('b1', { accion: 'admitir', visibility: 'public' }),
    );
  });

  it('pedir antecedentes manda la nota opcional y el borrador sigue pendiente', async () => {
    mandarActo.mockResolvedValue(FICHA);
    render(<ValidacionDelCanalPage />);
    await abrirFicha();

    fireEvent.change(screen.getByLabelText('Nota (opcional)'), {
      target: { value: 'Falta el acta de la reunión de vecinos.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Pedir antecedentes' }));
    await waitFor(() =>
      expect(mandarActo).toHaveBeenCalledWith('b1', {
        accion: 'pedir_antecedentes',
        nota: 'Falta el acta de la reunión de vecinos.',
      }),
    );
    expect(await screen.findByText('Se pidieron antecedentes. El borrador sigue pendiente.')).not.toBeNull();
    // Sin transición: la cola no se recarga, la fila sigue.
    expect(pedirCola).toHaveBeenCalledTimes(1);
  });

  it('archivar pide confirmación y, confirmado, manda el acto y recarga', async () => {
    mandarActo.mockResolvedValue({ ...FICHA, status: 'archived' });
    render(<ValidacionDelCanalPage />);
    await abrirFicha();

    fireEvent.click(screen.getByRole('button', { name: 'Archivar' }));
    const dialogo = await screen.findByRole('dialog', { name: '¿Archivar este borrador?' });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Archivar' }));
    await waitFor(() => expect(mandarActo).toHaveBeenCalledWith('b1', { accion: 'archivar' }));
    await waitFor(() => expect(pedirCola).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Borrador archivado.')).not.toBeNull();
  });

  it('archivar se puede cancelar: no se manda nada', async () => {
    render(<ValidacionDelCanalPage />);
    await abrirFicha();

    fireEvent.click(screen.getByRole('button', { name: 'Archivar' }));
    const dialogo = await screen.findByRole('dialog', { name: '¿Archivar este borrador?' });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(mandarActo).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('/canal-territorial/validacion · la carrera (409)', () => {
  it('409: avisa que otra persona ya decidió y recarga la cola', async () => {
    mandarActo.mockRejectedValue(
      Object.assign(new Error('Este borrador ya fue decidido. Recarga la cola y vuelve a intentarlo.'), {
        status: 409,
      }),
    );
    render(<ValidacionDelCanalPage />);
    await abrirFicha();

    fireEvent.click(screen.getByRole('button', { name: 'Admitir' }));
    expect(
      await screen.findByText('Este borrador ya fue decidido. Recarga la cola y vuelve a intentarlo.'),
    ).not.toBeNull();
    await waitFor(() => expect(pedirCola).toHaveBeenCalledTimes(2));
  });
});

describe('/canal-territorial/validacion · quién ve la página', () => {
  it('sin sesión la vista no se ofrece (notFound) y no se pide nada', () => {
    vi.mocked(useSession).mockReturnValue({ loading: false, session: null } as never);
    expect(() => render(<ValidacionDelCanalPage />)).toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
    expect(pedirCola).not.toHaveBeenCalled();
  });

  it('sin contexto la vista no se ofrece (notFound) y no se pide nada', () => {
    vi.mocked(useSession).mockReturnValue({
      loading: false,
      session: { platformAdmin: false, activeContext: null },
    } as never);
    expect(() => render(<ValidacionDelCanalPage />)).toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
    expect(pedirCola).not.toHaveBeenCalled();
  });

  it('mientras carga la sesión se espera y no se pide nada', () => {
    vi.mocked(useSession).mockReturnValue({ loading: true, session: null } as never);
    render(<ValidacionDelCanalPage />);
    expect(screen.getByText('Cargando la validación del canal…')).not.toBeNull();
    expect(pedirCola).not.toHaveBeenCalled();
  });
});
