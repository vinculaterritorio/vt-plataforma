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
import {
  getProject,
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

vi.mock('@/services/audit', () => ({ getAuditLog: vi.fn(async () => []) }));
vi.mock('@/services/organizations', () => ({
  listOrganizationDirectory: vi.fn(async () => []),
}));
vi.mock('@/services/challenges', () => ({ getChallenge: vi.fn() }));

// M13 y M09 viven dentro de la ficha pero son de otros módulos: aquí sólo
// estorbarían con sus propias llamadas al API.
vi.mock('@/components/ProjectFunding', () => ({ ProjectFunding: () => null }));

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
    expect(screen.getByText(/al menos 10 caracteres/)).toBeTruthy();
    expect(leyendaEn(document.body)).not.toBeNull();
  });
});
