/**
 * #329 · `NecesidadEnLectura` en la FICHA de una necesidad que no es propia.
 *
 * El componente nació para quien revisa la admisibilidad de un desafío: ahí la
 * necesidad es «de origen». En la ficha `/needs/[id]` es el mismo bloque con
 * otro título y sin repetir quién la registró (lo dice la cabecera).
 *
 * Concilio del 13-10-2026, segunda ronda:
 *  · D1 — los documentos de una necesidad ajena se listan y se descargan; no se
 *    suben ni se borran. Sin la propiedad `documentos` (la necesidad «sin
 *    confirmar») no se pinta ni el encabezado.
 *  · D2, interina — con `originalText: null` en una ajena, el bloque dice que
 *    aquí no se muestra el texto original (neutro: vale también si no existe).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { NecesidadEnLectura } from './NecesidadEnLectura';
import { downloadNeedDocument, type NeedDocument } from '@/services/documents';
import type { Need } from '@/services/needs';

expect.extend(toHaveNoViolations);

vi.mock('@/services/documents', () => ({ downloadNeedDocument: vi.fn() }));

const need: Need = {
  id: 'need-9',
  version: 1,
  title: 'Pérdida de fruta en poscosecha',
  description: 'Se pierde fruta por falta de frío en el packing.',
  originalText: null,
  territory: 'Chillán',
  status: 'converted',
  visibility: 'private',
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
  organizationName: 'Agrícola Las Vegas Ltda.',
  ownedByActiveOrganization: false,
};

const DOCS: NeedDocument[] = [
  { id: 'd-1', fileName: 'informe.pdf', mimeType: 'application/pdf', sizeBytes: 204800, createdAt: 'x' },
];

beforeEach(() => {
  vi.mocked(downloadNeedDocument).mockReset().mockResolvedValue(undefined);
});

describe('#329 · NecesidadEnLectura, modo «ficha»', () => {
  it('se lee entera, con un título que no habla de «origen» ni de un desafío', () => {
    const { container } = render(
      <NecesidadEnLectura modo="ficha" need={need} documentos={DOCS} onReintentarDocumentos={vi.fn()} />,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Lo que se registró' })).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'Necesidad de origen' })).toBeNull();
    expect(screen.getByText('Pérdida de fruta en poscosecha')).toBeDefined();
    expect(screen.getByText('Se pierde fruta por falta de frío en el packing.')).toBeDefined();
    expect(screen.getByText('Chillán')).toBeDefined();
    expect(container.textContent).not.toMatch(/presenta el desafío/);
  });

  it('D1 · los documentos se listan y se descargan; no hay cómo subir ni borrar', async () => {
    render(<NecesidadEnLectura modo="ficha" need={need} documentos={DOCS} onReintentarDocumentos={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Documentos' })).toBeDefined();
    expect(screen.getByRole('list', { name: 'Documentos de la necesidad' })).toBeDefined();
    const botones = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(botones).toEqual(['Descargar informe.pdf']);
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByText(/adjuntar|subir|quitar|eliminar|borrar/i)).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Descargar informe.pdf' }));
    await waitFor(() => expect(downloadNeedDocument).toHaveBeenCalledWith('need-9', DOCS[0]));
  });

  it('D1 · sin documentos lo dice; y un fallo al leerlos no se disfraza de «no tiene»', () => {
    const { rerender, container } = render(
      <NecesidadEnLectura modo="ficha" need={need} documentos={[]} onReintentarDocumentos={vi.fn()} />,
    );
    expect(screen.getByText('Esta necesidad no tiene documentos adjuntos.')).toBeDefined();
    rerender(<NecesidadEnLectura modo="ficha" need={need} documentos={null} onReintentarDocumentos={vi.fn()} />);
    expect(container.textContent).not.toMatch(/no tiene documentos adjuntos/);
    expect(screen.getByText(/No se pudieron leer los documentos de esta necesidad/)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeDefined();
  });

  it('sin la propiedad `documentos` no hay encabezado, ni lista, ni nada que pulsar', async () => {
    const { container } = render(<NecesidadEnLectura modo="ficha" need={need} />);
    expect(screen.queryByRole('heading', { name: 'Documentos' })).toBeNull();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(container.textContent).not.toMatch(/descargar|documentos/i);
    await userEvent.setup().tab();
    expect(document.activeElement).toBe(document.body);
  });

  it('D2 · `originalText: null` en una ajena: dice que aquí no se muestra, sin afirmar por qué', () => {
    const { container } = render(<NecesidadEnLectura modo="ficha" need={need} />);
    expect(screen.getByText('Texto con el que se registró')).toBeDefined();
    expect(
      screen.getByText('Aquí no se muestra el texto con el que se registró la necesidad.'),
    ).toBeDefined();
    expect(container.textContent).not.toMatch(/sin texto/i);
    // H4 del CONTRA: `null` es también «no tiene texto original» para quien
    // revisa la admisibilidad. No se afirma por qué falta ni quién lo ve.
    expect(container.textContent).not.toMatch(/no se comparte|lo ve sólo/i);
  });

  it('D2 · si el texto original SÍ llega (quien revisa la admisibilidad), se muestra y no se dice que no se comparte', () => {
    const { container } = render(
      <NecesidadEnLectura modo="ficha" need={{ ...need, originalText: 'se nos pudre la fruta' }} />,
    );
    expect(screen.getByText('se nos pudre la fruta')).toBeDefined();
    expect(container.textContent).not.toMatch(/no se muestra/);
  });

  it('D2 · no lo afirma de lo que no se sabe ajeno: sin el campo del contrato, calla', () => {
    const sinCampo = { ...need } as Need;
    delete sinCampo.ownedByActiveOrganization;
    const { container } = render(<NecesidadEnLectura modo="ficha" need={sinCampo} />);
    expect(container.textContent).not.toMatch(/no se muestra/);
  });

  it('D2 · en el modo «origen» (ficha del desafío) no aplica: quien revisa recibe el texto', () => {
    const { container } = render(
      <NecesidadEnLectura need={need} documentos={[]} onReintentarDocumentos={vi.fn()} />,
    );
    expect(container.textContent).not.toMatch(/no se muestra/);
  });

  it('pasa axe con documentos, sin ellos y con el aviso del texto original', async () => {
    const { container, rerender } = render(
      <NecesidadEnLectura modo="ficha" need={need} documentos={DOCS} onReintentarDocumentos={vi.fn()} />,
    );
    expect(await axe(container)).toHaveNoViolations();
    rerender(<NecesidadEnLectura modo="ficha" need={need} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
