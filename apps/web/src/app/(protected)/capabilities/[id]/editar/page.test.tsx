/**
 * Pruebas de la página de edición de capacidades (/capabilities/[id]/editar)
 * #344 Punto 2, I-16 (página dedicada, accesible y con axe).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import EditCapabilityPage from './page';
import { recogerAvisoAlVolver } from '@/lib/aviso-de-capacidad';
import {
  getCapability,
  updateCapability,
  listTaxonomy,
  type Capability,
} from '@/services/capabilities';

expect.extend(toHaveNoViolations);

const push = vi.hoisted(() => vi.fn());
const params = vi.hoisted(() => ({ id: 'cap-1' }));
const sesion = vi.hoisted(() => ({
  role: 'gestor_institucional',
  organizationKind: 'universidad' as string | undefined,
  organizationName: 'Universidad del Biobío',
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useParams: () => params,
}));

vi.mock('@/services/capabilities', () => ({
  getCapability: vi.fn(),
  updateCapability: vi.fn(),
  listTaxonomy: vi.fn(async () => []),
}));

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    loading: false,
    session: {
      activeContext: {
        membershipId: 'm-1',
        organizationId: 'org-1',
        organizationName: sesion.organizationName,
        role: sesion.role,
        ...(sesion.organizationKind === undefined
          ? {}
          : { organizationKind: sesion.organizationKind }),
      },
      platformAdmin: false,
    },
  }),
}));

const mockCapacidad = (over: Partial<Capability> = {}): Capability => ({
  id: 'cap-1',
  organizationId: 'org-1',
  organizationName: 'Universidad del Biobío',
  subjectType: 'organizacion',
  subjectUnit: null,
  personName: null,
  title: 'Laboratorio de Fabricación',
  description: 'Prototipado rápido y corte láser',
  taxonomyId: null,
  taxonomyLabel: null,
  createdAt: '2026-10-01T12:00:00.000Z',
  availability: null,
  visibility: 'institucional',
  validationStatus: 'declarada',
  ownedByMe: true,
  puedeValidar: true,
  motivoNoPuedeValidar: null,
  puedeRetirarDictamen: false,
  motivoNoPuedeRetirarDictamen: null,
  ...over,
});

beforeEach(() => {
  sesion.role = 'gestor_institucional';
  sesion.organizationKind = 'universidad';
  sesion.organizationName = 'Universidad del Biobío';
  params.id = 'cap-1';
  push.mockReset();
  // El aviso que deja un guardado es de un solo uso; se vacía entre pruebas
  // para que el de una no lo recoja la siguiente.
  recogerAvisoAlVolver(null);
  vi.mocked(getCapability).mockReset().mockResolvedValue(mockCapacidad());
  vi.mocked(updateCapability).mockReset().mockResolvedValue(mockCapacidad());
  vi.mocked(listTaxonomy).mockReset().mockResolvedValue([]);
});

describe('/capabilities/[id]/editar · accesibilidad y flujo (#344, I-16)', () => {
  it('renderiza con datos iniciales y pasa axe sin violaciones', async () => {
    const { container } = render(<EditCapabilityPage />);
    await waitFor(() => {
      expect(screen.getByLabelText('Título')).toBeDefined();
    });
    expect((screen.getByLabelText('Título') as HTMLInputElement).value).toBe(
      'Laboratorio de Fabricación',
    );
    expect(
      (screen.getByLabelText('Descripción') as HTMLTextAreaElement).value,
    ).toBe('Prototipado rápido y corte láser');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('valida título obligatorio y pone el foco en el campo con error', async () => {
    const user = userEvent.setup();
    render(<EditCapabilityPage />);
    await waitFor(() => {
      expect(screen.getByLabelText('Título')).toBeDefined();
    });

    const tituloInput = screen.getByLabelText('Título');
    await user.clear(tituloInput);

    const guardarBtn = screen.getByRole('button', { name: 'Guardar cambios' });
    await user.click(guardarBtn);

    expect(screen.getByText('La capacidad necesita un título.')).toBeDefined();
    expect(document.activeElement).toBe(tituloInput);
    expect(updateCapability).not.toHaveBeenCalled();
  });

  it('guarda exitosamente y redirige a /capabilities', async () => {
    const user = userEvent.setup();
    render(<EditCapabilityPage />);
    await waitFor(() => {
      expect(screen.getByLabelText('Título')).toBeDefined();
    });

    const descInput = screen.getByLabelText('Descripción');
    await user.clear(descInput);
    await user.type(descInput, 'Descripción editada');

    const guardarBtn = screen.getByRole('button', { name: 'Guardar cambios' });
    await user.click(guardarBtn);

    await waitFor(() => {
      // Sólo lo que cambió. Hasta el 13-10-2026 viajaban siempre los cinco
      // campos (título, descripción, tipo, unidad y categoría).
      expect(updateCapability).toHaveBeenCalledWith('cap-1', {
        description: 'Descripción editada',
      });
      expect(push).toHaveBeenCalledWith('/capabilities');
    });
  });

  describe('guardar manda sólo lo que cambió (#344 punto 2, criterio 6)', () => {
    const abrir = async (over: Partial<Capability> = {}) => {
      vi.mocked(getCapability).mockResolvedValue(mockCapacidad(over));
      const user = userEvent.setup();
      render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      return user;
    };
    const guardar = () => screen.getByRole('button', { name: 'Guardar cambios' });

    it('guardar sin cambiar nada no llama al API, no vuelve al listado y no dice «guardado»', async () => {
      const user = await abrir();
      await user.click(guardar());

      const estado = await screen.findByRole('status');
      expect(estado.textContent).toBe(
        'No cambiaste ningún dato, así que no se guardó nada: la capacidad sigue como estaba.',
      );
      expect(updateCapability).not.toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
      // No es un error: nada falló.
      expect(screen.queryByRole('alert')).toBeNull();
      // El foco sigue en el botón pulsado: quien usa teclado no pierde el sitio.
      expect(document.activeElement).toBe(guardar());
    });

    it('sobre una capacidad VALIDADA, guardar sin cambios no manda nada: el sello no se toca', async () => {
      const user = await abrir({ validationStatus: 'validada', puedeRetirarDictamen: false });
      await user.click(guardar());
      await screen.findByRole('status');
      expect(updateCapability).not.toHaveBeenCalled();
    });

    it('escribir y dejar el texto como estaba tampoco es un cambio', async () => {
      const user = await abrir();
      const titulo = screen.getByLabelText('Título');
      await user.type(titulo, ' x');
      await user.type(titulo, '{Backspace}{Backspace}');
      await user.click(guardar());
      await screen.findByRole('status');
      expect(updateCapability).not.toHaveBeenCalled();
    });

    it('el «no cambiaste nada» se retira en cuanto se toca un campo', async () => {
      const user = await abrir();
      await user.click(guardar());
      await screen.findByRole('status');
      await user.type(screen.getByLabelText('Descripción'), ' y más');
      expect(screen.queryByRole('status')).toBeNull();
    });

    it('cambiar sólo el título manda sólo el título, recortado', async () => {
      const user = await abrir();
      const titulo = screen.getByLabelText('Título');
      await user.clear(titulo);
      await user.type(titulo, '  Laboratorio de Prototipos  ');
      await user.click(guardar());
      await waitFor(() =>
        expect(updateCapability).toHaveBeenCalledWith('cap-1', { title: 'Laboratorio de Prototipos' }),
      );
    });

    it('vaciar la descripción la manda como null, y nada más', async () => {
      const user = await abrir();
      await user.clear(screen.getByLabelText('Descripción'));
      await user.click(guardar());
      await waitFor(() =>
        expect(updateCapability).toHaveBeenCalledWith('cap-1', { description: null }),
      );
    });

    it('pasar de organización a unidad manda el tipo y la unidad', async () => {
      const user = await abrir();
      await user.selectOptions(screen.getByLabelText('¿De quién es la capacidad?'), 'unidad');
      await user.type(screen.getByLabelText('Nombre de la unidad'), 'Facultad de Ingeniería');
      await user.click(guardar());
      await waitFor(() =>
        expect(updateCapability).toHaveBeenCalledWith('cap-1', {
          subjectType: 'unidad',
          subjectUnit: 'Facultad de Ingeniería',
        }),
      );
    });

    it('una capacidad de persona no manda sujeto al cambiar su título', async () => {
      const user = await abrir({ subjectType: 'persona', personName: 'María Fuentes' });
      await user.type(screen.getByLabelText('Título'), ' avanzada');
      await user.click(guardar());
      await waitFor(() =>
        expect(updateCapability).toHaveBeenCalledWith('cap-1', {
          title: 'Laboratorio de Fabricación avanzada',
        }),
      );
    });

    it('mientras guarda, el botón lo dice sin soltar el foco, y un segundo envío no escribe dos veces', async () => {
      let responder: (c: Capability) => void = () => {};
      vi.mocked(updateCapability).mockReturnValue(
        new Promise<Capability>((resolver) => {
          responder = resolver;
        }),
      );
      const user = await abrir();
      await user.type(screen.getByLabelText('Descripción'), ' y más');
      await user.click(guardar());

      const enCurso = await screen.findByRole('button', { name: 'Guardando…' });
      expect(enCurso.getAttribute('aria-busy')).toBe('true');
      expect((enCurso as HTMLButtonElement).disabled).toBe(false);
      expect(document.activeElement).toBe(enCurso);

      await user.click(enCurso);
      await user.type(screen.getByLabelText('Título'), '{Enter}');
      expect(updateCapability).toHaveBeenCalledTimes(1);

      responder(mockCapacidad());
      await waitFor(() => expect(push).toHaveBeenCalledWith('/capabilities'));
    });
  });

  it('informa en texto visible de que está compartida, y dice «la región», no «el ecosistema» (M8, I-6)', async () => {
    // `ecosistema` es el valor del wire; a la persona se le dice «la región».
    vi.mocked(getCapability).mockResolvedValue(
      mockCapacidad({ visibility: 'ecosistema' }),
    );
    render(<EditCapabilityPage />);
    await waitFor(() => {
      expect(screen.getByLabelText('Título')).toBeDefined();
    });
    expect(
      screen.getByText(/Esta capacidad está compartida con la región/i),
    ).toBeDefined();
    expect(document.body.textContent).not.toMatch(/ecosistema/i);
  });

  it('reservada a la institución: lo dice, y nombra el paso de compartir como «la región» (I-6)', async () => {
    render(<EditCapabilityPage />);
    await waitFor(() => {
      expect(screen.getByLabelText('Título')).toBeDefined();
    });
    expect(
      screen.getByText(/visible sólo para Universidad del Biobío\. Compartirla con la región es un paso aparte/i),
    ).toBeDefined();
    expect(document.body.textContent).not.toMatch(/ecosistema/i);
  });

  describe('al guardar deja dicho al listado qué pasó, con lo que diga el servidor (criterio 2)', () => {
    /** Abre con ese estado, cambia la descripción, guarda con esa respuesta y devuelve lo que quedó dicho. */
    async function guardarYRecoger(
      alAbrir: Partial<Capability>,
      respuesta: Partial<Capability> & { validacionAnulada?: string | null },
    ) {
      vi.mocked(getCapability).mockResolvedValue(mockCapacidad(alAbrir));
      vi.mocked(updateCapability).mockResolvedValue({ ...mockCapacidad(alAbrir), ...respuesta } as never);
      const user = userEvent.setup();
      render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      await user.type(screen.getByLabelText('Descripción'), ' y más');
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
      await waitFor(() => expect(push).toHaveBeenCalledWith('/capabilities'));
      return recogerAvisoAlVolver('m-1');
    }

    it('`sello_anulado`: lo deja dicho tal cual', async () => {
      expect(
        await guardarYRecoger(
          { validationStatus: 'validada' },
          { validationStatus: 'declarada', validacionAnulada: 'sello_anulado' },
        ),
      ).toEqual({ tipo: 'sello_anulado', titulo: 'Laboratorio de Fabricación', compartida: false });
    });

    it('`revision_anulada`: lo deja dicho tal cual', async () => {
      expect(
        await guardarYRecoger(
          { validationStatus: 'en_revision' },
          { validationStatus: 'declarada', validacionAnulada: 'revision_anulada' },
        ),
      ).toMatchObject({ tipo: 'revision_anulada' });
    });

    it('`null`: se guardó y no anuló nada', async () => {
      expect(await guardarYRecoger({}, { validacionAnulada: null })).toMatchObject({ tipo: 'guardada' });
    });

    describe('NO lo deduce comparando el estado de antes y el de después', () => {
      it('abierta «validada», vuelve «declarada» y el servidor dice null: no afirma una anulación', async () => {
        // Alguien quitó la validación mientras se editaba: esta edición no
        // anuló nada. Comparando estados se le habría atribuido a quien guarda.
        expect(
          await guardarYRecoger(
            { validationStatus: 'validada' },
            { validationStatus: 'declarada', validacionAnulada: null },
          ),
        ).toMatchObject({ tipo: 'guardada' });
      });

      it('abierta «declarada», vuelve «declarada» y el servidor dice sello_anulado: SÍ avisa', async () => {
        // Alguien la validó entre la carga y el guardado, y esta edición anuló
        // ese sello. Los dos estados son «declarada»: comparando no se vería.
        expect(
          await guardarYRecoger(
            { validationStatus: 'declarada' },
            { validationStatus: 'declarada', validacionAnulada: 'sello_anulado' },
          ),
        ).toMatchObject({ tipo: 'sello_anulado' });
      });

    });

    describe('si el servidor NO dice nada (campo ausente), no anuncia «guardada» a secas (H-1 del CONTRA)', () => {
      // Hasta el 13-10-2026 esta prueba afirmaba lo contrario: «guardada». Un
      // API que no manda `validacionAnulada` sí reinicia el estado al editar,
      // así que se leía «se guardaron los cambios» sobre una fila que había
      // pasado de «Validada» a «Declarada».
      it('abierta «validada» y vuelve «declarada» sin el campo: avisa de que el estado cambió', async () => {
        const respuesta = { validationStatus: 'declarada' } as Partial<Capability>;
        expect(await guardarYRecoger({ validationStatus: 'validada' }, respuesta)).toMatchObject({
          tipo: 'estado_cambio',
        });
      });

      it('sin el campo y con el mismo estado: guardada', async () => {
        const respuesta = { validationStatus: 'declarada' } as Partial<Capability>;
        expect(await guardarYRecoger({ validationStatus: 'declarada' }, respuesta)).toMatchObject({
          tipo: 'guardada',
        });
      });

      it('no afirma QUÉ se anuló ni a quién atribuirlo: eso sólo lo dice un código del servidor', async () => {
        const respuesta = { validationStatus: 'declarada' } as Partial<Capability>;
        const aviso = await guardarYRecoger({ validationStatus: 'validada' }, respuesta);
        expect(aviso?.tipo).not.toBe('sello_anulado');
        expect(aviso?.tipo).not.toBe('revision_anulada');
      });
    });

    it('el título y la visibilidad son los que devuelve el servidor', async () => {
      expect(
        await guardarYRecoger(
          { visibility: 'institucional' },
          { title: 'Título como quedó', visibility: 'ecosistema', validacionAnulada: null },
        ),
      ).toEqual({ tipo: 'guardada', titulo: 'Título como quedó', compartida: true });
    });

    it('el aviso se deja a nombre de la membresía del contexto activo: con otra no se recoge (H-4)', async () => {
      vi.mocked(updateCapability).mockResolvedValue({
        ...mockCapacidad(),
        validacionAnulada: 'sello_anulado',
      } as never);
      const user = userEvent.setup();
      render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      await user.type(screen.getByLabelText('Descripción'), ' y más');
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
      await waitFor(() => expect(push).toHaveBeenCalledWith('/capabilities'));
      // La sesión de la prueba trabaja con la membresía `m-1`.
      expect(recogerAvisoAlVolver('m-de-otro-contexto')).toBeNull();
    });

    it('guardar sin cambios no deja ningún aviso: no se guardó nada', async () => {
      const user = userEvent.setup();
      render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
      await screen.findByRole('status');
      expect(recogerAvisoAlVolver('m-1')).toBeNull();
    });

    it('si guardar falla no deja ningún aviso', async () => {
      vi.mocked(updateCapability).mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
      const user = userEvent.setup();
      render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      await user.type(screen.getByLabelText('Descripción'), ' y más');
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
      await screen.findByRole('alert');
      expect(recogerAvisoAlVolver('m-1')).toBeNull();
    });
  });

  describe('antes de guardar, avisa de lo que un cambio anula (I-13)', () => {
    const abrirEn = async (validationStatus: string) => {
      vi.mocked(getCapability).mockResolvedValue(mockCapacidad({ validationStatus }));
      render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
    };

    it.each([
      ['validada', 'Guardar un cambio anula la validación', /queda sin validar\. Quién puede validarla de nuevo lo dice su fila en el listado\./],
      ['rechazada', 'Guardar un cambio anula el rechazo', /queda sin validar\. Quién puede validarla lo dice su fila en el listado\./],
      // «En revisión» no tenía aviso: quien la editaba no sabía que su
      // petición de revisión se anulaba.
      ['en_revision', 'Guardar un cambio anula la revisión pedida', /habrá que pedir revisión otra vez/],
    ])('«%s»: un aviso con título, icono y qué pasa, no una línea de texto secundario', async (estado, titulo, queHacer) => {
      await abrirEn(estado);
      const aviso = screen.getByRole('note');
      expect(aviso.textContent).toContain(titulo);
      expect(aviso.textContent).toMatch(/vuelve a «Declarada»/);
      expect(aviso.textContent).toMatch(queHacer);
      // Y lo que NO anula: guardar sin diferencias no escribe nada.
      expect(aviso.textContent).toContain('Guardar sin cambiar nada no la toca.');
      // El color no va solo: lleva un icono, decorativo, además del título.
      expect(aviso.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
      // No enuncia quién podrá validarla con palabras de la web: eso lo dice
      // el servidor en el listado.
      expect(aviso.textContent).not.toMatch(/universidad|gestor/i);
      // Ni promete que otra persona la vaya a validar (H-5 del CONTRA): sin
      // autora o con una sola gestora, el servidor lo niega.
      expect(aviso.textContent).not.toMatch(/otra persona|tendrá que|lista para que/i);
    });

    it('una capacidad «declarada» no lleva aviso: guardar no le anula nada', async () => {
      await abrirEn('declarada');
      expect(screen.queryByRole('note')).toBeNull();
    });

    it('un estado que la web no conoce no inventa un aviso', async () => {
      await abrirEn('toString');
      expect(screen.queryByRole('note')).toBeNull();
    });

    it('con el aviso en pantalla, axe sigue sin violaciones', async () => {
      vi.mocked(getCapability).mockResolvedValue(mockCapacidad({ validationStatus: 'validada' }));
      const { container } = render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByRole('note')).toBeDefined());
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe('cuando no se puede editar, dice por qué y qué hacer (gate de UI)', () => {
    // Decía «No tienes permisos para editar esta capacidad.» en todos los
    // casos: ni por qué, ni qué hacer, y falso cuando la capacidad es ajena.
    const noOfreceElFormulario = () => {
      expect(screen.queryByLabelText('Título')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Guardar cambios' })).toBeNull();
      expect(screen.getByRole('link', { name: 'Volver a capacidades' })).toBeDefined();
      expect(document.body.textContent).not.toMatch(/No tienes permisos/);
    };

    it('la capacidad es de otra institución: lo dice, la nombra, y dice desde dónde se edita', async () => {
      vi.mocked(getCapability).mockResolvedValue(
        mockCapacidad({ ownedByMe: false, organizationName: 'Universidad Adventista de Chile' }),
      );
      render(<EditCapabilityPage />);
      expect(
        await screen.findByText(
          /Esta capacidad es de otra institución \(Universidad Adventista de Chile\), y sólo se edita desde ella\./,
        ),
      ).toBeDefined();
      expect(screen.getByText(/Desde Universidad del Biobío puedes consultarla en el listado/)).toBeDefined();
      expect(screen.getByText(/cambia a ese contexto desde la barra superior/)).toBeDefined();
      noOfreceElFormulario();
    });

    it('si el API no dice de quién es, no inventa un nombre', async () => {
      vi.mocked(getCapability).mockResolvedValue(
        mockCapacidad({ ownedByMe: false, organizationName: null }),
      );
      render(<EditCapabilityPage />);
      expect(
        await screen.findByText(/Esta capacidad es de otra institución, y sólo se edita desde ella\./),
      ).toBeDefined();
    });

    it('un rol que no mantiene capacidades: lo dice, y que desde aquí se consultan', async () => {
      sesion.role = 'gestor_regional';
      render(<EditCapabilityPage />);
      expect(
        await screen.findByText(
          /Las capacidades las registran y mantienen las universidades \(gestor institucional\)\. Desde este contexto puedes consultarlas en el listado, no cambiarlas\./,
        ),
      ).toBeDefined();
      noOfreceElFormulario();
    });

    it.each(['empresa', 'operador', 'estado'])(
      'gestor institucional en una organización de tipo %s: dice que no es una universidad y qué hacer',
      async (tipo) => {
        sesion.organizationKind = tipo;
        render(<EditCapabilityPage />);
        expect(
          await screen.findByText(
            /Las capacidades las registra y mantiene una universidad, y Universidad del Biobío no lo es\./,
          ),
        ).toBeDefined();
        expect(screen.getByText(/pídeselo a quien administra la plataforma/)).toBeDefined();
        noOfreceElFormulario();
      },
    );

    it('si no se sabe el tipo de la organización, dice eso y no otra cosa', async () => {
      sesion.organizationKind = undefined;
      render(<EditCapabilityPage />);
      expect(
        await screen.findByText(/No se pudo comprobar el tipo de organización\. Recarga la página\./),
      ).toBeDefined();
      noOfreceElFormulario();
    });

    it('el rol manda sobre la propiedad: sin rol, no se le dice «es de otra institución»', async () => {
      sesion.role = 'representante_empresarial';
      vi.mocked(getCapability).mockResolvedValue(mockCapacidad({ ownedByMe: false }));
      render(<EditCapabilityPage />);
      await screen.findByText(/Las capacidades las registran y mantienen las universidades/);
      expect(document.body.textContent).not.toMatch(/es de otra institución/);
    });
  });

  it('bloquea edición si la capacidad no es propia (ownedByMe: false)', async () => {
    vi.mocked(getCapability).mockResolvedValue(
      mockCapacidad({ ownedByMe: false }),
    );
    render(<EditCapabilityPage />);
    await waitFor(() => {
      expect(screen.getByText(/Esta capacidad es de otra institución/)).toBeDefined();
    });
    expect(screen.queryByLabelText('Título')).toBeNull();
    // La salida es un enlace de verdad, y su nombre no lleva un glifo delante:
    // antes era «← Volver a capacidades», que un lector de pantalla lee con la
    // flecha incluida.
    const volver = screen.getByRole('link', { name: 'Volver a capacidades' });
    expect(volver.getAttribute('href')).toBe('/capabilities');
    expect(volver.textContent).toBe('Volver a capacidades');
    expect(volver.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  describe('cuando guardar falla: qué pasó y qué hacer, y sólo se marca el campo que se sabe (criterio 7)', () => {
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
    /** El 403 del guard, tal como lo escribe el API desde `0f6bb68`. Es un ejemplo: la página no lo conoce. */
    const MOTIVO_DEL_GUARD =
      'El registro y edición de capacidades corresponde a las universidades (gestor institucional). ' +
      'Si tienes ese rol en una universidad, cambia a ese contexto desde la barra superior; ' +
      'si no, pídeselo a quien administra la plataforma.';

    const marcados = () =>
      Array.from(document.querySelectorAll('[aria-invalid="true"]')).map((el) => el.id);

    /** Abre la página, cambia la descripción y pulsa «Guardar cambios». */
    async function guardarConFallo(error: unknown) {
      vi.mocked(updateCapability).mockRejectedValue(error);
      const user = userEvent.setup();
      render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      await user.type(screen.getByLabelText('Descripción'), ' y más');
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
      return { user, alerta: await screen.findByRole('alert') };
    }

    it('un 403 NO marca el título: dice qué pasó, el motivo del servidor y qué hacer', async () => {
      const { alerta } = await guardarConFallo(errorDelApi(MOTIVO_DEL_GUARD, 403, 'VT_AUTH_FORBIDDEN'));
      const texto = alerta.textContent ?? '';
      expect(texto).toContain('No se guardaron los cambios.');
      expect(texto).toContain(MOTIVO_DEL_GUARD);
      expect(texto).toContain('Lo que escribiste sigue en los campos');
      expect(texto).toContain('vuelve al listado para ver cómo quedó');
      // Ningún campo es el culpable.
      expect(marcados()).toEqual([]);
      // Nada de lo que viaja con el error y no es para la persona.
      expect(texto).not.toMatch(/VT_[A-Z_]+/);
      expect(texto).not.toContain('403');
      expect(texto).not.toContain('c0de');
      expect(texto).not.toContain('cap-1');
    });

    it('el foco va al aviso, no al título: está arriba y el botón pulsado abajo', async () => {
      const { alerta } = await guardarConFallo(errorDelApi(MOTIVO_DEL_GUARD, 403, 'VT_AUTH_FORBIDDEN'));
      await waitFor(() => expect(document.activeElement).toBe(alerta));
      expect(alerta.getAttribute('tabindex')).toBe('-1');
      expect(document.activeElement).not.toBe(screen.getByLabelText('Título'));
    });

    it('lo escrito sigue en los campos y se puede volver a guardar', async () => {
      const { user } = await guardarConFallo(errorDelApi(MOTIVO_DEL_GUARD, 403, 'VT_AUTH_FORBIDDEN'));
      expect((screen.getByLabelText('Descripción') as HTMLTextAreaElement).value).toBe(
        'Prototipado rápido y corte láser y más',
      );
      vi.mocked(updateCapability).mockResolvedValue(mockCapacidad());
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
      await waitFor(() => expect(push).toHaveBeenCalledWith('/capabilities'));
      expect(updateCapability).toHaveBeenCalledTimes(2);
    });

    it('un fallo de red tampoco marca ningún campo, y dice qué hacer', async () => {
      const { alerta } = await guardarConFallo(
        errorDelApi(
          'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo; lo que no se guardó sigue en pantalla.',
          0,
          'VT_SIN_CONEXION',
        ),
      );
      expect(alerta.textContent).toContain('No se guardaron los cambios.');
      expect(alerta.textContent).toContain('Revisa tu conexión e inténtalo de nuevo');
      expect(alerta.textContent).not.toContain('VT_SIN_CONEXION');
      expect(marcados()).toEqual([]);
    });

    it('si lo lanzado no trae mensaje, al menos dice qué hacer', async () => {
      const { alerta } = await guardarConFallo('boom');
      expect(alerta.textContent).toContain('No se guardaron los cambios.');
      expect(alerta.textContent).toContain('Inténtalo de nuevo en un momento.');
      expect(alerta.textContent).not.toContain('boom');
      expect(marcados()).toEqual([]);
    });

    it('un 400 que señala el título marca SÓLO el título, y le lleva el foco', async () => {
      const { alerta } = await guardarConFallo(
        errorDelApi('El título de la capacidad no puede superar los 300 caracteres.', 400, 'VT_VALIDATION_FAILED', [
          { field: 'title' },
        ]),
      );
      expect(alerta.textContent).toBe('El título de la capacidad no puede superar los 300 caracteres.');
      expect(marcados()).toEqual(['cap-titulo']);
      expect(document.activeElement).toBe(screen.getByLabelText('Título'));
    });

    it('un 400 que señala la descripción marca la descripción, no el título', async () => {
      await guardarConFallo(
        errorDelApi('La descripción de la capacidad no puede superar los 5000 caracteres.', 400, 'VT_VALIDATION_FAILED', [
          { field: 'description' },
        ]),
      );
      expect(marcados()).toEqual(['cap-descripcion']);
      expect(document.activeElement).toBe(screen.getByLabelText('Descripción'));
    });

    it('un 400 que no señala ningún campo no adivina cuál: ninguno marcado, foco al aviso', async () => {
      // Hoy `capability.service.ts` no manda `details`: el mensaje nombra el
      // problema, pero la página no sabe de qué campo es y no lo inventa.
      const { alerta } = await guardarConFallo(
        errorDelApi('Esa categoría de la taxonomía no existe.', 400, 'VT_VALIDATION_FAILED'),
      );
      expect(alerta.textContent).toContain('Esa categoría de la taxonomía no existe.');
      expect(marcados()).toEqual([]);
      await waitFor(() => expect(document.activeElement).toBe(alerta));
    });

    it('un campo que el servidor señala y no está en pantalla no rompe: foco al aviso', async () => {
      // La unidad sólo existe en el formulario si el tipo es «unidad».
      const { alerta } = await guardarConFallo(
        errorDelApi('El nombre de la unidad no puede superar los 255 caracteres.', 400, 'VT_VALIDATION_FAILED', [
          { field: 'subjectUnit' },
        ]),
      );
      expect(marcados()).toEqual([]);
      await waitFor(() => expect(document.activeElement).toBe(alerta));
    });

    it('corregir el campo rechazado le quita la marca y el aviso', async () => {
      const { user } = await guardarConFallo(
        errorDelApi('La capacidad necesita un título.', 400, 'VT_VALIDATION_FAILED', [{ field: 'title' }]),
      );
      await user.type(screen.getByLabelText('Título'), ' corregido');
      expect(marcados()).toEqual([]);
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('escribir NO retira un fallo que no era de un campo: sigue hasta el siguiente intento', async () => {
      const { user } = await guardarConFallo(errorDelApi(MOTIVO_DEL_GUARD, 403, 'VT_AUTH_FORBIDDEN'));
      await user.type(screen.getByLabelText('Título'), ' x');
      expect(screen.getByRole('alert').textContent).toContain(MOTIVO_DEL_GUARD);
    });

    it('lo que valida la propia página marca su campo: sin unidad, la unidad y no el título', async () => {
      const user = userEvent.setup();
      render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      await user.selectOptions(screen.getByLabelText('¿De quién es la capacidad?'), 'unidad');
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      expect(screen.getByRole('alert').textContent).toBe(
        'Una capacidad de unidad necesita el nombre de la unidad.',
      );
      expect(marcados()).toEqual(['cap-unidad']);
      expect(document.activeElement).toBe(screen.getByLabelText('Nombre de la unidad'));
      expect(updateCapability).not.toHaveBeenCalled();
    });

    it('sin título, se marca el título', async () => {
      const user = userEvent.setup();
      render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      await user.clear(screen.getByLabelText('Título'));
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
      expect(marcados()).toEqual(['cap-titulo']);
    });
  });

  describe('contra un API que no sabe editar (H-2 del CONTRA)', () => {
    /** La capacidad tal como la manda un API anterior a `PATCH /capabilities/{id}`. */
    const delApiAnterior = () => {
      const c = mockCapacidad() as unknown as Record<string, unknown>;
      delete c.puedeValidar;
      delete c.motivoNoPuedeValidar;
      delete c.puedeRetirarDictamen;
      delete c.motivoNoPuedeRetirarDictamen;
      return c as unknown as Capability;
    };

    it('si la capacidad no trae `puedeValidar`, no pinta el formulario: dice que la edición aún no está disponible', async () => {
      // El listado ya no ofrece «Editar» en ese caso, pero aquí se llega
      // también escribiendo la dirección: salía el formulario entero y el
      // guardado fallaba siempre.
      vi.mocked(getCapability).mockResolvedValue(delApiAnterior());
      render(<EditCapabilityPage />);
      expect(
        await screen.findByText(/La edición de capacidades todavía no está disponible: el servidor aún no la ofrece\./),
      ).toBeDefined();
      expect(screen.getByText(/No se ha cambiado nada\./)).toBeDefined();
      expect(screen.queryByLabelText('Título')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Guardar cambios' })).toBeNull();
      expect(screen.getByRole('link', { name: 'Volver a capacidades' }).getAttribute('href')).toBe(
        '/capabilities',
      );
      expect(updateCapability).not.toHaveBeenCalled();
    });

    it('axe sin violaciones en ese estado', async () => {
      vi.mocked(getCapability).mockResolvedValue(delApiAnterior());
      const { container } = render(<EditCapabilityPage />);
      await screen.findByText(/todavía no está disponible/);
      expect(await axe(container)).toHaveNoViolations();
    });

    it.each([
      // Lo que responde el API cuando la ruta no existe (`app.module.ts`).
      ['la ruta no existe', 'Esa dirección no existe en el API. Revisa la ruta y vuelve a intentarlo.'],
      // Lo que responde cuando la capacidad ya no está.
      ['la capacidad ya no está', 'Esa capacidad no existe o no está disponible.'],
    ])('un 404 al guardar (%s) no pinta el mensaje del servidor: dice qué pasó y qué hacer', async (_caso, delServidor) => {
      vi.mocked(updateCapability).mockRejectedValue(
        Object.assign(new Error(delServidor), { status: 404, code: 'VT_NOT_FOUND', details: [{ field: 'title' }] }),
      );
      const user = userEvent.setup();
      render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      await user.type(screen.getByLabelText('Descripción'), ' y más');
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      const alerta = await screen.findByRole('alert');
      const texto = alerta.textContent ?? '';
      expect(texto).toContain('No se guardaron los cambios.');
      expect(texto).toContain('Esta capacidad ya no se puede editar desde aquí');
      expect(texto).toContain('Vuelve al listado para ver si sigue ahí');
      expect(texto).toContain('por si quieres copiarlo antes de salir');
      // Ni «la dirección», ni «la ruta», ni el consejo de reintentar.
      expect(texto).not.toMatch(/dirección|ruta|API|volver a intentarlo/);
      expect(texto).not.toMatch(/VT_[A-Z_]+|404/);
      // Un 404 no es de ningún campo, diga lo que diga `details`.
      expect(document.querySelectorAll('[aria-invalid="true"]').length).toBe(0);
      await waitFor(() => expect(document.activeElement).toBe(alerta));
      // Lo escrito sigue ahí, para poder copiarlo.
      expect((screen.getByLabelText('Descripción') as HTMLTextAreaElement).value).toContain(' y más');
    });
  });

  describe('cuando la capacidad no se puede leer', () => {
    it('un fallo de lectura lo dice, con el detalle, y «Reintentar» la vuelve a pedir', async () => {
      vi.mocked(getCapability)
        .mockReset()
        .mockRejectedValueOnce(
          Object.assign(new Error('El servidor no pudo atender la solicitud en este momento.'), {
            status: 503,
            code: 'VT_INTERNAL',
          }),
        )
        .mockResolvedValue(mockCapacidad());
      const user = userEvent.setup();
      render(<EditCapabilityPage />);

      const alerta = await screen.findByRole('alert');
      expect(alerta.textContent).toContain('No se pudo cargar la capacidad.');
      expect(alerta.textContent).toContain('El servidor no pudo atender la solicitud');
      expect(document.body.textContent).not.toMatch(/VT_INTERNAL|503/);
      // No se pinta un formulario vacío como si la capacidad no tuviera datos.
      expect(screen.queryByLabelText('Título')).toBeNull();
      expect(screen.getByRole('link', { name: 'Volver a capacidades' })).toBeDefined();

      await user.click(screen.getByRole('button', { name: 'Reintentar' }));
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      expect(getCapability).toHaveBeenCalledTimes(2);
    });

    it('si el servidor dice que no existe, no ofrece reintentar: la salida es volver al listado', async () => {
      vi.mocked(getCapability)
        .mockReset()
        .mockRejectedValue(
          Object.assign(new Error('Esa capacidad no existe o no está disponible.'), {
            status: 404,
            code: 'VT_NOT_FOUND',
          }),
        );
      render(<EditCapabilityPage />);
      const alerta = await screen.findByRole('alert');
      expect(alerta.textContent).toContain('Esa capacidad no existe o no está disponible.');
      expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
      expect(screen.getByRole('link', { name: 'Volver a capacidades' }).getAttribute('href')).toBe(
        '/capabilities',
      );
      expect(document.body.textContent).not.toMatch(/VT_NOT_FOUND|404/);
    });

    it('mientras carga lo dice como estado, y dice qué', () => {
      vi.mocked(getCapability).mockReset().mockReturnValue(new Promise(() => {}));
      render(<EditCapabilityPage />);
      expect(screen.getByRole('status').textContent).toBe('Cargando la capacidad…');
    });

    it('sin identificador en la dirección no se queda cargando para siempre', () => {
      params.id = '';
      render(<EditCapabilityPage />);
      expect(screen.getByText('La capacidad no existe o no está disponible.')).toBeDefined();
      expect(getCapability).not.toHaveBeenCalled();
    });
  });

  describe('teclado y axe (criterio 12)', () => {
    /** Lo que tiene el foco: la etiqueta del campo, o el texto del enlace o botón. */
    const dondeEstaElFoco = () => {
      const el = document.activeElement as HTMLElement;
      if (el === document.body) return '(fuera)';
      const etiqueta = el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent : null;
      // La etiqueta de un campo obligatorio lleva su marca: se quita para leerla.
      return (etiqueta ?? el.textContent ?? '').replace(/\s*\*.*$/, '').trim();
    };

    async function recorrer(veces: number) {
      const user = userEvent.setup();
      const recorrido: string[] = [];
      for (let i = 0; i < veces; i += 1) {
        await user.tab();
        recorrido.push(dondeEstaElFoco());
      }
      return recorrido;
    }

    it('el tabulador recorre el formulario en el orden en que se ve, y acaba en «Guardar cambios»', async () => {
      vi.mocked(listTaxonomy).mockResolvedValue([
        { id: '0a000000-0000-4000-8000-00000000000a', code: 'AGRO', label: 'Agroindustria', parentId: null },
      ]);
      vi.mocked(getCapability).mockResolvedValue(
        // Validada y de unidad: con el aviso arriba y todos los campos a la vista.
        mockCapacidad({ validationStatus: 'validada', subjectType: 'unidad', subjectUnit: 'Facultad de Ingeniería' }),
      );
      render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Categoría')).toBeDefined());
      expect(screen.getByRole('note')).toBeDefined();

      expect(await recorrer(7)).toEqual([
        // El aviso de arriba es texto: el tabulador no se para en él.
        '¿De quién es la capacidad?',
        'Nombre de la unidad',
        'Título',
        'Descripción',
        'Categoría',
        'Cancelar',
        'Guardar cambios',
      ]);
      // Y es lo último: no queda nada escondido detrás.
      expect(await recorrer(1)).toEqual(['(fuera)']);
    });

    it('una capacidad de persona no ofrece cambiar el sujeto: el recorrido empieza en el título', async () => {
      vi.mocked(getCapability).mockResolvedValue(
        mockCapacidad({ subjectType: 'persona', personName: 'María Fuentes' }),
      );
      render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      expect(await recorrer(4)).toEqual(['Título', 'Descripción', 'Cancelar', 'Guardar cambios']);
    });

    it('se guarda sin ratón: Intro en el título envía el formulario', async () => {
      const user = userEvent.setup();
      render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      await user.type(screen.getByLabelText('Título'), ' 2{Enter}');
      await waitFor(() =>
        expect(updateCapability).toHaveBeenCalledWith('cap-1', { title: 'Laboratorio de Fabricación 2' }),
      );
    });

    it('«Guardar cambios» se activa con Espacio', async () => {
      const user = userEvent.setup();
      render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      await user.type(screen.getByLabelText('Descripción'), ' y más');
      screen.getByRole('button', { name: 'Guardar cambios' }).focus();
      await user.keyboard(' ');
      await waitFor(() => expect(updateCapability).toHaveBeenCalledTimes(1));
    });

    it('ningún elemento no interactivo entra en el orden de tabulación', async () => {
      vi.mocked(updateCapability).mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
      const user = userEvent.setup();
      const { container } = render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      await user.type(screen.getByLabelText('Descripción'), ' y más');
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
      await screen.findByRole('alert');
      // Sólo el aviso de error, y con -1: recibe el foco por programa.
      expect(
        Array.from(container.querySelectorAll('[tabindex]')).map((el) => [
          el.getAttribute('role'),
          el.getAttribute('tabindex'),
        ]),
      ).toEqual([['alert', '-1']]);
    });

    it('axe sin violaciones con el aviso de un fallo al guardar', async () => {
      vi.mocked(updateCapability).mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
      const user = userEvent.setup();
      const { container } = render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      await user.type(screen.getByLabelText('Descripción'), ' y más');
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
      await screen.findByRole('alert');
      expect(await axe(container)).toHaveNoViolations();
    });

    it('axe sin violaciones con un campo marcado como rechazado', async () => {
      const user = userEvent.setup();
      const { container } = render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      await user.clear(screen.getByLabelText('Título'));
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
      expect(screen.getByLabelText('Título').getAttribute('aria-invalid')).toBe('true');
      expect(await axe(container)).toHaveNoViolations();
    });

    it('axe sin violaciones con «no cambiaste nada»', async () => {
      const user = userEvent.setup();
      const { container } = render(<EditCapabilityPage />);
      await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
      await screen.findByRole('status');
      expect(await axe(container)).toHaveNoViolations();
    });

    it('axe sin violaciones cuando la capacidad no se pudo leer', async () => {
      vi.mocked(getCapability)
        .mockReset()
        .mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
      const { container } = render(<EditCapabilityPage />);
      await screen.findByRole('alert');
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  it('«Cancelar» navega: es un enlace al listado, no un botón', async () => {
    render(<EditCapabilityPage />);
    await waitFor(() => expect(screen.getByLabelText('Título')).toBeDefined());
    expect(screen.getByRole('link', { name: 'Cancelar' }).getAttribute('href')).toBe('/capabilities');
    expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull();
  });
});
