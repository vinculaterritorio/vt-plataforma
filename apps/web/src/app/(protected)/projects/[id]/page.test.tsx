/**
 * Ficha de proyecto — M05. Tres cosas que se rompieron de verdad y que un test
 * de «renderiza sin explotar» no habría notado:
 *
 *  1. Dos membresías de la MISMA persona en la MISMA organización dejaban dos
 *     opciones con texto idéntico en «Asignar persona». El API ya las distingue
 *     (`membershipRole`); era la etiqueta la que las juntaba. Elegir a ciegas
 *     entre dos opciones iguales no es elegir.
 *  2. Un riesgo `mitigado` se quedaba sin ningún botón: «cerrado» no se
 *     alcanzaba nunca desde la pantalla, aunque el API lo acepta. El registro
 *     de riesgos crecía y no se vaciaba.
 *  3. «Marcar cumplido» no mandaba fecha, así que la ponía `CURRENT_DATE` de
 *     PostgreSQL —la del servidor—. Con la base en UTC y quien pulsa en Chile,
 *     un clic a las 22:57 del día 5 fechaba el hito el día 6.
 *
 * Cada uno se comprueba por los dos lados: lo que debe verse y lo que NO debe
 * verse.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import ProjectDetailPage from './page';
import { esperaObligatorio, esperaOpcional, leyendaEn } from '@/__tests__/obligatorio';
import { axe } from 'jest-axe';
import { listOrganizationDirectory } from '@/services/organizations';
import { getAuditLog } from '@/services/audit';
import { escapeEnDialogo } from '@/__tests__/escape-en-dialogo';
import { comprobarMinimo } from '@/__tests__/minimo';
import { MIN_NOTA_CIERRE_PROYECTO } from '@vt/contracts';
import {
  getProject,
  closeProject,
  createMilestone,
  createDeliverable,
  registerRisk,
  addMember,
  addOrganization,
  listMilestones,
  meetMilestone,
  listDeliverables,
  listRisks,
  changeRiskStatus,
  listMembers,
  listOrganizations,
  listCandidateMembers,
} from '@/services/projects';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'proj-1' }),
}));

vi.mock('@/services/projects', () => ({
  getProject: vi.fn(),
  changeProjectStatus: vi.fn(),
  closeProject: vi.fn(),
  listMilestones: vi.fn(),
  createMilestone: vi.fn(),
  meetMilestone: vi.fn(),
  listDeliverables: vi.fn(),
  createDeliverable: vi.fn(),
  deliverDeliverable: vi.fn(),
  listRisks: vi.fn(),
  registerRisk: vi.fn(),
  changeRiskStatus: vi.fn(),
  listMembers: vi.fn(),
  addMember: vi.fn(),
  listOrganizations: vi.fn(),
  addOrganization: vi.fn(),
  listCandidateMembers: vi.fn(),
}));

// Sólo se sustituye la lectura: `actorDelEvento` es la de verdad (#287).
vi.mock('@/services/audit', async (original) => ({
  ...(await original<typeof import('@/services/audit')>()),
  getAuditLog: vi.fn(async () => []),
}));
vi.mock('@/services/organizations', () => ({
  listOrganizationDirectory: vi.fn(async () => []),
}));
vi.mock('@/services/challenges', () => ({ getChallenge: vi.fn() }));

// M13 y M09 viven dentro de la ficha pero son de otros módulos: aquí sólo
// estorbarían con sus propias llamadas al API.
vi.mock('@/components/ProjectFunding', () => ({ ProjectFunding: () => null }));

// M07 (Oleada A): prácticas asociadas. Sin doblar la lectura, su FalloDeCarga
// con role=alert ensucia comprobarMinimo de la nota de cierre (#280).
vi.mock('@/services/internships', async (o) => ({
  ...((await o()) as object),
  listOpportunities: vi.fn(async () => ({ oportunidades: [], total: 0 })),
}));

/*
 * La ficha lee la sesión desde el 09-09-2026, para volver a pedir los datos
 * cuando se cambia de contexto: sin eso enseñaba lo del contexto anterior con
 * el nombre del nuevo. Ver `contexts/clave-de-contexto.ts`.
 *
 * Aquí se sustituye por lo mismo que hace la ficha de desafío, que ya
 * dependía de la sesión: sin proveedor, `useSession` lanza y la pantalla no
 * renderiza nada. El contexto es fijo a propósito —esta suite no mide el
 * cambio de contexto, eso vive en `e2e/contexto-y-fichas.spec.ts`, que lo
 * pulsa de verdad en un navegador.
 */
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: {
      activeContext: {
        membershipId: 'mem-1',
        organizationId: 'org-1',
        organizationName: 'UnACh',
        role: 'gestor_institucional',
      },
      platformAdmin: false,
    },
  }),
}));
vi.mock('@/components/ProjectMeetings', () => ({ ProjectMeetings: () => null }));

const proyecto = {
  id: 'proj-1',
  title: 'Riego tecnificado en San Carlos',
  summary: null,
  status: 'ejecucion',
  challengeId: null,
  startedOn: null,
  deadline: null,
  closedAt: null,
  closureNote: null,
  createdAt: '2026-09-01T12:00:00.000Z',
  updatedAt: '2026-09-01T12:00:00.000Z',
};

const hito = {
  id: 'hito-1',
  projectId: 'proj-1',
  title: 'Diagnóstico de canales',
  plannedOn: '2026-10-15',
  metOn: null,
  createdAt: '2026-09-01T12:00:00.000Z',
};

const riesgo = (status: string) => ({
  id: 'riesgo-1',
  projectId: 'proj-1',
  description: 'La contraparte no entrega los datos de riego',
  likelihood: 'media',
  impact: 'medio',
  mitigation: null,
  status,
  createdAt: '2026-09-01T12:00:00.000Z',
});

/**
 * Las DOS membresías de María en la MISMA organización. Es el caso del seed
 * (`db/seed-dev.sql`), no uno inventado: `gestor_institucional` y
 * `representante_empresarial` en la Universidad Adventista de Chile.
 */
const candidatos = [
  {
    membershipId: 'm-11',
    fullName: 'María Fuentes',
    organizationName: 'Universidad Adventista de Chile',
    membershipRole: 'gestor_institucional',
  },
  {
    membershipId: 'm-16',
    fullName: 'María Fuentes',
    organizationName: 'Universidad Adventista de Chile',
    membershipRole: 'representante_empresarial',
  },
];

beforeEach(() => {
  /*
   * jsdom no implementa `<dialog>` (ver `admin/memberships/page.test.tsx`): el
   * apaño pone `open` y lleva el foco al primer botón, como `showModal()`. Lo
   * que NO emula es devolver el foco al cerrar, y por eso sirve: si la ficha no
   * lo devuelve ella, aquí se queda donde estaba.
   */
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
    this.querySelector<HTMLElement>('button')?.focus();
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
  vi.mocked(getProject).mockResolvedValue(proyecto);
  vi.mocked(listMilestones).mockResolvedValue([hito]);
  vi.mocked(listDeliverables).mockResolvedValue([]);
  vi.mocked(listRisks).mockResolvedValue([riesgo('abierto')]);
  vi.mocked(listMembers).mockResolvedValue([]);
  vi.mocked(listOrganizations).mockResolvedValue([]);
  vi.mocked(listCandidateMembers).mockResolvedValue(candidatos);
  vi.mocked(meetMilestone).mockResolvedValue({ ...hito, metOn: '2026-09-05' });
  vi.mocked(changeRiskStatus).mockResolvedValue(riesgo('cerrado'));
});

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.setSystemTime(vi.getRealSystemTime());
});

const cargada = async () => {
  render(<ProjectDetailPage />);
  await waitFor(() => expect(screen.getByText('Riego tecnificado en San Carlos')).toBeTruthy());
};

describe('M05 · ficha de proyecto', () => {
  it('distingue dos membresías de la misma persona en la misma organización', async () => {
    await cargada();
    // Desde #229 el alta está plegada: primero se abre.
    fireEvent.click(screen.getByRole('button', { name: 'Añadir persona al equipo' }));

    const selector = screen.getByLabelText('Asignar persona') as HTMLSelectElement;
    const textos = [...selector.options].map((o) => o.textContent).filter((t) => t !== 'Elige una');

    // Lo que debe pasar: los dos papeles se leen y se pueden separar.
    expect(textos).toEqual([
      'María Fuentes · Gestor institucional · Universidad Adventista de Chile',
      'María Fuentes · Representante empresarial · Universidad Adventista de Chile',
    ]);
    // Lo que NO debe pasar: dos opciones con el mismo texto.
    expect(new Set(textos).size, 'dos opciones idénticas son una opción a ciegas').toBe(
      textos.length,
    );
  });

  it('un riesgo mitigado todavía se puede cerrar', async () => {
    vi.mocked(listRisks).mockResolvedValue([riesgo('mitigado')]);
    await cargada();

    const fila = screen.getByText('La contraparte no entrega los datos de riego')
      .closest('li') as HTMLElement;

    // Lo que debe pasar: quedan salidas.
    expect(within(fila).getByRole('button', { name: 'Cerrar riesgo' })).toBeTruthy();
    // Y lo que no: no se vuelve a ofrecer «Mitigado» sobre un riesgo mitigado.
    expect(within(fila).queryByRole('button', { name: 'Mitigado' })).toBeNull();

    fireEvent.click(within(fila).getByRole('button', { name: 'Cerrar riesgo' }));
    await waitFor(() =>
      expect(vi.mocked(changeRiskStatus).mock.calls[0]).toEqual(['riesgo-1', 'cerrado']),
    );
  });

  it('un riesgo cerrado ya no ofrece nada', async () => {
    vi.mocked(listRisks).mockResolvedValue([riesgo('cerrado')]);
    await cargada();

    const fila = screen.getByText('La contraparte no entrega los datos de riego')
      .closest('li') as HTMLElement;
    expect(within(fila).queryAllByRole('button')).toEqual([]);
  });

  it('pinta la fecha comprometida tal cual, sin pasarla por un huso', async () => {
    vi.mocked(listMilestones).mockResolvedValue([{ ...hito, metOn: '2026-10-20' }]);
    await cargada();

    const fila = screen.getByText('Diagnóstico de canales').closest('li') as HTMLElement;
    // `new Date('2026-10-15')` es medianoche UTC, y en Chile se pinta 14-10.
    // El hito comprometido para el 15 tiene que leerse 15.
    expect(fila.textContent).toContain('Comprometido para el 15-10-2026');
    expect(fila.textContent).toContain('cumplido el 20-10-2026');
    expect(fila.textContent, 'un dia de menos es el defecto que esto arregla').not.toContain(
      '14-10-2026',
    );
  });

  it('«Marcar cumplido» manda el día de quien pulsa, no el del servidor', async () => {
    // 05-09-2026 a las 22:57 en Chile continental (UTC-4): en UTC ya es día 6,
    // que es exactamente la fecha que ponía `CURRENT_DATE`.
    const instante = new Date('2026-09-06T02:57:00.000Z');
    vi.setSystemTime(instante);

    await cargada();
    fireEvent.click(screen.getByRole('button', { name: 'Marcar cumplido' }));
    await waitFor(() => expect(vi.mocked(meetMilestone)).toHaveBeenCalled());

    const [, fechaEnviada] = vi.mocked(meetMilestone).mock.calls[0]!;
    const hoyLocal = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(instante);
    expect(fechaEnviada, 'la fecha tiene que ser la del reloj de quien pulsa').toBe(hoyLocal);
    // Y no puede quedar sin fecha: sin ella el API cae en el CURRENT_DATE del
    // servidor, que es el defecto que esto arregla.
    expect(fechaEnviada).toBeTruthy();
  });
});

describe('#223 · la ficha marca lo que el API exige', () => {
  it('nota de cierre, hito (título y fecha), entregable y riesgo sí; los niveles de riesgo no', async () => {
    await cargada();
    // Desde #229 cada alta está plegada: se abren todas para mirarlas.
    for (const abrir of ['Cerrar proyecto', 'Añadir hito', 'Añadir entregable', 'Registrar riesgo']) {
      fireEvent.click(screen.getByRole('button', { name: abrir }));
    }
    // project.service: nota >= 10, «El hito necesita un título» y su fecha,
    // «El entregable necesita un título», «El riesgo necesita una descripción».
    esperaObligatorio(screen.getByLabelText('Nota de cierre'));
    esperaObligatorio(screen.getByLabelText('Nuevo hito'));
    esperaObligatorio(screen.getByLabelText('Fecha comprometida'));
    esperaObligatorio(screen.getByLabelText('Nuevo entregable'));
    esperaObligatorio(screen.getByLabelText('Nuevo riesgo'));
    // Desplegables sin opción vacía: no se pueden dejar en blanco.
    esperaOpcional(screen.getByLabelText('Probabilidad'));
    esperaOpcional(screen.getByLabelText('Impacto'));
    // Y el mínimo se dice antes de fallar, no después.
    expect(document.getElementById('project-closure-minimo')?.textContent).toContain(
      `al menos ${MIN_NOTA_CIERRE_PROYECTO} caracteres`,
    );
    expect(leyendaEn(document.body)).not.toBeNull();
  });
});

/*
 * #229 · la ficha se lee primero y se edita a pedido.
 *
 * Antes, seis formularios siempre abiertos se intercalaban con lo que se lee.
 * Ahora cada alta es un botón «Añadir X» que la despliega en su sitio. Lo que
 * se fija por cada una de las seis, y que falla contra la ficha anterior:
 *  - plegada por defecto (el campo no existe; el botón dice aria-expanded=false);
 *  - al abrir, el foco en el primer campo;
 *  - Escape y «Cancelar» cierran y devuelven el foco al botón;
 *  - guardar bien cierra, devuelve el foco y deja un aviso en role=status;
 *  - guardar mal NO cierra y el mensaje queda DENTRO del formulario.
 */
describe('#229 · altas plegadas en la ficha de proyecto', () => {
  type Alta = {
    nombre: string;
    abrir: string;
    primerCampo: string;
    servicio: () => ReturnType<typeof vi.fn>;
    rellenar: () => void;
    exito: string;
    /** A dónde vuelve el foco tras guardar bien; por defecto, al disparador. */
    focoTrasGuardar?: string;
    /** El guardado pasa por un modal de confirmación (sólo el cierre). */
    confirmar?: boolean;
    /** A qué campo va el foco si el guardado falla; por defecto no se mueve. */
    focoTrasError?: string;
  };

  const altas: Alta[] = [
    {
      nombre: 'hito',
      abrir: 'Añadir hito',
      primerCampo: 'Nuevo hito',
      servicio: () => vi.mocked(createMilestone),
      rellenar: () => {
        fireEvent.change(screen.getByLabelText('Nuevo hito'), { target: { value: 'Informe' } });
        fireEvent.change(screen.getByLabelText('Fecha comprometida'), {
          target: { value: '2026-11-01' },
        });
      },
      exito: 'Hito añadido.',
    },
    {
      nombre: 'entregable',
      abrir: 'Añadir entregable',
      primerCampo: 'Nuevo entregable',
      servicio: () => vi.mocked(createDeliverable),
      rellenar: () =>
        fireEvent.change(screen.getByLabelText('Nuevo entregable'), {
          target: { value: 'Informe final' },
        }),
      exito: 'Entregable añadido.',
    },
    {
      nombre: 'riesgo',
      abrir: 'Registrar riesgo',
      primerCampo: 'Nuevo riesgo',
      servicio: () => vi.mocked(registerRisk),
      rellenar: () =>
        fireEvent.change(screen.getByLabelText('Nuevo riesgo'), {
          target: { value: 'Sequía' },
        }),
      exito: 'Riesgo registrado.',
    },
    {
      nombre: 'organización',
      abrir: 'Añadir organización',
      primerCampo: 'Sumar organización',
      servicio: () => vi.mocked(addOrganization),
      rellenar: () =>
        fireEvent.change(screen.getByLabelText('Sumar organización'), {
          target: { value: 'org-2' },
        }),
      exito: 'Organización sumada al proyecto.',
    },
    {
      nombre: 'persona',
      abrir: 'Añadir persona al equipo',
      primerCampo: 'Asignar persona',
      servicio: () => vi.mocked(addMember),
      rellenar: () =>
        fireEvent.change(screen.getByLabelText('Asignar persona'), {
          target: { value: 'm-11' },
        }),
      exito: 'Persona sumada al equipo.',
    },
    {
      nombre: 'nota de cierre',
      abrir: 'Cerrar proyecto',
      primerCampo: 'Nota de cierre',
      servicio: () => vi.mocked(closeProject),
      rellenar: () =>
        fireEvent.change(screen.getByLabelText('Nota de cierre'), {
          target: { value: 'Se entregó el informe final a la comunidad.' },
        }),
      exito: 'Proyecto cerrado. Sólo puede pasar a evaluación.',
      // Cerrar retira el alta de cierre; queda una sola salida.
      focoTrasGuardar: 'En evaluación',
      confirmar: true,
      focoTrasError: 'Nota de cierre',
    },
  ];

  beforeEach(() => {
    vi.mocked(listOrganizationDirectory).mockResolvedValue([
      { id: 'org-2', legalName: 'Municipalidad de San Carlos' },
    ]);
    for (const alta of altas) alta.servicio().mockResolvedValue({});
  });

  /** Pulsa la confirmación del modal de cierre, si el alta la lleva. */
  const confirmarSiHace = async (alta: Alta) => {
    if (!alta.confirmar) return;
    fireEvent.click(await screen.findByRole('button', { name: 'Sí, cerrar el proyecto' }));
  };

  const disparador = async (nombre: string) =>
    (await screen.findByRole('button', { name: nombre })) as HTMLButtonElement;

  for (const alta of altas) {
    describe(alta.nombre, () => {
      it('está plegada por defecto', async () => {
        await cargada();
        const boton = await disparador(alta.abrir);
        expect(boton.getAttribute('aria-expanded')).toBe('false');
        expect(screen.queryByLabelText(alta.primerCampo), 'el formulario no debe verse').toBeNull();
      });

      it('al abrir, el foco va al primer campo', async () => {
        await cargada();
        const boton = await disparador(alta.abrir);
        fireEvent.click(boton);
        expect(boton.getAttribute('aria-expanded')).toBe('true');
        const campo = screen.getByLabelText(alta.primerCampo);
        await waitFor(() => expect(document.activeElement).toBe(campo));
        expect(document.getElementById(boton.getAttribute('aria-controls')!)).not.toBeNull();
      });

      it('Escape cierra y devuelve el foco al botón', async () => {
        await cargada();
        const boton = await disparador(alta.abrir);
        fireEvent.click(boton);
        const campo = screen.getByLabelText(alta.primerCampo);
        fireEvent.keyDown(campo, { key: 'Escape' });
        expect(screen.queryByLabelText(alta.primerCampo)).toBeNull();
        expect(document.activeElement).toBe(boton);
        expect(alta.servicio()).not.toHaveBeenCalled();
      });

      it('«Cancelar» cierra y devuelve el foco al botón', async () => {
        await cargada();
        const boton = await disparador(alta.abrir);
        fireEvent.click(boton);
        fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
        expect(screen.queryByLabelText(alta.primerCampo)).toBeNull();
        expect(document.activeElement).toBe(boton);
      });

      it('guardar bien cierra, devuelve el foco y lo anuncia', async () => {
        if (alta.focoTrasGuardar) {
          // Tras cerrar, la ficha vuelve cerrada.
          vi.mocked(getProject)
            .mockResolvedValueOnce(proyecto)
            .mockResolvedValue({
              ...proyecto,
              closedAt: '2026-09-29T12:00:00.000Z',
              closureNote: 'Se entregó el informe final a la comunidad.',
            });
        }
        await cargada();
        const boton = await disparador(alta.abrir);
        fireEvent.click(boton);
        alta.rellenar();
        const form = screen.getByLabelText(alta.primerCampo).closest('form')!;
        fireEvent.submit(form);
        await confirmarSiHace(alta);

        await waitFor(() => expect(alta.servicio()).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(screen.queryByLabelText(alta.primerCampo)).toBeNull());
        const destino = alta.focoTrasGuardar
          ? screen.getByRole('button', { name: alta.focoTrasGuardar })
          : boton;
        await waitFor(() => expect(document.activeElement).toBe(destino));
        const avisos = screen.getAllByRole('status').map((s) => s.textContent);
        expect(avisos).toContain(alta.exito);
      });

      it('guardar mal no cierra y dice qué pasó dentro del formulario', async () => {
        alta.servicio().mockRejectedValueOnce(
          new Error('Falta un dato que el servidor exige: revisa el formulario.'),
        );
        await cargada();
        fireEvent.click(await disparador(alta.abrir));
        alta.rellenar();
        const form = screen.getByLabelText(alta.primerCampo).closest('form')!;
        // Se pulsa «guardar» con el foco en él, como en el navegador. jsdom no
        // saca el foco de un botón que se deshabilita (Chrome sí: QA lo vio
        // caer a BODY), así que sólo un destino EXPLÍCITO pasa esta prueba.
        const guardar = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
        guardar.focus();
        fireEvent.click(guardar);
        await confirmarSiHace(alta);

        const alerta = await within(form).findByRole('alert');
        expect(alerta.textContent).toContain('revisa el formulario');
        expect(screen.getByLabelText(alta.primerCampo), 'el formulario sigue abierto').toBeTruthy();
        await waitFor(() =>
          expect(
            document.activeElement,
            'tras un error el foco va al primer campo, no se queda en el botón deshabilitado',
          ).toBe(screen.getByLabelText(alta.focoTrasError ?? alta.primerCampo)),
        );
      });
    });
  }

  it('enuncia quién ve lo que se guarda (guardar ≠ publicar)', async () => {
    await cargada();
    expect(screen.getByText(/se guarda, no se publica: la ve sólo tu organización/)).toBeTruthy();
  });

  it('sin violaciones de axe, plegada y con las seis altas abiertas', async () => {
    const { container } = render(<ProjectDetailPage />);
    await screen.findByRole('button', { name: 'Añadir organización' });
    expect((await axe(container)).violations).toEqual([]);
    for (const alta of altas) fireEvent.click(screen.getByRole('button', { name: alta.abrir }));
    expect((await axe(container)).violations).toEqual([]);
    // axe sobre la ficha entera, dos veces, tarda ~13 s en esta máquina: con
    // el tope de 15 s de la suite, una máquina cargada lo daría por fallido.
  }, 60_000);
});

/*
 * #229 · cerrar el proyecto es irreversible, y lo irreversible se confirma en
 * un modal (CLAUDE.md). La nota se escribe en el alta desplegable; «Continuar
 * al cierre» abre la confirmación y NADA se manda al API hasta confirmar.
 */
describe('#229 · el cierre se confirma en un modal', () => {
  const NOTA = 'Se entregó el informe final a la comunidad.';

  const hastaElModal = async () => {
    await cargada();
    fireEvent.click(await screen.findByRole('button', { name: 'Cerrar proyecto' }));
    fireEvent.change(screen.getByLabelText('Nota de cierre'), { target: { value: NOTA } });
    const continuar = screen.getByRole('button', { name: 'Continuar al cierre' });
    continuar.focus();
    fireEvent.click(continuar);
    const dialogo = await waitFor(() => {
      const d = document.querySelector('dialog');
      expect(d?.open, 'el modal no se abrió').toBe(true);
      return d as HTMLDialogElement;
    });
    return { continuar, dialogo };
  };

  it('sin nota no abre el modal: lo dice en el formulario', async () => {
    await cargada();
    fireEvent.click(await screen.findByRole('button', { name: 'Cerrar proyecto' }));
    const form = screen.getByLabelText('Nota de cierre').closest('form')!;
    fireEvent.submit(form);
    const alerta = await within(form).findByRole('alert');
    expect(alerta.textContent).toMatch(/Escribe la nota de cierre/);
    expect(document.querySelector('dialog')?.open).toBe(false);
    expect(vi.mocked(closeProject)).not.toHaveBeenCalled();
  });

  it('abre el modal con el foco en «Cancelar» y sin mandar nada todavía', async () => {
    const { dialogo } = await hastaElModal();
    expect(document.activeElement).toBe(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(vi.mocked(closeProject)).not.toHaveBeenCalled();
    // Lo que se vuelve imposible, dicho con la regla del servicio.
    expect(dialogo.textContent).toMatch(/No se puede reabrir: después sólo podrá pasar a «En evaluación»/);
    expect(dialogo.textContent).toMatch(/La nota de cierre no se podrá cambiar/);
    // Y lo que sigue siendo posible, para no prometer de más.
    expect(dialogo.textContent).toMatch(/Hitos, entregables y riesgos se podrán seguir registrando/);
    const confirmar = within(dialogo).getByRole('button', { name: 'Sí, cerrar el proyecto' });
    expect(confirmar.className, 'lo irreversible va en la variante de peligro').toMatch(/danger/);
  });

  it('«Cancelar» cierra el modal, no cierra el proyecto y devuelve el foco', async () => {
    const { continuar, dialogo } = await hastaElModal();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(dialogo.open).toBe(false));
    await waitFor(() => expect(document.activeElement).toBe(continuar));
    expect(vi.mocked(closeProject)).not.toHaveBeenCalled();
    // La nota sigue ahí: cancelar la confirmación no es tirar lo escrito.
    expect((screen.getByLabelText('Nota de cierre') as HTMLTextAreaElement).value).toBe(NOTA);
  });

  it('Escape en el modal hace lo mismo que «Cancelar»', async () => {
    const { continuar, dialogo } = await hastaElModal();
    // jsdom no emite el `cancel` que sigue al Escape; ver escape-en-dialogo.ts.
    escapeEnDialogo(dialogo);
    await waitFor(() => expect(dialogo.open).toBe(false));
    await waitFor(() => expect(document.activeElement).toBe(continuar));
    expect(vi.mocked(closeProject)).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Nota de cierre'), 'el alta de la nota sigue abierta').toBeTruthy();
  });

  it('confirmar manda la nota, cierra el modal y lleva el foco a «En evaluación»', async () => {
    vi.mocked(closeProject).mockResolvedValue({} as never);
    vi.mocked(getProject)
      .mockResolvedValueOnce(proyecto)
      .mockResolvedValue({ ...proyecto, closedAt: '2026-09-29T12:00:00.000Z', closureNote: NOTA });
    const { dialogo } = await hastaElModal();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, cerrar el proyecto' }));
    await waitFor(() => expect(vi.mocked(closeProject)).toHaveBeenCalledWith('proj-1', NOTA));
    await waitFor(() => expect(dialogo.open).toBe(false));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'En evaluación' })),
    );
  });

  /*
   * #280. Hasta el 05-10-2026 sólo frenaba la nota VACÍA: con 1..MIN-1
   * caracteres se abría la confirmación de algo irreversible, la persona
   * confirmaba y el API devolvía 400. El mínimo lo decía el API después, no la
   * pantalla antes. Ahora sigue el patrón de #274 (`minimo.ts`): botón apagado,
   * nota atada al campo y al botón, y alerta si el envío llega igual.
   *
   * La nota es permanente: además del mínimo dice que se pedirá confirmación.
   */
  it('con la nota por debajo del mínimo no ofrece el envío, y forzado ni abre el modal ni llama al API (#280)', async () => {
    await cargada();
    fireEvent.click(await screen.findByRole('button', { name: 'Cerrar proyecto' }));
    const campo = () => screen.getByLabelText('Nota de cierre');
    const boton = () => screen.getByRole('button', { name: 'Continuar al cierre' });

    // Forzado con MIN-1: ni modal ni API. `comprobarMinimo` mira la alerta y
    // el servicio; el modal se mira aquí.
    fireEvent.change(campo(), { target: { value: 'x'.repeat(MIN_NOTA_CIERRE_PROYECTO - 1) } });
    fireEvent.submit(campo().closest('form')!);
    const alerta = await within(campo().closest('form')!).findByRole('alert');
    expect(alerta.textContent).toContain(`al menos ${MIN_NOTA_CIERRE_PROYECTO} caracteres`);
    expect(document.querySelector('dialog')?.open, 'el modal no debe abrirse').toBe(false);
    expect(vi.mocked(closeProject)).not.toHaveBeenCalled();

    await comprobarMinimo({
      campo,
      boton,
      minimo: MIN_NOTA_CIERRE_PROYECTO,
      servicio: vi.mocked(closeProject),
      notaPermanente: true,
    });
    expect(document.querySelector('dialog')?.open, 'tampoco tras el recorrido del mínimo').toBe(false);

    // En el mínimo exacto, sí se abre la confirmación.
    fireEvent.click(boton());
    await waitFor(() => expect(document.querySelector('dialog')?.open).toBe(true));
    expect(vi.mocked(closeProject)).not.toHaveBeenCalled();
  });

  // El mínimo ya no llega aquí (lo frena la pantalla, #280); lo que se fija es
  // que CUALQUIER rechazo del API —otro lo cerró antes, sin permiso— vuelve al
  // formulario de la nota y no se pierde con el modal.
  it('si el API rechaza, el modal se cierra y el motivo queda en el formulario con el foco en la nota', async () => {
    vi.mocked(closeProject).mockRejectedValue(
      new Error('Este proyecto ya estaba cerrado. Recarga la página para ver cómo quedó.'),
    );
    const { dialogo } = await hastaElModal();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, cerrar el proyecto' }));
    await waitFor(() => expect(dialogo.open).toBe(false));
    const form = screen.getByLabelText('Nota de cierre').closest('form')!;
    const alerta = await within(form).findByRole('alert');
    expect(alerta.textContent).toMatch(/ya estaba cerrado/);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Nota de cierre')));
  });

  it('«Cerrar proyecto» no lleva el «+» de las altas', async () => {
    await cargada();
    const boton = await screen.findByRole('button', { name: 'Cerrar proyecto' });
    expect(boton.querySelector('svg')).toBeNull();
    expect(screen.getByRole('button', { name: 'Añadir hito' }).querySelector('svg')).not.toBeNull();
  });

  it('mientras se cierra, el foco está en el título del modal, no en un botón deshabilitado', async () => {
    let terminar: (v: unknown) => void = () => {};
    vi.mocked(closeProject).mockImplementation(() => new Promise((r) => (terminar = r)) as never);
    const { dialogo } = await hastaElModal();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, cerrar el proyecto' }));
    const titulo = within(dialogo).getByRole('heading', { name: /¿Cerrar el proyecto/ });
    await waitFor(() => expect(document.activeElement).toBe(titulo));
    // Se enfoca por programa, sin entrar en el orden de tabulación.
    expect(titulo.getAttribute('tabindex')).toBe('-1');
    terminar({});
  });

  it('si el navegador cierra el <dialog> por su cuenta MIENTRAS se cierra, vuelve a ser modal', async () => {
    let terminar: (v: unknown) => void = () => {};
    vi.mocked(closeProject).mockImplementation(() => new Promise((r) => (terminar = r)) as never);
    const { dialogo } = await hastaElModal();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, cerrar el proyecto' }));
    await waitFor(() =>
      expect(within(dialogo).getByRole('button', { name: /Cerrando/ })).toBeTruthy(),
    );
    // Lo que hace Chrome a la tercera Escape: cierra y emite `close`.
    dialogo.open = false;
    fireEvent(dialogo, new Event('close'));
    expect(dialogo.open, 'la página quedaba sin inercia con la petición en vuelo').toBe(true);
    expect(document.activeElement).toBe(
      within(dialogo).getByRole('heading', { name: /¿Cerrar el proyecto/ }),
    );
    terminar({});
  });

  it('si el navegador lo cierra por su cuenta ANTES de confirmar, cuenta como «Cancelar»', async () => {
    const { continuar, dialogo } = await hastaElModal();
    dialogo.open = false;
    fireEvent(dialogo, new Event('close'));
    await waitFor(() => expect(document.activeElement).toBe(continuar));
    expect(vi.mocked(closeProject)).not.toHaveBeenCalled();
    // Y React ya no lo cree abierto: el siguiente «Continuar» lo vuelve a abrir.
    fireEvent.click(continuar);
    await waitFor(() => expect(dialogo.open).toBe(true));
  });

  it('sin violaciones de axe con el modal abierto', async () => {
    const { dialogo } = await hastaElModal();
    expect((await axe(dialogo)).violations).toEqual([]);
  });
});

describe('#310 · un fallo de carga no se pinta como «no hay nada»', () => {
  const SIN_EVENTOS = /Sin eventos registrados todavía/;

  it('si el historial FALLA no dice «sin eventos registrados»', async () => {
    vi.mocked(getAuditLog).mockRejectedValueOnce(new Error('caído'));
    render(<ProjectDetailPage />);
    await waitFor(() => expect(screen.getByText('Riego tecnificado en San Carlos')).toBeTruthy());

    expect(screen.getByText(/No se pudo leer el historial/)).toBeDefined();
    expect(screen.queryByText(SIN_EVENTOS)).toBeNull();
  });

  /*
   * #287, decisión interina del 02-10-2026: el nombre de quien actuó sólo lo
   * manda el servidor a quien administra la organización o la plataforma. Para
   * el resto el evento trae el tipo de actor y su rol, y la pantalla pinta eso:
   * ni un hueco, ni un nombre que no recibió.
   */
  it('#287 · con nombre lo pinta; sin nombre pinta el rol de quien actuó, no un hueco', async () => {
    vi.mocked(getAuditLog).mockResolvedValueOnce([
      {
        eventType: 'ProjectCreated',
        actorKind: 'persona',
        actorRole: 'gestor_institucional',
        actorDisplayName: 'Persona De Prueba',
        performedByAi: false,
        occurredAt: '2026-09-01T12:00:00.000Z',
      },
      {
        eventType: 'ProjectMilestoneMet',
        actorKind: 'persona',
        actorRole: 'representante_empresarial',
        performedByAi: false,
        occurredAt: '2026-09-02T12:00:00.000Z',
      },
      {
        eventType: 'ProjectRiskClosed',
        actorKind: 'persona',
        actorRole: null,
        performedByAi: false,
        occurredAt: '2026-09-03T12:00:00.000Z',
      },
      {
        eventType: 'ProjectClosed',
        actorKind: 'sistema',
        actorRole: null,
        performedByAi: false,
        occurredAt: '2026-09-04T12:00:00.000Z',
      },
    ] as never);
    render(<ProjectDetailPage />);
    await waitFor(() => expect(screen.getByText('Riego tecnificado en San Carlos')).toBeTruthy());

    const historial = screen.getByRole('heading', { name: 'Historial' }).parentElement!;
    const lineas = within(historial)
      .getAllByRole('listitem')
      .map((li) => li.textContent ?? '');
    expect(lineas).toHaveLength(4);
    expect(lineas[0]).toMatch(/· Persona De Prueba$/);
    expect(lineas[1]).toMatch(/· Representante empresarial$/);
    expect(lineas[2]).toMatch(/· Persona de la organización$/);
    expect(lineas[3]).toMatch(/· Sistema$/);
    // El rol no sale en crudo, con guion bajo.
    expect(historial.textContent).not.toMatch(/representante_empresarial|gestor_institucional/);
  });

  it('si el historial responde vacío sí lo dice', async () => {
    await cargada();
    expect(screen.getByText(SIN_EVENTOS)).toBeDefined();
    expect(screen.queryByText(/No se pudo leer el historial/)).toBeNull();
  });

  it('reintentar el historial lo vuelve a pedir sin releer la ficha', async () => {
    vi.mocked(getAuditLog).mockRejectedValueOnce(new Error('caído'));
    render(<ProjectDetailPage />);
    const nota = await screen.findByText(/No se pudo leer el historial/);
    const fichas = vi.mocked(getProject).mock.calls.length;

    fireEvent.click(
      nota.closest('[data-fallo-de-carga]')!.querySelector('button') as HTMLButtonElement,
    );
    expect(await screen.findByText(SIN_EVENTOS)).toBeDefined();
    expect(vi.mocked(getProject).mock.calls.length, 'releyó la ficha entera').toBe(fichas);
  });

  it('si el directorio FALLA lo dice; no lo confunde con un directorio vacío', async () => {
    vi.mocked(listOrganizationDirectory).mockRejectedValueOnce(new Error('caído'));
    await cargada();
    expect(
      await screen.findByText(/No se pudo cargar el directorio de organizaciones/),
    ).toBeDefined();
    expect(screen.queryByText(/El directorio no tiene ninguna organización/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Añadir organización' })).toBeNull();
  });

  it('un directorio que responde vacío no dice que falló', async () => {
    // Explícito: otra prueba de este archivo deja el doble con organizaciones.
    vi.mocked(listOrganizationDirectory).mockResolvedValueOnce([]);
    await cargada();
    expect(await screen.findByText(/El directorio no tiene ninguna organización/)).toBeDefined();
    expect(screen.queryByText(/No se pudo cargar el directorio/)).toBeNull();
  });

  it('la carga de la ficha es una región de estado', () => {
    vi.mocked(getProject).mockReturnValueOnce(new Promise(() => {}));
    render(<ProjectDetailPage />);
    expect(screen.getByRole('status').textContent).toBe('Cargando proyecto…');
  });
});

describe('proyecto no encontrado (#345)', () => {
  it('el 404 tiene h1 y enlace de vuelta a proyectos', async () => {
    vi.mocked(getProject).mockResolvedValueOnce(null as never);
    render(<ProjectDetailPage />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Proyecto no encontrado' }),
    ).toBeDefined();
    expect(screen.getByRole('link', { name: 'Proyectos' }).getAttribute('href')).toBe('/projects');
    expect(screen.getByRole('alert')).toBeDefined();
  });
});

