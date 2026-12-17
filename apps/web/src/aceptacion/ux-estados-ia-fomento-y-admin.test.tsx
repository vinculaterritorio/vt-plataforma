/**
 * Aceptación 1:1 — Ola 6 · requisitos UX P0 de estados (IA, guardar/publicar,
 * fomento) y administración global.
 *
 * Las aserciones se escriben contra la obligación y el criterio de
 * `tests/aceptacion/requisitos.json` (de `definicion/`), no contra la
 * implementación. Cada test monta el componente concreto que ejerce la
 * obligación —el asistente de IA, el alta de oferta formativa, el catálogo de
 * financiamiento y las pre-evaluaciones, la pantalla de administración— con
 * los servicios doblados en el límite del API.
 *
 * Cubre: VT-UX-AI-001, VT-UX-VIS-001, VT-UX-FUND-001, VT-UX-ADM-001.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import { NeedAssistant } from '@/components/NeedAssistant';
import { TrainingOffers } from '@/components/TrainingOffers';
import { SubjectFundingPrescreens } from '@/components/SubjectFundingPrescreens';
import FundingPage from '@/app/(protected)/funding/page';
import PlatformAdminPage from '@/app/(protected)/admin/page';

/* ── Sesión mutable (FundingPage y /admin la leen) ─────────────────────── */

interface SesionDePrueba {
  displayName: string;
  platformAdmin: boolean;
  activeContext: {
    organizationId: string;
    organizationName: string;
    organizationKind?: string;
    role: string;
  } | null;
}

let sesion: SesionDePrueba = {
  displayName: 'Carla Soto',
  platformAdmin: false,
  activeContext: {
    organizationId: 'org-st',
    organizationName: 'Secretaría Técnica de Ñuble',
    organizationKind: 'operador',
    role: 'gestor_regional',
  },
};

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({ session: sesion, loading: false }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/funding',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

/* ── Servicios doblados en la frontera del API ─────────────────────────── */

const asistente = vi.hoisted(() => ({
  getNeedSuggestions: vi.fn(),
  requestAiSuggestions: vi.fn(),
  applySuggestion: vi.fn(),
}));
vi.mock('@/services/needs', () => ({
  getNeedSuggestions: asistente.getNeedSuggestions,
  requestAiSuggestions: asistente.requestAiSuggestions,
  applySuggestion: asistente.applySuggestion,
}));

const formacion = vi.hoisted(() => ({
  listOffers: vi.fn(),
  createOffer: vi.fn(),
  publishOffer: vi.fn(),
  listEnrollments: vi.fn(),
  enroll: vi.fn(),
  completeEnrollment: vi.fn(),
  listGaps: vi.fn(),
  linkOfferToGap: vi.fn(),
}));
vi.mock('@/services/training', () => formacion);

const fomento = vi.hoisted(() => ({
  listCalls: vi.fn(),
  listSources: vi.fn(),
  listInstruments: vi.fn(),
  listPrescreens: vi.fn(),
  listCriteria: vi.fn(),
  createPrescreen: vi.fn(),
  updateCall: vi.fn(),
  updateInstrument: vi.fn(),
}));
vi.mock('@/services/funding', async (original) => ({
  ...((await original()) as Record<string, unknown>),
  ...fomento,
}));

vi.mock('@/components/AiUsagePanel', () => ({
  AiUsagePanel: () => <p>Panel de consumo</p>,
}));

beforeEach(() => {
  sesion = {
    displayName: 'Carla Soto',
    platformAdmin: false,
    activeContext: {
      organizationId: 'org-st',
      organizationName: 'Secretaría Técnica de Ñuble',
      organizationKind: 'operador',
      role: 'gestor_regional',
    },
  };
  for (const f of Object.values(asistente)) f.mockReset();
  for (const f of Object.values(formacion)) f.mockReset();
  for (const f of Object.values(fomento)) f.mockReset();

  formacion.listEnrollments.mockResolvedValue([]);
  formacion.listGaps.mockResolvedValue({ brechas: [], total: 0 });
  fomento.listSources.mockResolvedValue([]);
  fomento.listInstruments.mockResolvedValue([]);
  fomento.listCriteria.mockResolvedValue([]);
  fomento.listCalls.mockResolvedValue({ convocatorias: [], total: 0 });
  fomento.listPrescreens.mockResolvedValue([]);
});

/**
 * VT-UX-AI-001 (P0) · «Diferenciar visualmente sugerencia IA de decisión
 * validada».
 */
describe('VT-UX-AI-001 · sugerencia IA claramente distinta de la decisión validada', () => {
  const SUGERENCIA = {
    suggestionId: 'sug-1',
    kind: 'Síntesis del problema',
    text: 'Los productores de San Carlos pierden agua por riego tendido.',
    field: 'description',
    destino: { entidad: 'need', campo: 'description' },
    disposition: null,
  };

  const valoresActuales = {
    title: 'Riego tecnificado',
    description: 'Necesitamos mejorar el riego de los arándanos.',
    territory: 'San Carlos',
  };

  const montar = () =>
    render(
      <NeedAssistant
        needId="need-1"
        claveDeContexto="clave-1"
        valoresActuales={valoresActuales}
        antesDePedir={async () => true}
        onAplicada={vi.fn()}
        onObjetivo={vi.fn()}
      />,
    );

  it('VT-UX-AI-001 · la propuesta del asistente vive en una superficie distinta del texto validado y no lo sobrescribe', async () => {
    asistente.getNeedSuggestions.mockResolvedValue({ suggestions: [SUGERENCIA] });
    montar();

    const rotuloActual = await screen.findByText('Tu descripción actual');
    const rotuloIa = await screen.findByText('Propuesta del asistente');
    const bloqueActual = rotuloActual.closest('div') as HTMLElement;
    const bloqueIa = rotuloIa.closest('div') as HTMLElement;

    expect(bloqueIa.className, 'la propuesta comparte superficie con el texto validado').not.toBe(
      bloqueActual.className,
    );
    // El texto de la persona —la decisión validada hasta que ella decida— sigue
    // intacto junto a la propuesta: la IA no escribe por nadie.
    expect(within(bloqueActual).getByText(valoresActuales.description)).toBeDefined();
    expect(bloqueActual.textContent).not.toContain(SUGERENCIA.text);
    expect(within(bloqueIa).getByText(SUGERENCIA.text)).toBeDefined();
  });

  it('VT-UX-AI-001 · nada cambia sin acción explícita: la propuesta no se aplica sola', async () => {
    const onAplicada = vi.fn();
    asistente.getNeedSuggestions.mockResolvedValue({ suggestions: [SUGERENCIA] });
    render(
      <NeedAssistant
        needId="need-1"
        claveDeContexto="clave-1"
        valoresActuales={valoresActuales}
        antesDePedir={async () => true}
        onAplicada={onAplicada}
        onObjetivo={vi.fn()}
      />,
    );

    await screen.findByText('Propuesta del asistente');
    expect(asistente.applySuggestion, 'se aplicó algo sin que nadie lo pidiera').not.toHaveBeenCalled();
    expect(onAplicada).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    await waitFor(() =>
      expect(asistente.applySuggestion).toHaveBeenCalledWith(
        'need-1',
        'sug-1',
        SUGERENCIA.text,
        'applied',
      ),
    );
    await waitFor(() => expect(onAplicada).toHaveBeenCalled());
    expect(
      await screen.findByText(/Sugerencia aplicada: cambió la descripción del paso 1/),
    ).toBeDefined();
  });
});

/**
 * VT-UX-VIS-001 (P0) · «Diferenciar guardar de publicar».
 */
describe('VT-UX-VIS-001 · guardar y publicar son actos distintos y se ven distintos', () => {
  const oferta = (over: Record<string, unknown> = {}) => ({
    id: 'o-1',
    organizationId: 'org-A',
    organizationName: 'Universidad Adventista de Chile',
    title: 'Diplomado en cadena de frío',
    description: null,
    modality: 'mixta',
    hours: 120,
    level: null,
    startsOn: null,
    endsOn: null,
    visibility: 'privada',
    status: 'borrador',
    ...over,
  });

  it('VT-UX-VIS-001 · el alta dice la diferencia: guardar crea un borrador que sólo ve la propia institución', async () => {
    formacion.listOffers.mockResolvedValue({ ofertas: [], total: 0 });
    render(<TrainingOffers organizationId="org-A" />);

    fireEvent.click(await screen.findByRole('button', { name: /\+ Nueva oferta/i }));
    expect(
      await screen.findByText(/Nace en borrador: sólo la ve tu institución/),
      'el alta no explica que guardar no publica',
    ).toBeDefined();
    expect(screen.getByText(/Publicarla es el paso que la pone a la vista/)).toBeDefined();

    fireEvent.change(screen.getByLabelText(/^Nombre de la oferta/), {
      target: { value: 'Curso de riego por goteo' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar oferta' }));

    await waitFor(() =>
      expect(formacion.createOffer).toHaveBeenCalledWith({
        title: 'Curso de riego por goteo',
        modality: 'presencial',
      }),
    );
    // Guardar no publica: la oferta nueva nace como borrador.
    expect(formacion.publishOffer).not.toHaveBeenCalled();
  });

  it('VT-UX-VIS-001 · la oferta en borrador se anuncia como tal y su publicación es una acción aparte', async () => {
    formacion.listOffers.mockResolvedValue({ ofertas: [oferta()], total: 1 });
    render(<TrainingOffers organizationId="org-A" />);

    const fila = within(await screen.findByTestId('offer-o-1'));
    expect(fila.getByText('Borrador'), 'el borrador no se distingue de lo publicado').toBeDefined();
    expect(fila.queryByText('Vigente')).toBeNull();

    fireEvent.click(fila.getByRole('button', { name: 'Publicar' }));
    await waitFor(() => expect(formacion.publishOffer).toHaveBeenCalledWith('o-1'));
  });

  it('VT-UX-VIS-001 · publicada, la oferta deja de ofrecer «Publicar» y se anuncia vigente', async () => {
    formacion.listOffers.mockResolvedValue({ ofertas: [oferta({ status: 'vigente' })], total: 1 });
    render(<TrainingOffers organizationId="org-A" />);

    const fila = within(await screen.findByTestId('offer-o-1'));
    expect(fila.getByText('Vigente')).toBeDefined();
    expect(
      fila.queryByRole('button', { name: 'Publicar' }),
      'lo ya publicado sigue ofreciendo publicarse',
    ).toBeNull();
  });
});

/**
 * VT-UX-FUND-001 (P0) · «Mostrar fuente, vigencia y carácter no vinculante en
 * recomendaciones de fomento».
 */
describe('VT-UX-FUND-001 · fuente, vigencia y carácter no vinculante visibles', () => {
  const CONVOCATORIA = {
    id: 'call-1',
    instrumentId: 'instr-1',
    name: 'Capital Semilla 2026, segunda apertura',
    instrumentName: 'Capital Semilla',
    sourceName: 'CORFO',
    sourceKind: 'estado',
    opensOn: '2026-09-01',
    closesOn: '2026-12-15',
    amountMax: null,
    currency: 'CLP',
    officialUrl: 'https://www.corfo.cl/capital-semilla/2026-2',
    verifiedOn: '2026-09-04',
  };

  it('VT-UX-FUND-001 · cada convocatoria muestra su fuente, su vigencia y la fecha en que se comprobó', async () => {
    fomento.listCalls.mockResolvedValue({ convocatorias: [CONVOCATORIA], total: 1 });
    render(<FundingPage />);

    const fila = within(await screen.findByTestId('call-call-1'));
    // Fuente: instrumento Y quién pone el dinero; «Capital Semilla» a secas no
    // sirve para decidir.
    expect(fila.getByText(/Capital Semilla · CORFO \(estado\)/)).toBeDefined();
    // Vigencia: cuándo abre y cuándo cierra.
    expect(fila.getByText(/Abre .+cierra /)).toBeDefined();
    // Fuente comprobable: la página oficial y cuándo se miró.
    expect(fila.getByRole('link', { name: 'Bases oficiales' })).toBeDefined();
    expect(fila.getByText(/04-09-2026/)).toBeDefined();
  });

  it('VT-UX-FUND-001 · las pre-evaluaciones declaran su carácter no vinculante en la cabecera y en cada fila', async () => {
    fomento.listPrescreens.mockResolvedValue([
      {
        id: 'pre-1',
        callId: 'call-1',
        callName: 'Capital Semilla 2026, segunda apertura',
        subjectType: 'challenge',
        subjectId: 'ch-1',
        origin: 'ia',
        outcome: 'requiere_revision',
        rationale: 'Falta comprobar el tamaño de la empresa que ejecutaría.',
        createdAt: '2026-09-05T12:00:00.000Z',
        callCloseOn: '2026-12-15',
        binding: false,
      },
    ]);
    render(<SubjectFundingPrescreens subjectType="challenge" subjectId="ch-1" />);

    expect(
      await screen.findByText(/No vinculan a nadie/),
      'la sección no declara el carácter no vinculante',
    ).toBeDefined();

    const fila = within(await screen.findByTestId('pre-pre-1'));
    expect(fila.getByText('No vinculante'), 'la fila no declara su carácter').toBeDefined();
    // Y se ve de dónde salió la estimación: la IA sugiere, no decide (RF-012).
    expect(fila.getByText(/Sugerido por IA/)).toBeDefined();
  });

  it('VT-UX-FUND-001 · al registrar, el aviso de que no vincula va antes de rellenar nada y el botón lo repite', async () => {
    fomento.listCalls.mockResolvedValue({ convocatorias: [CONVOCATORIA], total: 1 });
    render(<SubjectFundingPrescreens subjectType="challenge" subjectId="ch-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Registrar pre-evaluación' }));

    expect(
      await screen.findByText(/no vincula a nadie y no sustituye la evaluación de quien financia/),
      'el carácter no vinculante no se dice antes de escribir',
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Registrar pre-evaluación (no vinculante)' }),
    ).toBeDefined();
  });
});

/**
 * VT-UX-ADM-001 (P0) · «Mostrar contexto inequívoco en administración global».
 */
describe('VT-UX-ADM-001 · contexto inequívoco en administración global', () => {
  it('VT-UX-ADM-001 · la administración se anuncia como operación de la plataforma, no como un rol más del territorio', () => {
    sesion = { displayName: 'Admin', platformAdmin: true, activeContext: null };
    render(<PlatformAdminPage />);

    expect(screen.getByRole('heading', { level: 1, name: 'Plataforma' })).toBeDefined();
    expect(
      screen.getByText(/Capacidad de operación del SaaS, no un cuarto rol territorial/),
      'la pantalla no distingue la administración global de un contexto de membresía',
    ).toBeDefined();
  });

  it('VT-UX-ADM-001 · quien no administra la plataforma no ve sus operaciones: se le dice qué es esta pantalla', () => {
    sesion = {
      displayName: 'María Cortés',
      platformAdmin: false,
      activeContext: {
        organizationId: 'org-uni',
        organizationName: 'Universidad Adventista de Chile',
        organizationKind: 'universidad',
        role: 'gestor_institucional',
      },
    };
    render(<PlatformAdminPage />);

    expect(
      screen.getByText(/Esta pantalla es de quien administra la plataforma/),
      'a quien no administra no se le explica dónde está',
    ).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Ir al mantenedor de personas' })).toBeNull();
    expect(screen.queryByText(/Panel de consumo/)).toBeNull();
  });
});
