/**
 * #280 — cada pantalla que envía un campo con mínimo de contrato lo anuncia, no
 * habilita el envío por debajo y avisa si el envío llega igual (patrón #274).
 *
 * Lo que había el 29-09-2026, medido antes de tocar:
 *   · AgreementsList «Terminar» e InternshipsList «Descartar»: se encendían al
 *     tercer carácter; el API pedía 10. Un motivo de 3 a 9 volvía en 400.
 *   · ChallengeMatching «Proponer», ProjectMeetings «Registrar acuerdo» y
 *     «Emitir»: encendidos con el campo vacío y ninguna nota.
 *   · KnowledgeRepository publicar/retirar, TrainingOffers inscribir: botón
 *     apagado, pero sin decir por qué ni alerta.
 *   · IndicatorCatalog: `minLength={3}` suelto, sin nota y sin recortar.
 *   · FundingPrescreenForm: la nota existía pero no estaba atada a nada.
 *
 * Cada número se lee de `@vt/contracts`: si la pantalla vuelve a escribir uno a
 * mano, la nota o el umbral dejan de casar y esto se pone rojo.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import {
  MIN_ACTA,
  MIN_ACUERDO,
  MIN_FUENTE_MEDICION,
  MIN_FUNDAMENTO_CANDIDATO,
  MIN_FUNDAMENTO_PREEVALUACION,
  MIN_MOTIVO_DESCARTE_CANDIDATO,
  MIN_MOTIVO_DESCARTE_POSTULACION,
  MIN_MOTIVO_TERMINO_CONVENIO,
  MIN_NOMBRE_INSCRIPCION,
  MIN_RAZON_ACTIVO,
} from '@vt/contracts';
import { comprobarMinimo } from './minimo';

expect.extend(toHaveNoViolations);

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const agreements = vi.hoisted(() => ({
  listAgreements: vi.fn(),
  listExpiring: vi.fn(),
  terminateAgreement: vi.fn(),
  listParties: vi.fn(),
  listProjects: vi.fn(),
  listDocuments: vi.fn(),
}));
vi.mock('@/services/agreements', async (o) => ({ ...((await o()) as object), ...agreements }));
vi.mock('@/services/organizations', async (o) => ({
  ...((await o()) as object),
  listOrganizationDirectory: vi.fn(async () => []),
}));
vi.mock('@/services/projects', async (o) => ({
  ...((await o()) as object),
  listProjects: vi.fn(async () => ({ proyectos: [], total: 0 })),
}));

const internships = vi.hoisted(() => ({
  listOpportunities: vi.fn(),
  listApplications: vi.fn(),
  listAssignments: vi.fn(async () => []),
  discardApplication: vi.fn(),
  listAssignments: vi.fn(async () => []),
  listPrograms: vi.fn(async () => []),
  listSupply: vi.fn(async () => []),
  listCheckpoints: vi.fn(async () => []),
}));
vi.mock('@/services/internships', async (o) => ({ ...((await o()) as object), ...internships }));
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
vi.mock('@/services/challenges', async (o) => ({
  ...((await o()) as object),
  listChallenges: vi.fn(async () => []),
}));
vi.mock('@/services/memberships', async (o) => ({
  ...((await o()) as object),
  listMemberships: vi.fn(async () => []),
}));

const matching = vi.hoisted(() => ({
  listCandidates: vi.fn(),
  listCompatibleCapabilities: vi.fn(),
  proposeCandidate: vi.fn(),
  discardCandidate: vi.fn(),
  expireOverdueInvitations: vi.fn(),
}));
vi.mock('@/services/matching', async (o) => ({ ...((await o()) as object), ...matching }));

const meetings = vi.hoisted(() => ({
  listMeetings: vi.fn(),
  listParticipants: vi.fn(),
  listAgreements: vi.fn(),
  listMinutes: vi.fn(),
  createAgreement: vi.fn(),
  issueMinutes: vi.fn(),
}));
vi.mock('@/services/meetings', async (o) => ({ ...((await o()) as object), ...meetings }));

const indicators = vi.hoisted(() => ({
  listDefinitions: vi.fn(),
  getAggregate: vi.fn(),
  registrarMedicion: vi.fn(),
}));
vi.mock('@/services/indicator-catalog', async (o) => ({ ...((await o()) as object), ...indicators }));

const training = vi.hoisted(() => ({
  listOffers: vi.fn(),
  listEnrollments: vi.fn(),
  listGaps: vi.fn(),
  enroll: vi.fn(),
}));
vi.mock('@/services/training', async (o) => ({ ...((await o()) as object), ...training }));

const knowledge = vi.hoisted(() => ({
  listAssets: vi.fn(),
  publishAsset: vi.fn(),
  retireAsset: vi.fn(),
}));
vi.mock('@/services/knowledge', async (o) => ({ ...((await o()) as object), ...knowledge }));

const funding = vi.hoisted(() => ({ createPrescreen: vi.fn() }));
vi.mock('@/services/funding', async (o) => ({ ...((await o()) as object), ...funding }));

import { AgreementsList } from '@/components/AgreementsList';
import { InternshipsList } from '@/components/InternshipsList';
import { ChallengeMatching } from '@/components/ChallengeMatching';
import { ProjectMeetings } from '@/components/ProjectMeetings';
import { IndicatorCatalog } from '@/components/IndicatorCatalog';
import { TrainingOffers } from '@/components/TrainingOffers';
import { KnowledgeRepository } from '@/components/KnowledgeRepository';
import { FundingPrescreenForm } from '@/components/FundingPrescreenForm';

const ORG = 'org-A';

beforeEach(() => {
  for (const grupo of [agreements, internships, matching, meetings, indicators, training, knowledge, funding]) {
    for (const f of Object.values(grupo)) f.mockReset();
  }
  agreements.listExpiring.mockResolvedValue([]);
  agreements.listParties.mockResolvedValue([]);
  agreements.listProjects.mockResolvedValue([]);
  agreements.listDocuments.mockResolvedValue([]);
  internships.listApplications.mockResolvedValue([]);
  matching.listCandidates.mockResolvedValue([]);
  matching.listCompatibleCapabilities.mockResolvedValue([]);
  matching.expireOverdueInvitations.mockResolvedValue({ expired: 0 });
  meetings.listParticipants.mockResolvedValue([]);
  meetings.listAgreements.mockResolvedValue([]);
  meetings.listMinutes.mockResolvedValue([]);
  indicators.getAggregate.mockResolvedValue({ ok: true, value: 1, parts: 1, unit: 'conteo' });
  training.listEnrollments.mockResolvedValue([]);
  training.listGaps.mockResolvedValue({ brechas: [], total: 0 });
});

describe('#280 · AgreementsList — terminar pide el mínimo del API', () => {
  it('MIN_MOTIVO_TERMINO_CONVENIO: nota, botón, alerta y axe', async () => {
    agreements.listAgreements.mockResolvedValue({
      convenios: [
        {
          id: 'ag-1',
          title: 'Convenio marco',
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
        },
      ],
      total: 1,
    });
    const { container } = render(<AgreementsList />);
    fireEvent.click(await screen.findByRole('button', { name: 'Terminar' }));
    await comprobarMinimo({
      campo: () => screen.getByLabelText(/Por qué se termina/),
      boton: () => screen.getByRole('button', { name: /Terminar este convenio/ }),
      minimo: MIN_MOTIVO_TERMINO_CONVENIO,
      servicio: agreements.terminateAgreement,
    });
    fireEvent.change(screen.getByLabelText(/Por qué se termina/), { target: { value: 'x' } });
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('#280 · InternshipsList — descartar pide el mínimo del API', () => {
  it('MIN_MOTIVO_DESCARTE_POSTULACION', async () => {
    internships.listOpportunities.mockResolvedValue({
      oportunidades: [
        {
          id: 'op-1',
          organizationId: ORG,
          organizationName: 'UnACh',
          kind: 'practica',
          title: 'Práctica en packing',
          description: null,
          vacancies: 1,
          startsOn: null,
          endsOn: null,
          applicationsCloseOn: '2099-12-31',
          subjectType: null,
          subjectId: null,
          status: 'publicada',
        },
      ],
      total: 1,
    });
    internships.listApplications.mockResolvedValue([
      {
        id: 'ap-1',
        opportunityId: 'op-1',
        applicantName: 'Ana Soto',
        applicantOrganizationName: 'UBB',
        motivation: 'Frío.',
        status: 'postulada',
        selectedAt: null,
        rejectedReason: null,
        createdAt: '2026-09-01T00:00:00.000Z',
      },
    ]);
    const { container } = render(<InternshipsList organizationId={ORG} />);
    fireEvent.click(await screen.findByRole('button', { name: /ver postulaciones/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Descartar' }));
    await comprobarMinimo({
      campo: () => screen.getByLabelText(/Por qué se descarta/),
      boton: () => screen.getByRole('button', { name: /Descartar esta postulación/ }),
      minimo: MIN_MOTIVO_DESCARTE_POSTULACION,
      servicio: internships.discardApplication,
    });
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('#280 · ChallengeMatching — proponer y descartar', () => {
  const candidato = {
    id: 'cand-1',
    challengeId: 'ch-1',
    capabilityId: 'cap-1',
    capabilityTitle: 'Packing con frío',
    subjectType: 'organizacion',
    organizationName: 'Agrícola Las Vegas',
    origin: 'manual',
    rationale: 'Tiene planta de frío cerca.',
    score: null,
    status: 'propuesto',
    shortlistedAt: null,
    discardedReason: null,
    invitationId: null,
    invitationStatus: null,
    invitationExpiresAt: null,
    createdAt: '2026-09-05T00:00:00.000Z',
  };

  it('MIN_MOTIVO_DESCARTE_CANDIDATO', async () => {
    matching.listCandidates.mockResolvedValue([candidato]);
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    fireEvent.click(await screen.findByRole('button', { name: /^Descartar$/ }));
    await comprobarMinimo({
      campo: () => screen.getByLabelText(/Por qué se descarta/),
      boton: () => screen.getByRole('button', { name: /Descartar este candidato/ }),
      minimo: MIN_MOTIVO_DESCARTE_CANDIDATO,
      servicio: matching.discardCandidate,
    });
  });

  it('MIN_FUNDAMENTO_CANDIDATO, con axe', async () => {
    matching.listCompatibleCapabilities.mockResolvedValue([
      {
        capabilityId: 'cap-9',
        title: 'Capacidad 9',
        organizationName: 'Agrícola',
        description: null,
        validationStatus: 'validada',
      },
    ]);
    const { container } = render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    fireEvent.click(await screen.findByRole('button', { name: /^buscar$/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Proponer como candidata/ }));
    await comprobarMinimo({
      campo: () => screen.getByLabelText(/Por qué esta capacidad sirve/),
      boton: () => screen.getByRole('button', { name: /^Proponer$/ }),
      minimo: MIN_FUNDAMENTO_CANDIDATO,
      servicio: matching.proposeCandidate,
    });
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('#280 · ProjectMeetings — acuerdo y acta', () => {
  beforeEach(() => {
    meetings.listMeetings.mockResolvedValue({
      reuniones: [
        {
          id: 'mt-1',
          title: 'Kickoff',
          heldAt: '2026-09-01T15:00:00.000Z',
          modality: 'presencial',
          place: null,
          subjectType: 'project',
          subjectId: 'proj-1',
          visibility: 'institucional',
          createdAt: '2026-09-02T10:00:00.000Z',
        },
      ],
      total: 1,
    });
  });

  it('MIN_ACUERDO', async () => {
    const { container } = render(<ProjectMeetings projectId="proj-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Añadir acuerdo' }));
    await comprobarMinimo({
      campo: () => screen.getByLabelText(/A qué se comprometió alguien/),
      boton: () => screen.getByRole('button', { name: /Registrar acuerdo/ }),
      minimo: MIN_ACUERDO,
      servicio: meetings.createAgreement,
    });
    expect(await axe(container)).toHaveNoViolations();
  });

  it('MIN_ACTA', async () => {
    render(<ProjectMeetings projectId="proj-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Redactar acta' }));
    await comprobarMinimo({
      campo: () => screen.getByLabelText(/Acta de la reunión/),
      boton: () => screen.getByRole('button', { name: /^Emitir/ }),
      minimo: MIN_ACTA,
      servicio: meetings.issueMinutes,
    });
  });
});

describe('#280 · IndicatorCatalog — la fuente de una medición', () => {
  it('MIN_FUENTE_MEDICION, con axe', async () => {
    indicators.listDefinitions.mockResolvedValue([
      {
        code: 'M-03',
        name: 'Necesidades registradas',
        description: 'x',
        formulaNumerator: 'n',
        formulaDenominator: null,
        exclusions: null,
        windowLabel: 'Mes',
        freshnessHours: 24,
        unit: 'conteo',
        scopeLevel: 'organizacion',
        sourceRef: null,
        status: 'propuesta',
        signedAt: null,
      },
    ]);
    const { container } = render(<IndicatorCatalog />);
    const fuente = await screen.findByLabelText('De dónde sale');
    await comprobarMinimo({
      campo: () => screen.getByLabelText('De dónde sale'),
      boton: () => screen.getByRole('button', { name: /Registrar medición/ }),
      minimo: MIN_FUENTE_MEDICION,
      servicio: indicators.registrarMedicion,
    });
    fireEvent.change(fuente, { target: { value: 'x' } });
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('#280 · TrainingOffers — inscribir', () => {
  it('MIN_NOMBRE_INSCRIPCION: ya estaba apagado; ahora dice por qué y avisa', async () => {
    training.listOffers.mockResolvedValue({
      ofertas: [
        {
          id: 'o-1',
          organizationId: ORG,
          organizationName: 'UnACh',
          title: 'Diplomado en frío',
          description: null,
          modality: 'mixta',
          hours: 120,
          level: null,
          startsOn: null,
          endsOn: null,
          visibility: 'ecosistema',
          status: 'vigente',
        },
      ],
      total: 1,
    });
    const { container } = render(<TrainingOffers organizationId={ORG} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Inscribir$/ }));
    await comprobarMinimo({
      campo: () => screen.getByLabelText(/A nombre de quién/),
      boton: () => screen.getByRole('button', { name: /Inscribir en esta oferta/ }),
      minimo: MIN_NOMBRE_INSCRIPCION,
      servicio: training.enroll,
    });
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('#280 · KnowledgeRepository — publicar y retirar', () => {
  const activo = (over: Record<string, unknown>) => ({
    id: 'k-1',
    organizationId: ORG,
    organizationName: 'UnACh',
    kind: 'informe',
    title: 'Cadena de frío',
    summary: null,
    visibility: 'institucional',
    status: 'borrador',
    topics: [],
    sourceType: null,
    sourceId: null,
    sourceNote: null,
    publishedAt: null,
    publishedBy: null,
    publicationRationale: null,
    retiredAt: null,
    retiredReason: null,
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-01T00:00:00.000Z',
    ...over,
  });

  it('MIN_RAZON_ACTIVO al publicar', async () => {
    knowledge.listAssets.mockResolvedValue({ activos: [activo({})], total: 1 });
    const { container } = render(<KnowledgeRepository organizationId={ORG} />);
    const fila = await screen.findByTestId('k-k-1');
    fireEvent.click(within(fila).getByRole('button', { name: /^Publicar$/ }));
    await comprobarMinimo({
      campo: () => screen.getByLabelText(/Por qué se publica/),
      boton: () => screen.getByRole('button', { name: /Publicar este activo/ }),
      minimo: MIN_RAZON_ACTIVO,
      servicio: knowledge.publishAsset,
    });
    expect(await axe(container)).toHaveNoViolations();
  });

  it('MIN_RAZON_ACTIVO al retirar', async () => {
    knowledge.listAssets.mockResolvedValue({
      activos: [activo({ status: 'publicado', publishedAt: '2026-09-02T00:00:00.000Z' })],
      total: 1,
    });
    render(<KnowledgeRepository organizationId={ORG} />);
    const fila = await screen.findByTestId('k-k-1');
    fireEvent.click(within(fila).getByRole('button', { name: /^Retirar$/ }));
    await comprobarMinimo({
      campo: () => screen.getByLabelText(/Por qué se retira/),
      boton: () => screen.getByRole('button', { name: /Retirar este activo/ }),
      minimo: MIN_RAZON_ACTIVO,
      servicio: knowledge.retireAsset,
    });
  });
});

describe('#280 · FundingPrescreenForm — el fundamento', () => {
  it('MIN_FUNDAMENTO_PREEVALUACION: la nota se queda (explica el porqué) y se ata al campo', async () => {
    const { container } = render(
      <FundingPrescreenForm
        subjectType="project"
        subjectId="proj-1"
        calls={[{ id: 'call-1', name: 'Voucher 2026', sourceName: 'CORFO' }] as never}
        onRegistered={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /registrar pre-evaluación/i }));
    const formulario = await screen.findByTestId('preevaluacion-formulario');
    fireEvent.change(within(formulario).getByLabelText(/convocatoria/i), {
      target: { value: 'call-1' },
    });
    await comprobarMinimo({
      campo: () => within(formulario).getByLabelText(/por qué se estima eso/i),
      boton: () =>
        within(formulario).getByRole('button', { name: /Registrar pre-evaluación \(no vinculante\)/ }),
      minimo: MIN_FUNDAMENTO_PREEVALUACION,
      servicio: funding.createPrescreen,
      notaPermanente: true,
    });
    expect(await axe(container)).toHaveNoViolations();
  });
});
