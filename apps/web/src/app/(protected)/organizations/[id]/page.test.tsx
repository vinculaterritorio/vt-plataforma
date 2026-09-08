/**
 * VT-M13-RF-005 en la ficha de una ORGANIZACIÓN — el sujeto «empresas» del
 * requisito, que es el que menos sitio tenía dónde vivir.
 *
 * El requisito nombra tres sujetos; el API acepta los tres; el producto sólo
 * ofrecía uno. Un desafío tenía al menos su ficha donde montar la sección; una
 * organización no tenía ficha ninguna: el único listado que existía era
 * `/admin`, que exige `platform.admin` y que un gestor institucional no puede
 * abrir. Por eso esta pantalla nace aquí, sobre el directorio que ya existía
 * (`GET /organizations`, ADR-045: id y nombre, sin RLS, con contexto activo).
 *
 * Lo que se mide, y por los dos lados:
 *
 *  1. La sección se monta con ESTA organización como sujeto —tipo
 *     `organization` e id de la ruta—, y no con `project`.
 *  2. Que el directorio no traiga esta organización NO deja la pantalla en
 *     blanco. El directorio corta en 50 filas (`MAXIMO` en
 *     organizations.controller.ts) y no hay `GET /organizations/:id`: si el
 *     nombre fuera condición para pintar, la pre-evaluación desaparecería para
 *     la organización número 51 sin que nadie supiera por qué.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import OrganizationDetailPage from './page';
import { listOrganizationDirectory } from '@/services/organizations';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'org-42' }),
}));

vi.mock('@/services/organizations', () => ({
  listOrganizationDirectory: vi.fn(),
}));

vi.mock('@/components/SubjectFundingPrescreens', () => ({
  SubjectFundingPrescreens: ({
    subjectType,
    subjectId,
  }: {
    subjectType: string;
    subjectId: string;
  }) => <div data-testid="m13-sujeto" data-tipo={subjectType} data-id={subjectId} />,
}));

const directorio = vi.mocked(listOrganizationDirectory);

beforeEach(() => {
  directorio.mockReset().mockResolvedValue([
    { id: 'org-42', legalName: 'Agrícola Las Vegas Ltda.' },
    { id: 'org-7', legalName: 'Universidad del Biobío' },
  ]);
});

describe('Ficha de organización — RF-005 de M13', () => {
  it('monta la pre-evaluación con ESTA organización como sujeto', async () => {
    render(<OrganizationDetailPage />);
    const seccion = await screen.findByTestId('m13-sujeto');
    expect(seccion.getAttribute('data-tipo')).toBe('organization');
    expect(seccion.getAttribute('data-id')).toBe('org-42');
    expect(seccion.getAttribute('data-tipo')).not.toBe('project');
  });

  it('enseña el nombre legal cuando el directorio lo trae', async () => {
    render(<OrganizationDetailPage />);
    expect(
      await screen.findByRole('heading', { name: /Agrícola Las Vegas Ltda\./ }),
    ).toBeDefined();
  });

  it('sin nombre en el directorio la pre-evaluación sigue estando', async () => {
    // El corte de 50 del directorio no puede esconder el requisito.
    directorio.mockResolvedValue([{ id: 'org-7', legalName: 'Universidad del Biobío' }]);
    render(<OrganizationDetailPage />);
    await waitFor(() => expect(screen.getByTestId('m13-sujeto')).toBeDefined());
    expect(screen.getByTestId('m13-sujeto').getAttribute('data-id')).toBe('org-42');
  });

  it('si el directorio falla la pre-evaluación sigue estando', async () => {
    directorio.mockRejectedValue(new Error('500'));
    render(<OrganizationDetailPage />);
    await waitFor(() => expect(screen.getByTestId('m13-sujeto')).toBeDefined());
  });

  it('el vocabulario es el de una estimación, no el de una decisión', async () => {
    const { container } = render(<OrganizationDetailPage />);
    await screen.findByTestId('m13-sujeto');
    expect(
      container.textContent ?? '',
      `la pantalla usa vocabulario de decisión: ${JSON.stringify(container.textContent)}`,
    ).not.toMatch(/aprob|adjudic|rechaz|denegar|veredicto/i);
  });
});
