/**
 * La ficha del desafío y quién decide su admisibilidad — #350, concilio del
 * 13-10-2026 (noche).
 *
 * `page.test.tsx` sustituye <ChallengeLifecycle> por un testigo, así que no
 * puede ver lo que aquí importa: que la ficha, con el ciclo DE VERDAD montado,
 * ofrezca la decisión sólo cuando el servidor dijo que quien mira puede
 * tomarla. Hasta el 13-10 lo decidía la página con el rol de la sesión
 * (`canReviewChallenge`), y a la autora del desafío se le pintaban los tres
 * botones.
 *
 * Aquí se monta la página con el componente real; sólo se simula la red.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import ChallengeDetailPage from './page';
import { getChallenge, listChallengeTaxonomies, reviewChallenge } from '@/services/challenges';
import { listTaxonomy } from '@/services/capabilities';
import { getAuditLog } from '@/services/audit';
import { getNeed } from '@/services/needs';
import { listNeedDocuments } from '@/services/documents';

expect.extend(toHaveNoViolations);

/** El contexto activo de la sesión; cada prueba pone el rol que mide. */
const sesion = vi.hoisted(() => ({ role: 'gestor_regional' }));

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'ch-350' }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: {
      activeContext: {
        organizationId: 'org-st',
        organizationName: 'Secretaría Técnica Ñuble',
        role: sesion.role,
      },
      platformAdmin: false,
    },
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
vi.mock('@/services/documents', () => ({
  listNeedDocuments: vi.fn(),
  downloadNeedDocument: vi.fn(),
}));
// De otros módulos: aquí sólo estorbarían con sus propias llamadas.
vi.mock('@/components/ChallengeMatching', () => ({ ChallengeMatching: () => null }));
vi.mock('@/components/SubjectFundingPrescreens', () => ({
  SubjectFundingPrescreens: () => null,
}));
vi.mock('@/components/NecesidadEnLectura', () => ({ NecesidadEnLectura: () => null }));

const EMPRESA = 'Agrícola Las Vegas Ltda.';

const MOTIVO_AUTORA =
  'Quien registró la necesidad o el desafío no decide su admisibilidad. La tiene que decidir otra persona de la Secretaría Técnica. No necesitas hacer nada más: mientras el desafío esté en revisión, espera esa decisión.';
const MOTIVO_DE_ROL =
  'Tu rol en esta organización no revisa la admisibilidad. Envíalo a revisión para que lo decida la Secretaría Técnica.';

const desafio = (over: Record<string, unknown> = {}) => ({
  id: 'ch-350',
  version: 3,
  needId: null,
  title: 'Frío en poscosecha',
  objective: 'Reducir la pérdida de fruta',
  scope: 'Packing de Chillán',
  status: 'submitted',
  visibility: 'private',
  priority: null,
  infoRequest: null,
  infoRequestedAt: null,
  reviewedAt: null,
  sentToMatchingAt: null,
  closedAt: null,
  closureReason: null,
  createdAt: '2026-10-01T10:00:00.000Z',
  organizationName: EMPRESA,
  ownedByActiveOrganization: true,
  access: 'owner',
  ...over,
});

/** Lo lee la Secretaría Técnica: es de otra organización. */
const ajeno = (over: Record<string, unknown> = {}) =>
  desafio({ ownedByActiveOrganization: false, access: 'admissibility_review', ...over });

const texto = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
const campoDeLaNota = () => screen.queryByLabelText(/qué falta, o por qué no es admisible/i);
const TRES = ['Declarar admisible', 'Pedir antecedentes', 'Declarar inadmisible'];
const esperaLosControles = () => {
  expect(campoDeLaNota(), 'falta el campo de la nota').not.toBeNull();
  for (const n of TRES) expect(screen.queryByRole('button', { name: n }), n).not.toBeNull();
};
const esperaSinControles = () => {
  expect(campoDeLaNota(), 'sobra el campo de la nota').toBeNull();
  for (const n of TRES) expect(screen.queryByRole('button', { name: n }), n).toBeNull();
};

const abrir = async (fila: Record<string, unknown>) => {
  vi.mocked(getChallenge).mockResolvedValue(fila as never);
  const vista = render(<ChallengeDetailPage />);
  await screen.findByRole('heading', { level: 1, name: 'Frío en poscosecha' });
  return vista;
};

beforeEach(() => {
  sesion.role = 'gestor_regional';
  vi.mocked(getChallenge).mockReset();
  vi.mocked(reviewChallenge).mockReset();
  vi.mocked(listChallengeTaxonomies).mockReset().mockResolvedValue([]);
  vi.mocked(listTaxonomy).mockReset().mockResolvedValue([]);
  vi.mocked(getAuditLog).mockReset().mockResolvedValue([]);
  vi.mocked(getNeed).mockReset().mockResolvedValue(null as never);
  vi.mocked(listNeedDocuments).mockReset().mockResolvedValue([]);
});

describe('#350 · la ficha ofrece la decisión sólo si el servidor dijo que puede', () => {
  it('`puedeDecidirAdmisibilidad: true` → el campo y los tres botones', async () => {
    await abrir(ajeno({ puedeDecidirAdmisibilidad: true, motivoNoPuedeDecidirAdmisibilidad: null }));
    esperaLosControles();
  });

  it('la autora con un rol que revisa → el motivo del servidor en un aviso, y ningún control', async () => {
    const { container } = await abrir(
      ajeno({ puedeDecidirAdmisibilidad: false, motivoNoPuedeDecidirAdmisibilidad: MOTIVO_AUTORA }),
    );
    esperaSinControles();
    const aviso = screen
      .getAllByRole('status')
      .find((el) => texto(el).includes(MOTIVO_AUTORA));
    expect(aviso, 'el motivo tiene que ir en un aviso con role="status"').toBeDefined();
    // La ficha no puede prometerle arriba lo que el servidor le niega abajo.
    expect(texto(container)).not.toMatch(/y decidir su admisibilidad/);
    expect(texto(container)).not.toContain('Aquí decides su admisibilidad');
  });

  it('la autora en su propia organización, gestora → lo mismo', async () => {
    sesion.role = 'gestor_institucional';
    await abrir(
      desafio({ puedeDecidirAdmisibilidad: false, motivoNoPuedeDecidirAdmisibilidad: MOTIVO_AUTORA }),
    );
    await waitFor(() => expect(listChallengeTaxonomies).toHaveBeenCalled());
    esperaSinControles();
    const aviso = screen.getByText('En revisión por la Secretaría Técnica').closest('[role="status"]')!;
    expect(texto(aviso)).toContain(MOTIVO_AUTORA);
  });

  it('la representante de la empresa → sin controles y SIN el motivo de rol', async () => {
    sesion.role = 'representante_empresarial';
    const { container } = await abrir(
      desafio({ puedeDecidirAdmisibilidad: false, motivoNoPuedeDecidirAdmisibilidad: MOTIVO_DE_ROL }),
    );
    await waitFor(() => expect(listChallengeTaxonomies).toHaveBeenCalled());
    esperaSinControles();
    expect(texto(container)).not.toContain(MOTIVO_DE_ROL);
    const aviso = screen.getByText('En revisión por la Secretaría Técnica').closest('[role="status"]')!;
    expect(texto(aviso)).toContain('Mientras lo revisa no se puede editar; su decisión aparecerá aquí.');
  });

  it('campo AUSENTE (un API anterior) → sin controles, aunque el rol revise', async () => {
    await abrir(ajeno());
    esperaSinControles();
  });

  it('el otro lado de la cabecera: a quien sí decide se le dice que puede decidir', async () => {
    const { container } = await abrir(
      ajeno({ puedeDecidirAdmisibilidad: true, motivoNoPuedeDecidirAdmisibilidad: null }),
    );
    expect(texto(container)).toMatch(/y decidir su admisibilidad/);
  });
});

describe('#350 · tras un 409 la ficha se vuelve a leer del servidor', () => {
  it('otra persona decidió antes: relee, dice lo que dijo el servidor y ya no ofrece los botones', async () => {
    const pendiente = ajeno({
      puedeDecidirAdmisibilidad: true,
      motivoNoPuedeDecidirAdmisibilidad: null,
    });
    const decidido = ajeno({
      status: 'admissible',
      reviewedAt: '2026-10-13T20:00:00.000Z',
      puedeDecidirAdmisibilidad: false,
      motivoNoPuedeDecidirAdmisibilidad: null,
    });
    await abrir(pendiente);
    esperaLosControles();
    expect(getChallenge).toHaveBeenCalledTimes(1);

    vi.mocked(getChallenge).mockResolvedValue(decidido as never);
    vi.mocked(reviewChallenge).mockRejectedValue(
      Object.assign(
        new Error('Este desafío no está esperando revisión de admisibilidad: ya se decidió.'),
        { status: 409 },
      ),
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Declarar admisible' }));

    await waitFor(() => expect(getChallenge).toHaveBeenCalledTimes(2));
    await waitFor(() => esperaSinControles());
    expect((await screen.findByRole('alert')).textContent).toMatch(/ya se decidió/);
    // Lo releído manda: el estado que se lee es el del servidor.
    expect(screen.getByText('La admisibilidad de este desafío ya se decidió', { exact: false })).toBeDefined();
  });
});

describe('#350 · accesibilidad de la ficha', () => {
  it('axe sin violaciones: quien decide y la autora', async () => {
    const quienDecide = await abrir(
      ajeno({ puedeDecidirAdmisibilidad: true, motivoNoPuedeDecidirAdmisibilidad: null }),
    );
    expect(await axe(quienDecide.container), 'quien decide').toHaveNoViolations();
    quienDecide.unmount();
    const autora = await abrir(
      ajeno({ puedeDecidirAdmisibilidad: false, motivoNoPuedeDecidirAdmisibilidad: MOTIVO_AUTORA }),
    );
    expect(await axe(autora.container), 'la autora').toHaveNoViolations();
  });
});

/*
 * H6 del CONTRA de #350. La cabecera de quien lee desde fuera decía «y decidir
 * su admisibilidad» de todo desafío que no estuviera `submitted`: también del
 * que ya se decidió, donde no queda nada que decidir y el servidor responde 409.
 */
describe('#350 · H6 · a quien lee desde fuera un desafío ya decidido no se le dice que puede decidir', () => {
  it.each(['admissible', 'published', 'closed'])('estado «%s»: lee, y no se le promete decidir', async (status) => {
    const { container } = await abrir(
      ajeno({
        status,
        puedeDecidirAdmisibilidad: false,
        motivoNoPuedeDecidirAdmisibilidad: null,
        closedAt: status === 'closed' ? '2026-10-13T15:00:00.000Z' : null,
        closureReason: status === 'closed' ? 'La empresa retiró el encargo.' : null,
      }),
    );
    expect(texto(container)).toContain('Puedes leerlo, con su necesidad de origen y sus documentos.');
    expect(texto(container)).not.toMatch(/y decidir su admisibilidad/);
    esperaSinControles();
  });

  it('ni aunque llegara un `true` sobre un desafío que ya no está en revisión', async () => {
    const { container } = await abrir(ajeno({ status: 'admissible', puedeDecidirAdmisibilidad: true }));
    expect(texto(container)).not.toMatch(/y decidir su admisibilidad/);
  });
});

/*
 * H8 del CONTRA de #350, la condición 2 del concilio aplicada a desafíos:
 * `ownedByActiveOrganization` AUSENTE se lee como «no es mío». Sólo `true`
 * explícito es propio. Es defecto de pantalla, no fuga —el API niega la
 * escritura ajena—, pero una ficha que ofrece editar lo que no puede guardar
 * miente.
 */
describe('#350 · H8 · sin el dato de propiedad la ficha falla cerrado', () => {
  it('campo ausente: no ofrece editar ni las acciones de la dueña', async () => {
    sesion.role = 'gestor_institucional';
    const sinDato = desafio({ status: 'draft' }) as Record<string, unknown>;
    delete sinDato.ownedByActiveOrganization;
    delete sinDato.access;
    await abrir(sinDato);
    for (const nombre of [/guardar/i, /enviar a revisión/i, /cerrar desafío/i]) {
      expect(screen.queryByRole('button', { name: nombre }), String(nombre)).toBeNull();
    }
    expect(screen.queryByLabelText(/motivo del cierre/i)).toBeNull();
  });

  it('`true` explícito: la dueña sigue teniendo lo suyo', async () => {
    sesion.role = 'gestor_institucional';
    await abrir(desafio({ status: 'draft' }));
    await waitFor(() => expect(listChallengeTaxonomies).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /enviar a revisión/i })).not.toBeNull();
    expect(screen.queryByRole('button', { name: /cerrar desafío/i })).not.toBeNull();
  });
});
