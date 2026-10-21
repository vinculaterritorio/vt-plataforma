/**
 * La ficha del desafío y QUIÉN GESTIONA SU MATCHING — #352 (decisión del dueño
 * del 13-10-2026, L-214; segunda de tres piezas: #351 → ésta → #353).
 *
 * Lo que se mide aquí es la decisión de la PÁGINA: a quién le monta la
 * herramienta de matching, en qué modo, y qué le dice antes. La decide con lo
 * que manda el servidor (`Challenge.matchingAccess`), no con el tipo de
 * organización ni con el rol (L-205). Lo que la herramienta pinta en cada modo
 * se mide en `components/ChallengeMatching.test.tsx`.
 *
 * <ChallengeMatching> se sustituye por un testigo que deja ver el modo. El
 * ciclo del desafío es el de verdad; sólo se simula la red.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import ChallengeDetailPage from './page';
import { getChallenge, listChallengeTaxonomies } from '@/services/challenges';
import { listTaxonomy } from '@/services/capabilities';
import { getAuditLog } from '@/services/audit';
import { getNeed } from '@/services/needs';
import { listNeedDocuments } from '@/services/documents';
import { obtenerOrganizacion } from '@/services/organizations';
import userEvent from '@testing-library/user-event';

expect.extend(toHaveNoViolations);

/** El contexto activo; cada prueba pone el que mide. */
const sesion = vi.hoisted(() => ({
  organizationId: 'org-st',
  organizationName: 'Secretaría Técnica Ñuble',
  role: 'gestor_regional',
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'ch-352' }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: { activeContext: { ...sesion }, platformAdmin: false },
  }),
}));

vi.mock('@/services/challenges', async () => {
  const real = await vi.importActual<typeof import('@/services/challenges')>(
    '@/services/challenges',
  );
  return {
    ...real,
    getChallenge: vi.fn(),
    updateChallenge: vi.fn(),
    listChallengeTaxonomies: vi.fn(),
    addChallengeTaxonomy: vi.fn(),
    removeChallengeTaxonomy: vi.fn(),
    submitChallenge: vi.fn(),
    reviewChallenge: vi.fn(),
    sendChallengeToMatching: vi.fn(),
    closeChallenge: vi.fn(),
    setChallengePriority: vi.fn(),
  };
});
vi.mock('@/services/capabilities', () => ({ listTaxonomy: vi.fn() }));
vi.mock('@/services/audit', () => ({
  getAuditLog: vi.fn(),
  getTiempos: vi.fn(async () => ({ cicloHoras: null, tramos: [] })),
}));
vi.mock('@/services/matching', () => ({ respondInvitation: vi.fn() }));
vi.mock('@/services/projects', () => ({
  listProjects: vi.fn(async () => ({ proyectos: [], total: 0 })),
  createProject: vi.fn(),
}));
vi.mock('@/services/needs', () => ({ getNeed: vi.fn() }));
vi.mock('@/services/organizations', () => ({ obtenerOrganizacion: vi.fn() }));
vi.mock('@/services/documents', () => ({
  listNeedDocuments: vi.fn(),
  downloadNeedDocument: vi.fn(),
}));
// El testigo: deja ver si se montó y en qué modo.
vi.mock('@/components/ChallengeMatching', () => ({
  ChallengeMatching: ({ modo }: { modo: string }) => (
    <p data-testid="herramienta-de-matching" data-modo={modo}>
      herramienta de matching
    </p>
  ),
}));
vi.mock('@/components/SubjectFundingPrescreens', () => ({
  SubjectFundingPrescreens: () => null,
}));
vi.mock('@/components/NecesidadEnLectura', () => ({ NecesidadEnLectura: () => null }));

const EMPRESA = 'Agrícola Las Vegas Ltda.';

const desafio = (over: Record<string, unknown> = {}) => ({
  id: 'ch-352',
  version: 4,
  needId: null,
  title: 'Frío en poscosecha',
  objective: 'Reducir la pérdida de fruta',
  scope: 'Packing de Chillán',
  status: 'published',
  visibility: 'ecosystem',
  priority: null,
  infoRequest: null,
  infoRequestedAt: null,
  reviewedAt: '2026-10-10T10:00:00.000Z',
  sentToMatchingAt: '2026-10-11T10:00:00.000Z',
  closedAt: null,
  closureReason: null,
  createdAt: '2026-10-01T10:00:00.000Z',
  organizationName: EMPRESA,
  ownedByActiveOrganization: true,
  access: 'owner',
  visibleTo: { owner: true, admissibilityReviewer: true, invitedOrganizations: 0 },
  ...over,
});

/** Lo lee la Secretaría Técnica por el alcance de revisión: es de la empresa. */
const ajeno = (over: Record<string, unknown> = {}) =>
  desafio({
    ownedByActiveOrganization: false,
    access: 'admissibility_review',
    visibleTo: { owner: true, admissibilityReviewer: true, invitedOrganizations: null },
    ...over,
  });

const texto = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
const seccion = () => screen.queryByRole('region', { name: 'Quién puede ayudar' });
const herramienta = () => screen.queryByTestId('herramienta-de-matching');

const abrir = async (fila: Record<string, unknown>) => {
  vi.mocked(getChallenge).mockResolvedValue(fila as never);
  const vista = render(<ChallengeDetailPage />);
  await screen.findByRole('heading', { level: 1, name: 'Frío en poscosecha' });
  return vista;
};

const comoSecretariaTecnica = () => {
  sesion.organizationId = 'org-st';
  sesion.organizationName = 'Secretaría Técnica Ñuble';
  sesion.role = 'gestor_regional';
};
const comoEmpresa = () => {
  sesion.organizationId = 'org-agricola';
  sesion.organizationName = EMPRESA;
  sesion.role = 'representante_empresarial';
};

beforeEach(() => {
  comoSecretariaTecnica();
  vi.mocked(getChallenge).mockReset();
  vi.mocked(listChallengeTaxonomies).mockReset().mockResolvedValue([]);
  vi.mocked(listTaxonomy).mockReset().mockResolvedValue([]);
  vi.mocked(getAuditLog).mockReset().mockResolvedValue([]);
  vi.mocked(getNeed).mockReset().mockResolvedValue(null as never);
  vi.mocked(listNeedDocuments).mockReset().mockResolvedValue([]);
  vi.mocked(obtenerOrganizacion).mockReset().mockResolvedValue({ region: 'Ñuble' } as never);
});

describe('#352 · la Secretaría Técnica gestiona el matching de un desafío ajeno', () => {
  it('con `matchingAccess: "manage"` → la herramienta COMPLETA, y antes, a nombre de quién queda lo que haga', async () => {
    await abrir(ajeno({ matchingAccess: 'manage' }));
    const region = seccion();
    expect(region, 'falta la sección de matching').not.toBeNull();
    expect(herramienta()?.getAttribute('data-modo')).toBe('gestion');
    // Guardar ≠ publicar: quién ve lo que hace, dicho antes de actuar.
    const dicho = texto(region!);
    expect(dicho).toContain('Tu organización gestiona el matching de este desafío.');
    expect(dicho).toContain(`queda a nombre de ${EMPRESA}, que ve la lista corta y el estado de cada invitación`);
    // H2 de #351: lo que la empresa no ve, la base no deja proponerlo. Se avisa.
    expect(dicho).toContain(`sólo se pueden proponer las que ${EMPRESA} también puede ver`);
  });

  it('el aviso de arriba lo dice y lleva a la herramienta con un enlace real', async () => {
    await abrir(ajeno({ matchingAccess: 'manage' }));
    const enlace = screen.getByRole('link', { name: 'Quién puede ayudar' });
    expect(enlace.getAttribute('href')).toBe('#matching-titulo');
    expect(document.getElementById('matching-titulo')?.textContent).toBe('Quién puede ayudar');
    expect(texto(enlace.closest('p')!)).toMatch(/^Contenido de sólo lectura\. Lo ves porque/);
    expect(texto(enlace.closest('p')!)).toContain('Secretaría Técnica Ñuble gestiona su matching');
  });

  it('el enlace lleva el FOCO al título de la herramienta, no lo deja en <body> (H3)', async () => {
    await abrir(ajeno({ matchingAccess: 'manage' }));
    const user = userEvent.setup();
    const enlace = screen.getByRole('link', { name: 'Quién puede ayudar' });
    enlace.focus();
    await user.keyboard('{Enter}');
    const titulo = screen.getByRole('heading', { level: 2, name: 'Quién puede ayudar' });
    expect(document.activeElement).toBe(titulo);
    expect(titulo.getAttribute('tabindex')).toBe('-1');
  });

  it('el ciclo ya no dice «lo que sigue es de la empresa»: el matching es de la ST (H3)', async () => {
    await abrir(ajeno({ matchingAccess: 'manage' }));
    expect(
      screen.getByText(/Su matching lo gestiona tu organización, en «Quién puede ayudar»; el resto de su recorrido es de Agrícola Las Vegas Ltda\./),
    ).toBeDefined();
    expect(screen.queryByText(/Lo que sigue es de/)).toBeNull();
  });

  it('quien sólo revisa (sin `manage`) sigue leyendo «Lo que sigue es de» la empresa', async () => {
    await abrir(ajeno({ matchingAccess: null }));
    expect(screen.getByText(/Lo que sigue es de Agrícola Las Vegas Ltda\./)).toBeDefined();
  });

  it('financiamiento y proyectos siguen siendo de la dueña: no se le muestran', async () => {
    await abrir(ajeno({ matchingAccess: 'manage' }));
    expect(screen.queryByRole('heading', { name: 'Con qué se podría financiar' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Proyectos' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Formular proyecto/ })).toBeNull();
  });

  it('sin `manage` (lo lee para revisar y no lo gestiona: p. ej. una empresa sin región) → nada de matching', async () => {
    await abrir(ajeno({ matchingAccess: null }));
    expect(seccion()).toBeNull();
    expect(herramienta()).toBeNull();
    expect(screen.queryByRole('link', { name: 'Quién puede ayudar' })).toBeNull();
    expect(screen.getByText('Sólo lectura.')).toBeDefined();
  });

  it('sin el campo (un API anterior a #352) → tampoco: falla cerrado', async () => {
    await abrir(ajeno());
    expect(seccion()).toBeNull();
    expect(herramienta()).toBeNull();
  });

  it('a la invitada no se le ofrece nunca, aunque el campo viniera mal', async () => {
    await abrir(
      ajeno({ access: 'invitation', matchingAccess: 'manage', receivedInvitations: [], priority: null }),
    );
    expect(seccion()).toBeNull();
    expect(herramienta()).toBeNull();
  });

  it('axe sin violaciones', async () => {
    const { container } = await abrir(ajeno({ matchingAccess: 'manage' }));
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('#352 · la empresa dueña sigue el matching en lectura', () => {
  beforeEach(comoEmpresa);

  it('con `matchingAccess: "shortlist"` → la lista corta en LECTURA, con quién gestiona y qué ve', async () => {
    await abrir(desafio({ matchingAccess: 'shortlist' }));
    const region = seccion();
    expect(region).not.toBeNull();
    expect(herramienta()?.getAttribute('data-modo')).toBe('lectura');
    const dicho = texto(region!);
    expect(dicho).toContain(
      'Quién gestiona: la Secretaría Técnica de la región busca capacidades para este desafío, decide la lista corta e invita.',
    );
    expect(dicho).toContain('Qué ves: la lista corta y el estado de cada invitación.');
    // No se le promete lo que ya no hace.
    expect(dicho).not.toMatch(/Proponer no invita/);
  });

  it('sin el campo (API anterior) → también en lectura: a menos, no a más', async () => {
    await abrir(desafio());
    expect(herramienta()?.getAttribute('data-modo')).toBe('lectura');
  });

  it('antes de publicarse, con región registrada → dice qué pasará, sin herramienta', async () => {
    await abrir(desafio({ status: 'admissible', matchingAccess: 'shortlist', sentToMatchingAt: null }));
    const region = seccion()!;
    expect(herramienta()).toBeNull();
    await screen.findByText(
      'Cuando envíes el desafío a matching desde su ciclo de revisión, la Secretaría Técnica podrá buscar capacidades para él.',
    );
    expect(obtenerOrganizacion).toHaveBeenCalledWith('org-agricola');
    expect(texto(region)).not.toMatch(/no tiene su región registrada/);
  });

  it('antes de publicarse, SIN región (D-13.4) → dice que nadie lo gestionará y a quién pedir la región (H3)', async () => {
    vi.mocked(obtenerOrganizacion).mockResolvedValue({ region: '  ' } as never);
    await abrir(desafio({ status: 'draft', matchingAccess: 'shortlist', sentToMatchingAt: null, reviewedAt: null }));
    expect(
      await screen.findByText(/Tu organización no tiene su región registrada/),
    ).toBeDefined();
    expect(texto(seccion()!)).toContain('Pide a la administración de la plataforma que registre la región de tu organización.');
    expect(texto(seccion()!)).not.toContain('la Secretaría Técnica podrá buscar capacidades para él.');
  });

  it('antes de publicarse, sin poder leer la región → no promete: dice la condición', async () => {
    vi.mocked(obtenerOrganizacion).mockRejectedValue(new Error('sin red'));
    await abrir(desafio({ status: 'admissible', matchingAccess: 'shortlist', sentToMatchingAt: null }));
    expect(await screen.findByText(/Sólo gestiona el matching de organizaciones con su región registrada/)).toBeDefined();
  });

  it('publicado no pregunta la región: no hace falta', async () => {
    await abrir(desafio({ matchingAccess: 'shortlist' }));
    expect(obtenerOrganizacion).not.toHaveBeenCalled();
  });

  it('conserva financiamiento y proyectos, que son suyos', async () => {
    await abrir(desafio({ matchingAccess: 'shortlist' }));
    expect(screen.getByRole('heading', { name: 'Con qué se podría financiar' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Proyectos' })).toBeDefined();
  });

  it('un operador sobre su propio desafío lo gestiona (lo dice el servidor con `manage`)', async () => {
    await abrir(desafio({ matchingAccess: 'manage' }));
    expect(herramienta()?.getAttribute('data-modo')).toBe('gestion');
    expect(within(seccion()!).getByText(/Proponer no invita a nadie/)).toBeDefined();
  });

  it('axe sin violaciones', async () => {
    const { container } = await abrir(desafio({ matchingAccess: 'shortlist' }));
    expect(await axe(container)).toHaveNoViolations();
  });
});
