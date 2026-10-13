/**
 * Registrar capacidad (/capabilities/new) exige gestor institucional en una universidad
 * (#330, decisión interina I-4 del 07-10-2026).
 *
 * Si el usuario no tiene ese rol o esa organización, no ve el formulario y recibe
 * una explicación clara de qué pasó y qué hacer.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import NewCapabilityPage from './page';
import { recogerAvisoAlVolver } from '@/lib/aviso-de-capacidad';

expect.extend(toHaveNoViolations);
import { createCapability, listTaxonomy } from '@/services/capabilities';

const push = vi.hoisted(() => vi.fn());
const sesion = vi.hoisted(() => ({
  role: 'gestor_institucional',
  organizationKind: 'universidad' as string | undefined,
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/services/capabilities', () => ({
  createCapability: vi.fn(),
  listTaxonomy: vi.fn(async () => []),
}));

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    loading: false,
    session: {
      activeContext: {
        membershipId: 'm-1',
        organizationId: 'org-1',
        organizationName: 'Universidad del Biobío',
        role: sesion.role,
        ...(sesion.organizationKind === undefined
          ? {}
          : { organizationKind: sesion.organizationKind }),
      },
      platformAdmin: false,
    },
  }),
}));

beforeEach(() => {
  sesion.role = 'gestor_institucional';
  sesion.organizationKind = 'universidad';
  push.mockReset();
  // El aviso que deja un registro es de un solo uso; se vacía entre pruebas.
  recogerAvisoAlVolver(null);
  vi.mocked(createCapability).mockReset().mockResolvedValue({ id: 'cap-1' } as never);
  vi.mocked(listTaxonomy).mockReset().mockResolvedValue([]);
});

describe('/capabilities/new · autorización (#330)', () => {
  it('gestor institucional en una universidad: sí ve el formulario', async () => {
    render(<NewCapabilityPage />);
    expect(screen.getByLabelText('Título')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Registrar capacidad' })).toBeDefined();
    expect(screen.queryByText(/El registro de capacidades corresponde a las universidades/)).toBeNull();
  });

  it('dice quién la verá al registrarla, y nombra el paso de compartir como «la región» (I-6)', () => {
    // Guardar no es publicar: nace visible sólo para la institución. Y el
    // alcance de compartir es la región, no «el ecosistema».
    const { container } = render(<NewCapabilityPage />);
    const texto = container.textContent ?? '';
    expect(texto).toMatch(/visible sólo para Universidad del Biobío\./);
    expect(texto).toMatch(/Validarla y compartirla con la región son pasos aparte\./);
    expect(texto).not.toMatch(/ecosistema/i);
  });

  it.each(['empresa', 'operador', 'estado'])(
    'gestor institucional en una organización de tipo %s: no ve el formulario y recibe aviso',
    (tipo) => {
      sesion.organizationKind = tipo;
      render(<NewCapabilityPage />);
      expect(screen.queryByLabelText('Título')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Registrar capacidad' })).toBeNull();
      expect(
        screen.getByText(/Las capacidades las registra y mantiene una universidad, y Universidad del Biobío no lo es/),
      ).toBeDefined();
      expect(screen.getByText(/cambia a ese contexto desde la barra superior/)).toBeDefined();
      expect(createCapability).not.toHaveBeenCalled();
    },
  );

  it('si el API no manda el tipo de la organización (uno anterior a #333), tampoco se ofrece', () => {
    sesion.organizationKind = undefined;
    render(<NewCapabilityPage />);
    expect(screen.queryByLabelText('Título')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Registrar capacidad' })).toBeNull();
    expect(
      screen.getByText(/No se pudo comprobar el tipo de organización\. Recarga la página\./),
    ).toBeDefined();
    expect(createCapability).not.toHaveBeenCalled();
  });

  it('un representante empresarial no ve el formulario, tampoco en una universidad', () => {
    sesion.role = 'representante_empresarial';
    render(<NewCapabilityPage />);
    expect(screen.queryByLabelText('Título')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Registrar capacidad' })).toBeNull();
    expect(
      screen.getByText(/El registro de capacidades corresponde a las universidades \(gestor institucional\)/),
    ).toBeDefined();
    expect(createCapability).not.toHaveBeenCalled();
  });

  it('un gestor regional no ve el formulario, tampoco en una universidad', () => {
    sesion.role = 'gestor_regional';
    render(<NewCapabilityPage />);
    expect(screen.queryByLabelText('Título')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Registrar capacidad' })).toBeNull();
    expect(
      screen.getByText(/El registro de capacidades corresponde a las universidades \(gestor institucional\)/),
    ).toBeDefined();
    expect(createCapability).not.toHaveBeenCalled();
  });
});

describe('/capabilities/new · teclado y axe tras pasar a la hoja propia (#344, criterios 8 y 12)', () => {
  it('axe sin violaciones con el formulario a la vista', async () => {
    const { container } = render(<NewCapabilityPage />);
    expect(screen.getByLabelText('Título')).toBeDefined();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('axe sin violaciones cuando no se ofrece el formulario', async () => {
    sesion.role = 'gestor_regional';
    const { container } = render(<NewCapabilityPage />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('una sola cabecera de primer nivel, la del sistema, y sin repetir el título en la línea de sitio', () => {
    render(<NewCapabilityPage />);
    const h1 = screen.getAllByRole('heading', { level: 1 });
    expect(h1.map((h) => h.textContent)).toEqual(['Registrar capacidad']);
    // Antes decía «Universidad del Biobío · Registrar capacidad».
    expect(screen.queryByText('Universidad del Biobío · Registrar capacidad')).toBeNull();
    expect(screen.getByText('Universidad del Biobío')).toBeDefined();
  });

  it('el tabulador recorre el formulario en el orden en que se ve', async () => {
    const user = userEvent.setup();
    render(<NewCapabilityPage />);
    const recorrido: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      await user.tab();
      const el = document.activeElement as HTMLElement;
      if (el === document.body) {
        recorrido.push('(fuera)');
        continue;
      }
      const etiqueta = el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent : null;
      recorrido.push((etiqueta ?? el.textContent ?? '').replace(/\s*\*.*$/, '').trim());
    }
    expect(recorrido).toEqual([
      '¿De quién es la capacidad?',
      'Título',
      'Descripción',
      'Cancelar',
      'Registrar capacidad',
    ]);
  });
});

describe('/capabilities/new · lo que «Editar capacidad» ya había corregido (gate de UI, punto 4)', () => {
  /** El error tal como lo arma `services/api.ts` con la respuesta del API. */
  const errorDelApi = (
    mensaje: string,
    status: number,
    code: string,
    details: Array<Record<string, string>> = [],
  ) =>
    Object.assign(new Error(mensaje), {
      code,
      status,
      details,
      correlationId: '7f3c2b1a-0000-4000-8000-00000000c0de',
    });
  const marcados = () =>
    Array.from(document.querySelectorAll('[aria-invalid="true"]')).map((el) => el.id);
  const registrar = () => screen.getByRole('button', { name: 'Registrar capacidad' });

  /** Escribe un título y pulsa «Registrar capacidad». */
  async function registrarCon(titulo = 'Laboratorio de suelos') {
    const user = userEvent.setup();
    render(<NewCapabilityPage />);
    await user.type(screen.getByLabelText('Título'), titulo);
    await user.click(registrar());
    return user;
  }

  describe('(a) al fallar, sólo se marca el campo que se sabe rechazado', () => {
    it('un 403 NO marca el título: dice qué pasó, el motivo del servidor y qué hacer', async () => {
      const motivo =
        'Las capacidades las registra y mantiene una universidad, y la organización con la que estás trabajando no lo es.';
      vi.mocked(createCapability).mockRejectedValue(errorDelApi(motivo, 403, 'VT_AUTH_FORBIDDEN'));
      await registrarCon();
      const alerta = await screen.findByRole('alert');
      expect(alerta.textContent).toContain('No se registró la capacidad.');
      expect(alerta.textContent).toContain(motivo);
      expect(alerta.textContent).toContain('Lo que escribiste sigue en los campos');
      expect(marcados()).toEqual([]);
      expect(alerta.textContent).not.toMatch(/VT_[A-Z_]+|403|c0de/);
      // El foco va al aviso, no al título.
      await waitFor(() => expect(document.activeElement).toBe(alerta));
      expect(alerta.getAttribute('tabindex')).toBe('-1');
      // Y lo escrito sigue ahí.
      expect((screen.getByLabelText('Título') as HTMLInputElement).value).toBe('Laboratorio de suelos');
    });

    it('un fallo de red tampoco marca ningún campo', async () => {
      vi.mocked(createCapability).mockRejectedValue(
        errorDelApi('No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.', 0, 'VT_SIN_CONEXION'),
      );
      await registrarCon();
      const alerta = await screen.findByRole('alert');
      expect(alerta.textContent).toContain('Revisa tu conexión');
      expect(alerta.textContent).not.toContain('VT_SIN_CONEXION');
      expect(marcados()).toEqual([]);
    });

    it('un 400 que señala la descripción marca la descripción, no el título', async () => {
      vi.mocked(createCapability).mockRejectedValue(
        errorDelApi('La descripción de la capacidad no puede superar los 5000 caracteres.', 400, 'VT_VALIDATION_FAILED', [
          { field: 'description' },
        ]),
      );
      await registrarCon();
      const alerta = await screen.findByRole('alert');
      expect(alerta.textContent).toBe('La descripción de la capacidad no puede superar los 5000 caracteres.');
      expect(marcados()).toEqual(['cap-descripcion']);
      expect(document.activeElement).toBe(screen.getByLabelText('Descripción'));
    });

    it('un 400 que no señala ningún campo no adivina cuál', async () => {
      vi.mocked(createCapability).mockRejectedValue(
        errorDelApi('Esa categoría de la taxonomía no existe.', 400, 'VT_VALIDATION_FAILED'),
      );
      await registrarCon();
      const alerta = await screen.findByRole('alert');
      expect(alerta.textContent).toContain('Esa categoría de la taxonomía no existe.');
      expect(marcados()).toEqual([]);
    });

    it('sin título lo dice la propia página, marca el título y no llama al API', async () => {
      const user = userEvent.setup();
      render(<NewCapabilityPage />);
      await user.click(registrar());
      expect(screen.getByRole('alert').textContent).toBe('La capacidad necesita un título.');
      expect(marcados()).toEqual(['cap-titulo']);
      expect(document.activeElement).toBe(screen.getByLabelText('Título'));
      expect(createCapability).not.toHaveBeenCalled();
    });

    it('de unidad y sin nombre de unidad: marca la unidad, no el título', async () => {
      const user = userEvent.setup();
      render(<NewCapabilityPage />);
      await user.type(screen.getByLabelText('Título'), 'Laboratorio de suelos');
      await user.selectOptions(screen.getByLabelText('¿De quién es la capacidad?'), 'unidad');
      await user.click(registrar());
      expect(marcados()).toEqual(['cap-unidad']);
      expect(document.activeElement).toBe(screen.getByLabelText('Nombre de la unidad'));
      expect(createCapability).not.toHaveBeenCalled();
    });

    it('corregir el campo rechazado le quita la marca y el aviso', async () => {
      const user = userEvent.setup();
      render(<NewCapabilityPage />);
      await user.click(registrar());
      expect(marcados()).toEqual(['cap-titulo']);
      await user.type(screen.getByLabelText('Título'), 'L');
      expect(marcados()).toEqual([]);
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('axe sin violaciones con el aviso de un fallo', async () => {
      vi.mocked(createCapability).mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
      const user = userEvent.setup();
      const { container } = render(<NewCapabilityPage />);
      await user.type(screen.getByLabelText('Título'), 'Laboratorio de suelos');
      await user.click(registrar());
      await screen.findByRole('alert');
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe('(b) tras registrar deja dicho al listado qué pasó', () => {
    it('vuelve al listado con el aviso «registrada» y el título como quedó', async () => {
      vi.mocked(createCapability).mockResolvedValue({ id: 'cap-9', title: 'Laboratorio de suelos' } as never);
      await registrarCon('  Laboratorio de suelos  ');
      await waitFor(() => expect(push).toHaveBeenCalledWith('/capabilities'));
      expect(recogerAvisoAlVolver('m-1')).toEqual({
        tipo: 'registrada',
        titulo: 'Laboratorio de suelos',
        compartida: false,
      });
    });

    it('el aviso se deja a nombre de la membresía del contexto activo: con otra no se recoge (H-4)', async () => {
      vi.mocked(createCapability).mockResolvedValue({ id: 'cap-9', title: 'Laboratorio de suelos' } as never);
      await registrarCon();
      await waitFor(() => expect(push).toHaveBeenCalledWith('/capabilities'));
      // La sesión de la prueba trabaja con la membresía `m-1`.
      expect(recogerAvisoAlVolver('m-de-otro-contexto')).toBeNull();
    });

    it('si registrar falla no deja ningún aviso ni navega', async () => {
      vi.mocked(createCapability).mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
      await registrarCon();
      await screen.findByRole('alert');
      expect(push).not.toHaveBeenCalled();
      expect(recogerAvisoAlVolver('m-1')).toBeNull();
    });
  });

  describe('(c) el botón que guarda y la salida', () => {
    it('mientras registra, el botón lo dice sin soltar el foco, y un segundo envío no registra dos veces', async () => {
      let responder: (c: never) => void = () => {};
      vi.mocked(createCapability).mockReturnValue(
        new Promise((resolver) => {
          responder = resolver as (c: never) => void;
        }) as never,
      );
      const user = await registrarCon();
      const enCurso = await screen.findByRole('button', { name: 'Registrando…' });
      expect(enCurso.getAttribute('aria-busy')).toBe('true');
      // `loading`, no `disabled`: el foco no se cae a <body> (#338).
      expect((enCurso as HTMLButtonElement).disabled).toBe(false);
      expect(document.activeElement).toBe(enCurso);

      await user.click(enCurso);
      await user.type(screen.getByLabelText('Título'), '{Enter}');
      expect(createCapability).toHaveBeenCalledTimes(1);

      responder({ id: 'cap-9', title: 'Laboratorio de suelos' } as never);
      await waitFor(() => expect(push).toHaveBeenCalledWith('/capabilities'));
    });

    it('«Cancelar» es un enlace al listado', () => {
      render(<NewCapabilityPage />);
      expect(screen.getByRole('link', { name: 'Cancelar' }).getAttribute('href')).toBe('/capabilities');
      expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull();
    });
  });
});
