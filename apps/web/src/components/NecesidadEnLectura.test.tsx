/**
 * La necesidad de origen, en sólo lectura — revisión de admisibilidad (0081).
 *
 * Lo que se mide es lo que sólo puede fallar en la pantalla:
 *
 *  1. Que quien revisa LEA la necesidad entera y pueda descargar sus documentos.
 *  2. Que no haya NADA que escribir: ni un cuadro de texto, ni «Guardar», ni
 *     «Adjuntar». Lo que quien revisa no puede hacer no se muestra.
 *  3. Que un fallo al leer los documentos no se disfrace de «no tiene
 *     documentos» (#310), y que un fallo al descargar se diga.
 *  4. Teclado y axe: todo lo accionable se alcanza tabulando, en orden, y se
 *     activa con el teclado.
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

const necesidad = (over: Partial<Need> = {}): Need => ({
  id: 'need-9',
  title: 'Pérdida de fruta en poscosecha',
  description: 'Se pierde fruta por falta de frío en el packing.',
  originalText: 'Se pierde fruta por falta de frío en el packing.',
  territory: 'Chillán',
  status: 'converted',
  visibility: 'private',
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
  organizationName: 'Agrícola Las Vegas Ltda.',
  ownedByActiveOrganization: false,
  version: 0,
  ...over,
});

const DOCS: NeedDocument[] = [
  { id: 'd-1', fileName: 'informe.pdf', mimeType: 'application/pdf', sizeBytes: 204800, createdAt: 'x' },
  { id: 'd-2', fileName: 'fotos.png', mimeType: 'image/png', sizeBytes: 1024, createdAt: 'x' },
];

beforeEach(() => {
  vi.mocked(downloadNeedDocument).mockReset().mockResolvedValue(undefined);
});

describe('NecesidadEnLectura', () => {
  it('se lee entera: título, descripción, territorio y quién la registró', () => {
    render(<NecesidadEnLectura need={necesidad()} documentos={DOCS} onReintentarDocumentos={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Necesidad de origen' })).toBeDefined();
    expect(screen.getByText('Pérdida de fruta en poscosecha')).toBeDefined();
    expect(screen.getByText('Se pierde fruta por falta de frío en el packing.')).toBeDefined();
    expect(screen.getByText('Chillán')).toBeDefined();
    expect(screen.getByText(/La registró Agrícola Las Vegas Ltda\./)).toBeDefined();
  });

  it('el texto original sólo aparece si dice algo distinto de la descripción', () => {
    const { rerender } = render(
      <NecesidadEnLectura need={necesidad()} documentos={[]} onReintentarDocumentos={vi.fn()} />,
    );
    expect(screen.queryByText('Texto con el que se registró')).toBeNull();
    rerender(
      <NecesidadEnLectura
        need={necesidad({ originalText: 'se nos pudre la fruta' })}
        documentos={[]}
        onReintentarDocumentos={vi.fn()}
      />,
    );
    expect(screen.getByText('Texto con el que se registró')).toBeDefined();
    expect(screen.getByText('se nos pudre la fruta')).toBeDefined();
  });

  it('no ofrece NADA que escriba: ni cuadros de texto, ni guardar, ni adjuntar', () => {
    render(<NecesidadEnLectura need={necesidad()} documentos={DOCS} onReintentarDocumentos={vi.fn()} />);
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
    const botones = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(botones).toEqual(['Descargar informe.pdf', 'Descargar fotos.png']);
    expect(screen.queryByText(/guardar|adjuntar|sólo tu organización/i)).toBeNull();
  });

  it('descarga el documento pulsado, de ESTA necesidad', async () => {
    const user = userEvent.setup();
    render(<NecesidadEnLectura need={necesidad()} documentos={DOCS} onReintentarDocumentos={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Descargar fotos.png' }));
    expect(downloadNeedDocument).toHaveBeenCalledWith('need-9', DOCS[1]);
  });

  it('si la descarga falla, lo dice y dice qué hacer', async () => {
    vi.mocked(downloadNeedDocument).mockRejectedValue(
      new Error('No se pudo descargar el documento. Revisa tu conexión e inténtalo de nuevo.'),
    );
    const user = userEvent.setup();
    render(<NecesidadEnLectura need={necesidad()} documentos={DOCS} onReintentarDocumentos={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Descargar informe.pdf' }));
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toMatch(/No se pudo descargar el documento\. Revisa tu conexión/);
  });

  it('sin documentos lo dice; y un fallo al leerlos NO se disfraza de «no tiene»', async () => {
    const reintentar = vi.fn();
    const { rerender, container } = render(
      <NecesidadEnLectura need={necesidad()} documentos={[]} onReintentarDocumentos={reintentar} />,
    );
    expect(screen.getByText('Esta necesidad no tiene documentos adjuntos.')).toBeDefined();

    rerender(<NecesidadEnLectura need={necesidad()} documentos={null} onReintentarDocumentos={reintentar} />);
    expect(container.textContent).not.toMatch(/no tiene documentos adjuntos/);
    expect(screen.getByText(/No se pudieron leer los documentos de esta necesidad/)).toBeDefined();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(reintentar).toHaveBeenCalledTimes(1);
  });

  it('teclado: se llega a cada descarga tabulando, en orden, y Enter la activa', async () => {
    const user = userEvent.setup();
    render(<NecesidadEnLectura need={necesidad()} documentos={DOCS} onReintentarDocumentos={vi.fn()} />);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Descargar informe.pdf' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Descargar fotos.png' }));
    await user.keyboard('{Enter}');
    await waitFor(() => expect(downloadNeedDocument).toHaveBeenCalledWith('need-9', DOCS[1]));
    // Y no hay nada más en el orden de tabulación: el bloque es de lectura.
    await user.tab();
    expect(document.activeElement).toBe(document.body);
  });

  it('pasa axe con documentos, sin documentos y con el fallo de lectura', async () => {
    const { container, rerender } = render(
      <NecesidadEnLectura need={necesidad()} documentos={DOCS} onReintentarDocumentos={vi.fn()} />,
    );
    expect(await axe(container)).toHaveNoViolations();
    rerender(<NecesidadEnLectura need={necesidad()} documentos={[]} onReintentarDocumentos={vi.fn()} />);
    expect(await axe(container)).toHaveNoViolations();
    rerender(<NecesidadEnLectura need={necesidad()} documentos={null} onReintentarDocumentos={vi.fn()} nivel={3} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
