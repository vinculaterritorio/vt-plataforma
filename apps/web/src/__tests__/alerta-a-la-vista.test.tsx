/**
 * #289 (reparo 1) — la alerta de un envío forzado no puede quedar fuera de la vista.
 *
 * En AgreementsList «Terminar», InternshipsList «Descartar» y ChallengeMatching
 * «Proponer» el formulario vive en una fila de la lista y la alerta se pinta
 * arriba del todo: con la lista larga, quien forzaba el envío por debajo del
 * mínimo (Enter con el botón apagado no envía, pero un envío por guion o un
 * error del API sí llegan aquí) no veía nada. QA lo midió el 29-09 con
 * `toBeInViewport()`.
 *
 * Mismo arreglo que ya tenía /funding: la alerta recibe el foco —que además la
 * trae a la vista— y se pide `scrollIntoView({ block: 'nearest' })` sin animar.
 *
 * jsdom no maqueta, así que aquí se comprueba CÓMO se pide (igual que en
 * `AltaDesplegable.test.tsx`). La medida en navegador (`toBeInViewport()`) NO
 * está escrita: queda pendiente en #289.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const agreements = vi.hoisted(() => ({
  listAgreements: vi.fn(),
  listExpiring: vi.fn(),
  terminateAgreement: vi.fn(),
}));
vi.mock('@/services/agreements', async (o) => ({ ...((await o()) as object), ...agreements }));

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
  expireOverdueInvitations: vi.fn(),
}));
vi.mock('@/services/matching', async (o) => ({ ...((await o()) as object), ...matching }));

import { AgreementsList } from '@/components/AgreementsList';
import { InternshipsList } from '@/components/InternshipsList';
import { ChallengeMatching } from '@/components/ChallengeMatching';

const ORG = 'org-A';
const desplazar = vi.fn();
const original = Element.prototype.scrollIntoView;

beforeEach(() => {
  for (const grupo of [agreements, internships, matching]) {
    for (const f of Object.values(grupo)) f.mockReset();
  }
  desplazar.mockReset();
  Element.prototype.scrollIntoView = desplazar;
});

afterEach(() => {
  Element.prototype.scrollIntoView = original;
});

/** La alerta se trajo a la vista, sin animar, y tiene el foco. */
async function esperaAlertaALaVista(texto: RegExp) {
  const alerta = await screen.findByRole('alert');
  expect(alerta.textContent ?? '').toMatch(texto);
  // Enfocable por programa y fuera del orden de tabulación.
  expect(alerta.getAttribute('tabindex')).toBe('-1');
  await waitFor(() => expect(document.activeElement).toBe(alerta));
  expect(desplazar).toHaveBeenCalledWith({ block: 'nearest' });
  // `behavior: 'smooth'` sería animar un cambio de datos (CLAUDE.md §Movimiento).
  expect(desplazar.mock.calls.every(([o]) => !(o && 'behavior' in o))).toBe(true);
  expect(desplazar.mock.contexts).toContain(alerta);
}

describe('#289 · la alerta del envío forzado se trae a la vista y recibe el foco', () => {
  it('AgreementsList «Terminar»', async () => {
    agreements.listExpiring.mockResolvedValue([]);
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
    render(<AgreementsList />);
    fireEvent.click(await screen.findByRole('button', { name: 'Terminar' }));
    const campo = screen.getByLabelText(/Por qué se termina/);
    fireEvent.change(campo, { target: { value: 'corto' } });
    fireEvent.submit(campo.closest('form')!);
    await esperaAlertaALaVista(/El motivo del término/);
    expect(agreements.terminateAgreement).not.toHaveBeenCalled();
  });

  it('InternshipsList «Descartar»', async () => {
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
    render(<InternshipsList organizationId={ORG} />);
    fireEvent.click(await screen.findByRole('button', { name: /ver postulaciones/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Descartar' }));
    const campo = screen.getByLabelText(/Por qué se descarta/);
    fireEvent.change(campo, { target: { value: 'corto' } });
    fireEvent.submit(campo.closest('form')!);
    await esperaAlertaALaVista(/El motivo del descarte/);
    expect(internships.discardApplication).not.toHaveBeenCalled();
  });

  it('ChallengeMatching «Proponer»', async () => {
    matching.listCandidates.mockResolvedValue([]);
    matching.expireOverdueInvitations.mockResolvedValue({ expired: 0 });
    matching.listCompatibleCapabilities.mockResolvedValue([
      {
        capabilityId: 'cap-9',
        title: 'Capacidad 9',
        organizationName: 'Agrícola',
        description: null,
        validationStatus: 'validada',
      },
    ]);
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    fireEvent.click(await screen.findByRole('button', { name: /^buscar$/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Proponer como candidata/ }));
    const campo = screen.getByLabelText(/Por qué esta capacidad sirve/);
    fireEvent.change(campo, { target: { value: 'corto' } });
    fireEvent.submit(campo.closest('form')!);
    await esperaAlertaALaVista(/El fundamento/);
    expect(matching.proposeCandidate).not.toHaveBeenCalled();
  });

  it('un error que llega del API también: se pinta en el mismo sitio', async () => {
    agreements.listExpiring.mockResolvedValue([]);
    agreements.listAgreements.mockResolvedValue({
      convenios: [
        {
          id: 'ag-1',
          title: 'Convenio marco',
          kind: 'marco',
          summary: null,
          signedOn: null,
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
    agreements.terminateAgreement.mockRejectedValue(new Error('El convenio ya no está vigente.'));
    render(<AgreementsList />);
    fireEvent.click(await screen.findByRole('button', { name: 'Terminar' }));
    const campo = screen.getByLabelText(/Por qué se termina/);
    fireEvent.change(campo, { target: { value: 'Se acabó el financiamiento del programa.' } });
    fireEvent.submit(campo.closest('form')!);
    await esperaAlertaALaVista(/ya no está vigente/);
  });
});
