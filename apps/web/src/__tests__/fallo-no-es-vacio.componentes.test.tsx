/**
 * «Todavía no sé» y «falló» no son «no hay» — los COMPONENTES (#310).
 *
 * El defecto: un `catch` que devolvía `[]` (o que guardaba el error y dejaba la
 * lista vacía) hacía que la pantalla afirmara «todavía no hay reuniones», «no
 * hay convenios registrados», «sin otras partes»… sobre datos que no se habían
 * podido leer. No es un detalle de redacción: con esa frase delante alguien
 * vuelve a dar de alta lo que ya existía.
 *
 * Es una TABLA a propósito, con el universo a la vista. Cada fila mide las dos
 * caras, porque arreglar una rompiendo la otra sería el mismo defecto al revés:
 *
 *   · con la consulta FALLANDO → no aparece el texto de vacío y sí «no se pudo»;
 *   · con respuesta VACÍA      → sí aparece el vacío y no «no se pudo».
 *
 * La primera tabla es la carga PRINCIPAL de cada componente; la segunda, los
 * datos de APOYO (el detalle de una fila, el catálogo de un selector), que eran
 * los `.catch(() => [])` propiamente dichos.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import type { ReactElement } from 'react';

import * as meetings from '@/services/meetings';
import * as training from '@/services/training';
import * as funding from '@/services/funding';
import * as agreements from '@/services/agreements';
import * as capabilities from '@/services/capabilities';
import * as challenges from '@/services/challenges';
import * as matching from '@/services/matching';
import * as internships from '@/services/internships';
import * as knowledge from '@/services/knowledge';
import * as audit from '@/services/audit';
import * as organizations from '@/services/organizations';
import * as projects from '@/services/projects';
import * as bandeja from '@/services/bandeja';

import { ProjectMeetings } from '@/components/ProjectMeetings';
import { TrainingOffers } from '@/components/TrainingOffers';
import { TrainingGaps } from '@/components/TrainingGaps';
import { ProjectFunding } from '@/components/ProjectFunding';
import { SubjectFundingPrescreens } from '@/components/SubjectFundingPrescreens';
import { FundingParties } from '@/components/FundingParties';
import { FundingChecklist } from '@/components/FundingChecklist';
import { AgreementsList } from '@/components/AgreementsList';
import { CapabilitiesSearch } from '@/components/CapabilitiesSearch';
import { ChallengeLifecycle } from '@/components/ChallengeLifecycle';
import { ChallengeMatching } from '@/components/ChallengeMatching';
import { InternshipsList } from '@/components/InternshipsList';
import { KnowledgeRepository } from '@/components/KnowledgeRepository';
import { WorkQueue } from '@/components/WorkQueue';
import { NeedForm } from '@/components/NeedForm';

/*
 * Sólo se doblan las LECTURAS. Las etiquetas, las constantes y `formatDay` son
 * las de verdad: doblarlas haría que la prueba midiera el doble y no el texto.
 */
vi.mock('@/services/meetings', async (o) => ({
  ...((await o()) as object),
  listMeetings: vi.fn(),
  listParticipants: vi.fn(),
  listAgreements: vi.fn(),
  listMinutes: vi.fn(),
}));
vi.mock('@/services/training', async (o) => ({
  ...((await o()) as object),
  listOffers: vi.fn(),
  listEnrollments: vi.fn(),
  listGaps: vi.fn(),
  listClusters: vi.fn(),
  listClusterMembers: vi.fn(),
}));
vi.mock('@/services/funding', async (o) => ({
  ...((await o()) as object),
  listCalls: vi.fn(),
  listPrescreens: vi.fn(),
  listCriteria: vi.fn(),
  listApplications: vi.fn(),
  listApplicationItems: vi.fn(),
  listParties: vi.fn(),
}));
vi.mock('@/services/agreements', async (o) => ({
  ...((await o()) as object),
  listAgreements: vi.fn(),
  listExpiring: vi.fn(),
  listParties: vi.fn(),
  listProjects: vi.fn(),
  listDocuments: vi.fn(),
}));
vi.mock('@/services/capabilities', async (o) => ({
  ...((await o()) as object),
  searchCapabilities: vi.fn(),
  listTaxonomy: vi.fn(),
}));
vi.mock('@/services/challenges', async (o) => ({
  ...((await o()) as object),
  listChallengeTaxonomies: vi.fn(),
}));
vi.mock('@/services/matching', async (o) => ({
  ...((await o()) as object),
  listCandidates: vi.fn(),
  listCompatibleCapabilities: vi.fn(),
  expireOverdueInvitations: vi.fn(),
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: {
      identityId: 'id-1',
      displayName: 'Prueba',
      activeContext: {
        membershipId: 'm-1',
        organizationId: 'org-A',
        organizationName: 'Empresa de prueba',
        organizationKind: 'empresa',
        role: 'representante_empresarial',
      },
    },
    loading: false,
  }),
}));
vi.mock('@/services/internships', async (o) => ({
  ...((await o()) as object),
  listOpportunities: vi.fn(),
  listApplications: vi.fn(),
  listAssignments: vi.fn(async () => []),
  listPrograms: vi.fn(async () => []),
  listSupply: vi.fn(async () => []),
  listCheckpoints: vi.fn(async () => []),
}));
vi.mock('@/services/memberships', () => ({
  listMemberships: vi.fn().mockResolvedValue([]),
}));
vi.mock('@/services/knowledge', async (o) => ({
  ...((await o()) as object),
  listAssets: vi.fn(),
}));
vi.mock('@/services/audit', async (o) => ({
  ...((await o()) as object),
  getAuditLog: vi.fn(),
  getTiempos: vi.fn(),
}));
vi.mock('@/services/organizations', async (o) => ({
  ...((await o()) as object),
  listOrganizationDirectory: vi.fn(),
}));
vi.mock('@/services/projects', async (o) => ({
  ...((await o()) as object),
  listProjects: vi.fn(),
}));
vi.mock('@/services/bandeja', async (o) => ({
  ...((await o()) as object),
  getWorkQueue: vi.fn(),
}));
vi.mock('@/services/territorio', () => ({
  getRegiones: vi.fn(async () => [{ codigo: '16', nombre: 'Ñuble', nombreCorto: 'Ñuble' }]),
  getComunas: vi.fn(async () => []),
  getComunasParaCombobox: vi.fn(async () => {
    throw new Error('El servidor no pudo atender la solicitud en este momento.');
  }),
  getSectoresDelCanal: vi.fn(async () => [{ code: 'agro', name: 'Agroindustria' }]),
}));

/** El error tal como lo entrega el cliente HTTP: ya redactado para la persona. */
const CAIDO = new Error(
  'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo; lo que no se guardó sigue en pantalla.',
);

const MI_ORG = 'org-A';

const reunion = {
  id: 'mt-1',
  title: 'Kickoff con la cooperativa',
  heldAt: '2026-09-01T15:00:00.000Z',
  modality: 'presencial',
  place: null,
  subjectType: 'project',
  subjectId: 'proj-1',
  visibility: 'institucional',
  createdAt: '2026-09-02T10:00:00.000Z',
};
const oferta = {
  id: 'o-1',
  organizationId: MI_ORG,
  organizationName: 'Universidad Adventista de Chile',
  title: 'Diplomado en cadena de frío',
  description: null,
  modality: 'mixta',
  hours: 120,
  level: null,
  startsOn: null,
  endsOn: null,
  visibility: 'ecosistema',
  status: 'borrador',
};
const brecha = {
  id: 'g-1',
  organizationId: MI_ORG,
  organizationName: 'Universidad Adventista de Chile',
  title: 'Manejo de cadena de frío',
  description: null,
  scopeType: 'sector',
  scopeOrganizationId: null,
  scopeLabel: 'Agroindustria',
  headcount: 12,
  priority: 'media',
  visibility: 'ecosistema',
  status: 'abierta',
  clusterable: true,
  createdAt: '2026-09-01T00:00:00.000Z',
};
const grupo = {
  id: 'c-1',
  organizationId: MI_ORG,
  title: 'Cadena de frío en Ñuble',
  rationale: null,
  members: 1,
  createdAt: '2026-09-01T00:00:00.000Z',
};
const preevaluacion = {
  id: 'pre-1',
  callId: 'call-1',
  callName: 'Voucher 2026 segunda apertura',
  subjectType: 'project',
  subjectId: 'proj-1',
  origin: 'ia',
  outcome: 'probable',
  rationale: 'Tiene inicio de actividades y experiencia previa.',
  createdAt: '2026-09-01T00:00:00.000Z',
  callCloseOn: '2026-12-15',
  binding: false,
};
const convenio = {
  id: 'ag-1',
  title: 'Convenio marco con la cooperativa',
  kind: 'marco',
  summary: null,
  signedOn: '2026-01-10',
  validFrom: '2026-02-01',
  validUntil: '2026-12-31',
  status: 'vigente',
  effectiveStatus: 'vigente',
  terminatedOn: null,
  terminationNote: null,
  createdAt: '2026-01-10T00:00:00.000Z',
};
const desafio = {
  id: 'ch-77',
  needId: null,
  title: 'Pérdidas de agua en canales de riego',
  objective: 'Reducir la pérdida en un 30%',
  scope: 'Comuna de San Carlos',
  status: 'draft',
  visibility: 'private',
  priority: null,
  infoRequest: null,
  infoRequestedAt: null,
  reviewedAt: null,
  sentToMatchingAt: null,
  closedAt: null,
  closureReason: null,
  createdAt: '2026-09-01T10:00:00.000Z',
} as challenges.Challenge;

/** Todo responde bien y VACÍO. Cada caso rompe sólo lo que mide. */
beforeEach(() => {
  vi.mocked(meetings.listMeetings).mockReset().mockResolvedValue({ reuniones: [], total: 0 });
  vi.mocked(meetings.listParticipants).mockReset().mockResolvedValue([]);
  vi.mocked(meetings.listAgreements).mockReset().mockResolvedValue([]);
  vi.mocked(meetings.listMinutes).mockReset().mockResolvedValue([]);

  vi.mocked(training.listOffers).mockReset().mockResolvedValue({ ofertas: [], total: 0 });
  vi.mocked(training.listEnrollments).mockReset().mockResolvedValue([]);
  vi.mocked(training.listGaps).mockReset().mockResolvedValue({ brechas: [], total: 0 });
  vi.mocked(training.listClusters).mockReset().mockResolvedValue([]);
  vi.mocked(training.listClusterMembers).mockReset().mockResolvedValue([]);

  vi.mocked(funding.listCalls).mockReset().mockResolvedValue({ convocatorias: [], total: 0 });
  vi.mocked(funding.listPrescreens).mockReset().mockResolvedValue([]);
  vi.mocked(funding.listCriteria).mockReset().mockResolvedValue([]);
  vi.mocked(funding.listApplications).mockReset().mockResolvedValue([]);
  vi.mocked(funding.listApplicationItems).mockReset().mockResolvedValue([]);
  vi.mocked(funding.listParties).mockReset().mockResolvedValue([]);

  vi.mocked(agreements.listAgreements).mockReset().mockResolvedValue({ convenios: [], total: 0 });
  vi.mocked(agreements.listExpiring).mockReset().mockResolvedValue([]);
  vi.mocked(agreements.listParties).mockReset().mockResolvedValue([]);
  vi.mocked(agreements.listProjects).mockReset().mockResolvedValue([]);
  vi.mocked(agreements.listDocuments).mockReset().mockResolvedValue([]);

  vi.mocked(capabilities.searchCapabilities)
    .mockReset()
    .mockResolvedValue({ capacidades: [], total: 0 });
  vi.mocked(capabilities.listTaxonomy).mockReset().mockResolvedValue([]);
  vi.mocked(challenges.listChallengeTaxonomies).mockReset().mockResolvedValue([]);

  vi.mocked(matching.listCandidates).mockReset().mockResolvedValue([]);
  vi.mocked(matching.listCompatibleCapabilities).mockReset().mockResolvedValue([] as never);
  vi.mocked(matching.expireOverdueInvitations).mockReset().mockResolvedValue(undefined as never);

  vi.mocked(internships.listOpportunities)
    .mockReset()
    .mockResolvedValue({ oportunidades: [], total: 0 });
  vi.mocked(internships.listApplications).mockReset().mockResolvedValue([]);
  vi.mocked(internships.listAssignments).mockReset().mockResolvedValue([]);
  vi.mocked(internships.listCheckpoints).mockReset().mockResolvedValue([]);
  vi.mocked(knowledge.listAssets).mockReset().mockResolvedValue({ activos: [], total: 0 });
  vi.mocked(audit.getAuditLog).mockReset().mockResolvedValue([]);
  vi.mocked(audit.getTiempos).mockReset().mockResolvedValue({ cicloHoras: null, tramos: [] });
  vi.mocked(organizations.listOrganizationDirectory).mockReset().mockResolvedValue([]);
  vi.mocked(projects.listProjects).mockReset().mockResolvedValue({ proyectos: [], total: 0 });
  vi.mocked(bandeja.getWorkQueue).mockReset();
});

/* ─────────────────────────────────────────────── 1. LA CARGA PRINCIPAL ── */

interface CasoPrincipal {
  nombre: string;
  monta: () => ReactElement;
  /** Hace fallar la consulta que alimenta la lista. */
  romper: () => void;
  /** El texto que sólo es cierto cuando la consulta respondió y vino vacía. */
  vacio: RegExp;
  /** Lo que se lee cuando no se pudo preguntar. */
  fallo: RegExp;
}

const PRINCIPALES: CasoPrincipal[] = [
  {
    nombre: 'ProjectMeetings',
    monta: () => <ProjectMeetings projectId="proj-1" />,
    romper: () => vi.mocked(meetings.listMeetings).mockRejectedValue(CAIDO),
    vacio: /Todavía no hay reuniones registradas/,
    fallo: /No se pudieron cargar las reuniones/,
  },
  {
    nombre: 'TrainingOffers',
    monta: () => <TrainingOffers organizationId={MI_ORG} />,
    romper: () => vi.mocked(training.listOffers).mockRejectedValue(CAIDO),
    vacio: /No hay oferta formativa/,
    fallo: /No se pudo cargar la oferta formativa/,
  },
  {
    nombre: 'TrainingGaps',
    monta: () => <TrainingGaps organizationId={MI_ORG} />,
    romper: () => vi.mocked(training.listGaps).mockRejectedValue(CAIDO),
    vacio: /No hay brechas formativas/,
    fallo: /No se pudieron cargar las brechas formativas/,
  },
  {
    nombre: 'ProjectFunding',
    monta: () => <ProjectFunding projectId="proj-1" />,
    romper: () => vi.mocked(funding.listPrescreens).mockRejectedValue(CAIDO),
    vacio: /Todavía no hay financiamiento asociado/,
    fallo: /No se pudo cargar el financiamiento de este proyecto/,
  },
  {
    nombre: 'SubjectFundingPrescreens',
    monta: () => <SubjectFundingPrescreens subjectType="challenge" subjectId="ch-1" />,
    romper: () => vi.mocked(funding.listPrescreens).mockRejectedValue(CAIDO),
    vacio: /Todavía no hay ninguna estimación registrada/,
    fallo: /No se pudieron cargar las estimaciones/,
  },
  {
    nombre: 'FundingParties',
    monta: () => <FundingParties applicationId="app-1" />,
    romper: () => vi.mocked(funding.listParties).mockRejectedValue(CAIDO),
    vacio: /Todavía no se ha declarado con quién se postula/,
    fallo: /No se pudo cargar con quién se postula/,
  },
  {
    nombre: 'FundingChecklist',
    monta: () => <FundingChecklist applicationId="app-1" />,
    romper: () => vi.mocked(funding.listApplicationItems).mockRejectedValue(CAIDO),
    vacio: /todavía no tiene checklist/,
    fallo: /No se pudo cargar la checklist de esta postulación/,
  },
  {
    nombre: 'AgreementsList',
    monta: () => <AgreementsList />,
    romper: () => vi.mocked(agreements.listAgreements).mockRejectedValue(CAIDO),
    vacio: /No hay convenios registrados/,
    fallo: /No se pudieron cargar los convenios/,
  },
  {
    nombre: 'CapabilitiesSearch',
    monta: () => <CapabilitiesSearch />,
    romper: () => vi.mocked(capabilities.searchCapabilities).mockRejectedValue(CAIDO),
    vacio: /Todavía no hay capacidades registradas/,
    fallo: /No se pudieron buscar las capacidades/,
  },
  {
    nombre: 'ChallengeMatching',
    monta: () => <ChallengeMatching challengeId="ch-1" modo="gestion" />,
    romper: () => vi.mocked(matching.listCandidates).mockRejectedValue(CAIDO),
    vacio: /Todavía no hay candidatos para este desafío/,
    fallo: /No se pudieron cargar los candidatos de este desafío/,
  },
  {
    nombre: 'InternshipsList',
    monta: () => <InternshipsList organizationId={MI_ORG} />,
    romper: () => vi.mocked(internships.listOpportunities).mockRejectedValue(CAIDO),
    vacio: /No hay oportunidades de práctica ni tesis/,
    fallo: /No se pudieron cargar las oportunidades de práctica y tesis/,
  },
  {
    nombre: 'KnowledgeRepository',
    monta: () => <KnowledgeRepository organizationId={MI_ORG} />,
    romper: () => vi.mocked(knowledge.listAssets).mockRejectedValue(CAIDO),
    vacio: /No hay activos de conocimiento/,
    fallo: /No se pudieron cargar los activos de conocimiento/,
  },
];

/** Espera a que desaparezca el estado de carga propio del componente. */
const cargado = () =>
  waitFor(() => {
    const enCarga = screen
      .queryAllByRole('status')
      .some((n) => /^(Cargando|Buscando)/.test(n.textContent ?? ''));
    expect(enCarga, 'sigue cargando').toBe(false);
  });

describe.each(PRINCIPALES)('$nombre — la carga principal', (caso) => {
  it('mientras carga lo dice en una región de estado, con texto', async () => {
    // Se mide el PRIMER pintado, antes de que responda nada.
    render(caso.monta());
    const estados = screen.getAllByRole('status');
    expect(estados.some((n) => /^(Cargando|Buscando)/.test(n.textContent ?? ''))).toBe(true);
    // Y se deja terminar la carga para no dejar actualizaciones colgando.
    await cargado();
  });

  it('con la consulta FALLANDO no afirma un vacío: dice que no se pudo cargar', async () => {
    caso.romper();
    const { container } = render(caso.monta());
    await cargado();

    expect(await screen.findByText(caso.fallo)).toBeDefined();
    expect(
      container.textContent ?? '',
      'afirma «no hay» sobre algo que no se pudo leer',
    ).not.toMatch(caso.vacio);
    // Y se puede reintentar sin recargar la página.
    expect(screen.getAllByRole('button', { name: 'Reintentar' }).length).toBeGreaterThan(0);
    // Qué pasó, en claro: lo que redactó el cliente HTTP, nunca un código.
    expect(container.textContent ?? '').toContain('Revisa tu conexión');
    expect(container.textContent ?? '').not.toMatch(/VT_[A-Z_]+|Failed to fetch|\bundefined\b/);
  });

  it('con respuesta VACÍA sí dice que no hay, y no habla de fallo', async () => {
    const { container } = render(caso.monta());
    await cargado();

    expect(await screen.findByText(caso.vacio)).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(caso.fallo);
  });

  it('«Reintentar» vuelve a preguntar, y si ahora responde, pinta lo que hay', async () => {
    caso.romper();
    render(caso.monta());
    await screen.findByText(caso.fallo);

    // El servidor vuelve: la misma consulta responde vacía.
    vi.mocked(meetings.listMeetings).mockResolvedValue({ reuniones: [], total: 0 });
    vi.mocked(training.listOffers).mockResolvedValue({ ofertas: [], total: 0 });
    vi.mocked(training.listGaps).mockResolvedValue({ brechas: [], total: 0 });
    vi.mocked(funding.listPrescreens).mockResolvedValue([]);
    vi.mocked(funding.listParties).mockResolvedValue([]);
    vi.mocked(funding.listApplicationItems).mockResolvedValue([]);
    vi.mocked(agreements.listAgreements).mockResolvedValue({ convenios: [], total: 0 });
    vi.mocked(capabilities.searchCapabilities).mockResolvedValue({ capacidades: [], total: 0 });
    vi.mocked(matching.listCandidates).mockResolvedValue([]);
    vi.mocked(internships.listOpportunities).mockResolvedValue({ oportunidades: [], total: 0 });
    vi.mocked(knowledge.listAssets).mockResolvedValue({ activos: [], total: 0 });

    fireEvent.click(screen.getAllByRole('button', { name: 'Reintentar' })[0]!);
    expect(await screen.findByText(caso.vacio)).toBeDefined();
    expect(screen.queryByText(caso.fallo)).toBeNull();
  });
});

/* ─────────────────────────────────────────────── 2. LOS DATOS DE APOYO ── */

interface CasoDeApoyo {
  nombre: string;
  monta: () => ReactElement;
  /** Lo que sí responde (la lista principal) y lo que falla (el apoyo). */
  preparar: () => void;
  /** Pasos previos a la medición: abrir un detalle, por ejemplo. */
  antes?: () => Promise<void>;
  /** Textos que afirmaban un vacío y ya no pueden salir. */
  noDice: RegExp[];
  /** Lo que se lee en su lugar. */
  dice: RegExp;
}

const APOYO: CasoDeApoyo[] = [
  {
    nombre: 'ProjectMeetings — acuerdos y actas de una reunión',
    monta: () => <ProjectMeetings projectId="proj-1" />,
    preparar: () => {
      vi.mocked(meetings.listMeetings).mockResolvedValue({
        reuniones: [reunion as never],
        total: 1,
      });
      vi.mocked(meetings.listAgreements).mockRejectedValue(CAIDO);
      vi.mocked(meetings.listMinutes).mockRejectedValue(CAIDO);
    },
    // «Redactar acta» afirma que no hay ninguna: no se sabe.
    noDice: [/Redactar acta/],
    dice: /No se pudo leer los acuerdos ni las actas de esta reunión/,
  },
  {
    // La tercera lectura del detalle, que la fila de arriba no rompía: sin
    // participantes la reunión no pinta ningún nombre, y eso —una reunión a la
    // que no fue nadie— es el vacío que no se puede afirmar sin haber leído.
    nombre: 'ProjectMeetings — quién participó en una reunión',
    monta: () => <ProjectMeetings projectId="proj-1" />,
    preparar: () => {
      vi.mocked(meetings.listMeetings).mockResolvedValue({
        reuniones: [reunion as never],
        total: 1,
      });
      vi.mocked(meetings.listParticipants).mockRejectedValue(CAIDO);
    },
    // Acuerdos y actas sí se leyeron: no se culpan.
    noDice: [/Todavía no hay reuniones registradas/, /los acuerdos/, /las actas/],
    dice: /No se pudo leer quién participó de esta reunión/,
  },
  {
    nombre: 'TrainingOffers — inscripciones de una oferta',
    monta: () => <TrainingOffers organizationId={MI_ORG} />,
    preparar: () => {
      vi.mocked(training.listOffers).mockResolvedValue({ ofertas: [oferta as never], total: 1 });
      vi.mocked(training.listEnrollments).mockRejectedValue(CAIDO);
    },
    noDice: [],
    dice: /No se pudieron leer las inscripciones de esta oferta/,
  },
  {
    nombre: 'TrainingOffers — brechas para relacionar',
    monta: () => <TrainingOffers organizationId={MI_ORG} />,
    preparar: () => {
      vi.mocked(training.listOffers).mockResolvedValue({ ofertas: [oferta as never], total: 1 });
      vi.mocked(training.listGaps).mockRejectedValue(CAIDO);
    },
    noDice: [],
    dice: /No se pudieron cargar las brechas formativas, así que ahora no se puede relacionar/,
  },
  {
    nombre: 'TrainingGaps — grupos',
    monta: () => <TrainingGaps organizationId={MI_ORG} />,
    preparar: () => {
      vi.mocked(training.listGaps).mockResolvedValue({ brechas: [brecha as never], total: 1 });
      vi.mocked(training.listClusters).mockRejectedValue(CAIDO);
    },
    noDice: [],
    dice: /No se pudieron cargar los grupos de brechas/,
  },
  {
    nombre: 'TrainingGaps — brechas dentro de un grupo',
    monta: () => <TrainingGaps organizationId={MI_ORG} />,
    preparar: () => {
      vi.mocked(training.listGaps).mockResolvedValue({ brechas: [brecha as never], total: 1 });
      vi.mocked(training.listClusters).mockResolvedValue([grupo as never]);
      vi.mocked(training.listClusterMembers).mockRejectedValue(CAIDO);
    },
    noDice: [/Este grupo todavía no tiene brechas dentro/],
    dice: /No se pudo leer qué brechas tiene este grupo/,
  },
  {
    nombre: 'ProjectFunding — catálogo de convocatorias',
    monta: () => <ProjectFunding projectId="proj-1" />,
    preparar: () => vi.mocked(funding.listCalls).mockRejectedValue(CAIDO),
    noDice: [
      /No hay convocatorias abiertas en el catálogo/,
      /No hay convocatorias en el catálogo contra las que estimar/,
    ],
    dice: /No se pudo cargar el catálogo de convocatorias/,
  },
  {
    nombre: 'ProjectFunding — criterios de una estimación',
    monta: () => <ProjectFunding projectId="proj-1" />,
    preparar: () => {
      vi.mocked(funding.listPrescreens).mockResolvedValue([preevaluacion as never]);
      vi.mocked(funding.listCriteria).mockRejectedValue(CAIDO);
    },
    noDice: [],
    dice: /No se pudieron leer sus criterios/,
  },
  {
    nombre: 'SubjectFundingPrescreens — catálogo de convocatorias',
    monta: () => <SubjectFundingPrescreens subjectType="challenge" subjectId="ch-1" />,
    preparar: () => vi.mocked(funding.listCalls).mockRejectedValue(CAIDO),
    noDice: [/No hay convocatorias en el catálogo contra las que estimar/],
    dice: /No se pudo cargar el catálogo de convocatorias/,
  },
  {
    nombre: 'SubjectFundingPrescreens — criterios de una estimación',
    monta: () => <SubjectFundingPrescreens subjectType="challenge" subjectId="ch-1" />,
    preparar: () => {
      vi.mocked(funding.listPrescreens).mockResolvedValue([preevaluacion as never]);
      vi.mocked(funding.listCriteria).mockRejectedValue(CAIDO);
    },
    noDice: [],
    dice: /No se pudieron leer sus criterios/,
  },
  {
    nombre: 'FundingParties — directorio de organizaciones',
    monta: () => <FundingParties applicationId="app-1" />,
    preparar: () =>
      vi.mocked(organizations.listOrganizationDirectory).mockRejectedValue(CAIDO),
    noDice: [],
    dice: /No se pudo cargar el directorio de organizaciones, así que ahora no se puede sumar una parte/,
  },
  {
    nombre: 'AgreementsList — detalle de un convenio',
    monta: () => <AgreementsList />,
    preparar: () => {
      vi.mocked(agreements.listAgreements).mockResolvedValue({
        convenios: [convenio as never],
        total: 1,
      });
      vi.mocked(agreements.listParties).mockRejectedValue(CAIDO);
    },
    antes: async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Ver detalle' }));
    },
    noDice: [/Sin otras partes/, /Ningún proyecto se ampara todavía/, /Sin documentos adjuntos/],
    dice: /No se pudo cargar el detalle de este convenio/,
  },
  {
    nombre: 'AgreementsList — directorio de organizaciones',
    monta: () => <AgreementsList />,
    preparar: () => {
      vi.mocked(agreements.listAgreements).mockResolvedValue({
        convenios: [convenio as never],
        total: 1,
      });
      vi.mocked(organizations.listOrganizationDirectory).mockRejectedValue(CAIDO);
    },
    antes: async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Ver detalle' }));
    },
    noDice: [],
    dice: /No se pudo cargar el directorio de organizaciones, así que ahora no se puede sumar una parte/,
  },
  {
    nombre: 'AgreementsList — proyectos que se pueden relacionar',
    monta: () => <AgreementsList />,
    preparar: () => {
      vi.mocked(agreements.listAgreements).mockResolvedValue({
        convenios: [convenio as never],
        total: 1,
      });
      vi.mocked(projects.listProjects).mockRejectedValue(CAIDO);
    },
    antes: async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Ver detalle' }));
    },
    noDice: [],
    dice: /No se pudieron cargar los proyectos, así que ahora no se puede relacionar ninguno/,
  },
  {
    nombre: 'CapabilitiesSearch — categorías del filtro',
    monta: () => <CapabilitiesSearch />,
    preparar: () => vi.mocked(capabilities.listTaxonomy).mockRejectedValue(CAIDO),
    noDice: [],
    dice: /el filtro por categoría no está disponible ahora/,
  },
  {
    nombre: 'ChallengeLifecycle — clasificación del desafío',
    monta: () => (
      <ChallengeLifecycle challenge={desafio} canAct canReview onChanged={() => {}} />
    ),
    preparar: () => vi.mocked(challenges.listChallengeTaxonomies).mockRejectedValue(CAIDO),
    noDice: [/Todavía sin clasificar/],
    dice: /No se pudo leer la clasificación de este desafío/,
  },
  {
    nombre: 'ChallengeLifecycle — catálogo de categorías',
    monta: () => (
      <ChallengeLifecycle challenge={desafio} canAct canReview onChanged={() => {}} />
    ),
    preparar: () => vi.mocked(capabilities.listTaxonomy).mockRejectedValue(CAIDO),
    noDice: [/No queda ninguna por añadir/],
    dice: /No se pudo cargar el catálogo de categorías/,
  },
  {
    nombre: 'ChallengeLifecycle — historial',
    monta: () => (
      <ChallengeLifecycle challenge={desafio} canAct canReview onChanged={() => {}} />
    ),
    preparar: () => vi.mocked(audit.getAuditLog).mockRejectedValue(CAIDO),
    noDice: [/Aún no hay eventos de negocio/],
    dice: /No se pudo leer el historial/,
  },
];

describe.each(APOYO)('$nombre — dato de apoyo', (caso) => {
  it('si falla lo dice, y no afirma un vacío', async () => {
    caso.preparar();
    const { container } = render(caso.monta());
    await cargado();
    await caso.antes?.();

    expect(await screen.findByText(caso.dice)).toBeDefined();
    for (const frase of caso.noDice) {
      expect(container.textContent ?? '', `sigue afirmando ${frase}`).not.toMatch(frase);
    }
  });

  it('si responde, no habla de fallo', async () => {
    // Sólo la mitad «lo que sí responde» de la preparación: el apoyo, vacío.
    const { container } = render(caso.monta());
    await cargado();
    expect(container.textContent ?? '').not.toMatch(caso.dice);
  });
});

/* ───────────────────────────────────── 3. LO QUE NO CABE EN UNA TABLA ── */

describe('WorkQueue (la bandeja de «Mi trabajo»)', () => {
  it('mientras llega la bandeja lo dice, con el título de la sección ya puesto', () => {
    vi.mocked(bandeja.getWorkQueue).mockReturnValue(new Promise(() => {}));
    render(<WorkQueue />);
    expect(screen.getByRole('heading', { name: 'Pendientes' })).toBeDefined();
    expect(screen.getByRole('status').textContent).toMatch(/Cargando tus pendientes/);
  });

  it('si falla no inventa una bandeja vacía', async () => {
    vi.mocked(bandeja.getWorkQueue).mockRejectedValue(CAIDO);
    const { container } = render(<WorkQueue />);
    expect(await screen.findByRole('alert')).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(/No hay nada pendiente/);
  });
});

describe('NeedForm — documentos y comunas', () => {
  const base = {
    valores: { title: 'Riego', description: 'Se pierde agua', territory: null },
    onCambio: () => {},
    onGuardar: () => {},
    orgName: 'Agrícola Las Vegas',
  };

  /** El formulario pide las regiones al montarse: se espera a que lleguen. */
  const conRegiones = async () => {
    const region = await screen.findByRole('combobox', { name: /Región/ });
    await waitFor(() => expect((region as HTMLInputElement).disabled).toBe(false));
    return region;
  };

  it('documentos sin leer (`null`): no dice «no hay», dice que no se pudieron cargar', async () => {
    const reintentar = vi.fn();
    const { container } = render(
      <NeedForm {...base} documentos={null} onReintentarDocumentos={reintentar} />,
    );
    await conRegiones();
    expect(container.textContent ?? '').not.toMatch(/No hay documentos adjuntos todavía/);
    expect(screen.getByText(/No se pudieron cargar los documentos adjuntos/)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(reintentar).toHaveBeenCalledTimes(1);
  });

  it('documentos leídos y vacíos: sí dice que no hay', async () => {
    const { container } = render(<NeedForm {...base} documentos={[]} />);
    await conRegiones();
    expect(screen.getByText(/No hay documentos adjuntos todavía/)).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(/No se pudieron cargar los documentos/);
  });

  it('si las comunas de la región no cargan, el campo dice por qué está apagado', async () => {
    render(<NeedForm {...base} documentos={[]} />);
    // Se elige la región: el doble de `getComunasParaCombobox` falla siempre.
    const region = await conRegiones();
    fireEvent.focus(region);
    fireEvent.change(region, { target: { value: 'Ñuble' } });
    const opcion = await screen.findByRole('option', { name: 'Ñuble' });
    fireEvent.click(opcion);
    expect(
      await screen.findByText(/No se pudo cargar el listado de comunas de esa región/),
    ).toBeDefined();
  });
});
