/**
 * Registrar necesidad es el paso 1 del MISMO flujo que la ficha, con el mismo
 * formulario (`NeedForm`): mismos rótulos y mismos controles. Hasta el
 * 01-10-2026 crear y editar eran dos formularios distintos.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import NewNeedPage from './page';
import { createNeed } from '@/services/needs';
import { attachNeedDocument } from '@/services/documents';

expect.extend(toHaveNoViolations);

const push = vi.hoisted(() => vi.fn());
const sesion = vi.hoisted(() => ({ role: 'representante_empresarial' }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/services/needs', () => ({ createNeed: vi.fn() }));
vi.mock('@/services/documents', () => ({ attachNeedDocument: vi.fn() }));
vi.mock('@/services/territorio', () => ({
  getRegiones: vi.fn(async () => [
    { codigo: '16', nombre: 'Ñuble', nombreCorto: 'Ñuble', orden: 10 },
  ]),
  getComunas: vi.fn(async () => [{ cut: '16101', nombre: 'Chillán', region: '16' }]),
  getComunasParaCombobox: vi.fn(async () => [
    { cut: '16101', nombre: 'Chillán', region: '16' },
    { cut: '16103', nombre: 'Chillán Viejo', region: '16' },
  ]),
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    loading: false,
    session: {
      activeContext: {
        organizationId: 'org-1',
        organizationName: 'Agrícola Las Vegas',
        role: sesion.role,
      },
      platformAdmin: false,
    },
  }),
}));

beforeEach(() => {
  sesion.role = 'representante_empresarial';
  push.mockReset();
  vi.mocked(createNeed).mockReset().mockResolvedValue({ id: 'need-1' } as never);
  vi.mocked(attachNeedDocument).mockReset().mockResolvedValue({} as never);
});

async function rellenar() {
  render(<NewNeedPage />);
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Riego' } });
  fireEvent.change(screen.getByLabelText('Descripción'), { target: { value: 'Se pierde agua.' } });
  const region = screen.getByRole('combobox', { name: 'Región (opcional)' });
  await waitFor(() => expect((region as HTMLInputElement).disabled).toBe(false));
  fireEvent.focus(region);
  fireEvent.click(await screen.findByRole('option', { name: 'Ñuble' }));
  const comuna = screen.getByRole('combobox', { name: 'Comuna (opcional)' });
  await waitFor(() => expect((comuna as HTMLInputElement).disabled).toBe(false));
  fireEvent.focus(comuna);
  fireEvent.click(await screen.findByRole('option', { name: 'Chillán' }));
}

describe('registrar necesidad · paso 1 del flujo', () => {
  it('tiene los mismos campos que la ficha y dice quién puede verlo', async () => {
    const { container } = render(<NewNeedPage />);
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Paso 1 Cuenta la necesidad');
    expect(screen.getAllByRole('textbox').map((c) => c.id)).toEqual([
      'need-title',
      'need-description',
    ]);
    expect(screen.getByRole('combobox', { name: 'Región (opcional)' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Comuna (opcional)' })).toBeTruthy();
    expect(screen.getByLabelText('Adjuntar archivo')).toBeTruthy();
    expect(
      screen.getByText(/Se guarda como borrador privado: sólo Agrícola Las Vegas lo ve/),
    ).toBeTruthy();
    await waitFor(() =>
      expect(
        (screen.getByRole('combobox', { name: 'Región (opcional)' }) as HTMLInputElement).disabled,
      ).toBe(false),
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('«Guardar borrador» crea con el CÓDIGO de la comuna (#296) y va a la ficha sin pedir asistencia', async () => {
    await rellenar();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/needs/need-1'));
    expect(createNeed).toHaveBeenCalledWith({
      title: 'Riego',
      description: 'Se pierde agua.',
      // El nombre lo deriva el servidor del catálogo; aquí viaja el código.
      communeCut: '16101',
    });
  });

  it('«Guardar y revisar con el asistente» crea, sube los adjuntos y llega pidiendo asistencia', async () => {
    await rellenar();
    const archivo = new File(['corpus'], 'corpus.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByLabelText('Adjuntar archivo'), { target: { files: [archivo] } });
    expect(screen.getByText('corpus.txt')).toBeTruthy();
    expect(screen.getByText('Se suben al guardar el borrador.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Guardar y revisar con el asistente' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/needs/need-1?asistente=1'));
    expect(createNeed).toHaveBeenCalledTimes(1);
    expect(attachNeedDocument).toHaveBeenCalledWith('need-1', archivo);
  });

  it('si un adjunto no sube, el borrador no se duplica: va a la ficha y lo dice', async () => {
    vi.mocked(attachNeedDocument).mockRejectedValue(new Error('413'));
    render(<NewNeedPage />);
    fireEvent.change(screen.getByLabelText('Adjuntar archivo'), {
      target: { files: [new File(['x'], 'grande.pdf', { type: 'application/pdf' })] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/needs/need-1?adjuntos=fallo'));
    expect(createNeed).toHaveBeenCalledTimes(1);
  });

  it('lo que el servidor rechaza llega a la ficha con el NOMBRE del archivo y el MOTIVO', async () => {
    // Antes el `catch` descartaba el error: la ficha sólo podía decir «algún
    // documento no se pudo adjuntar».
    window.sessionStorage.clear();
    vi.mocked(attachNeedDocument)
      .mockResolvedValueOnce({} as never)
      .mockRejectedValueOnce(
        new Error('Ese PDF lleva acciones automáticas dentro y no se admite.'),
      );
    render(<NewNeedPage />);
    for (const nombre of ['ficha.pdf', 'contrato firmado.pdf']) {
      fireEvent.change(screen.getByLabelText('Adjuntar archivo'), {
        target: { files: [new File(['%PDF-1.4'], nombre, { type: 'application/pdf' })] },
      });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/needs/need-1?adjuntos=fallo'));
    expect(JSON.parse(window.sessionStorage.getItem('vt:adjuntos-fallidos:need-1') ?? '[]')).toEqual([
      {
        nombre: 'contrato firmado.pdf',
        motivo: 'Ese PDF lleva acciones automáticas dentro y no se admite.',
      },
    ]);
  });

  it('un Word se rechaza AL ELEGIRLO, con su nombre y qué hacer: no entra a la lista ni se intenta subir', async () => {
    // El recorrido que falló el 02-10-2026: el Word entraba a «pendientes», el
    // borrador se creaba y el rechazo llegaba después, sin nombre ni motivo.
    render(<NewNeedPage />);
    fireEvent.change(screen.getByLabelText('Adjuntar archivo'), {
      target: {
        files: [
          new File(['PK'], 'carta de apoyo.docx', {
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          }),
        ],
      },
    });
    const aviso = screen.getByRole('alert');
    expect(aviso.textContent).toContain('«carta de apoyo.docx»');
    expect(aviso.textContent).toContain('Word');
    expect(aviso.textContent).toContain('PDF');
    expect(screen.queryByRole('button', { name: 'Quitar carta de apoyo.docx' })).toBeNull();

    // Y elegir después uno válido retira el aviso.
    fireEvent.change(screen.getByLabelText('Adjuntar archivo'), {
      target: { files: [new File(['%PDF-1.4'], 'carta de apoyo.pdf', { type: 'application/pdf' })] },
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Quitar carta de apoyo.pdf' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/needs/need-1'));
    expect(attachNeedDocument).toHaveBeenCalledTimes(1);
  });

  it('un archivo sobre 10 MB se rechaza al elegirlo y dice cuánto pesa', () => {
    render(<NewNeedPage />);
    const grande = new File(['x'], 'plano.pdf', { type: 'application/pdf' });
    Object.defineProperty(grande, 'size', { value: 12.5 * 1024 * 1024 });
    fireEvent.change(screen.getByLabelText('Adjuntar archivo'), { target: { files: [grande] } });
    expect(screen.getByRole('alert').textContent).toContain('12,5 MB');
    expect(screen.queryByText('Se suben al guardar el borrador.')).toBeNull();
  });

  it('un documento elegido se puede quitar antes de guardar', async () => {
    render(<NewNeedPage />);
    await waitFor(() =>
      expect(
        (screen.getByRole('combobox', { name: 'Región (opcional)' }) as HTMLInputElement).disabled,
      ).toBe(false),
    );
    fireEvent.change(screen.getByLabelText('Adjuntar archivo'), {
      target: { files: [new File(['x'], 'borrador.txt', { type: 'text/plain' })] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Quitar borrador.txt' }));
    expect(screen.queryByText('borrador.txt')).toBeNull();
  });

  it('quien no registra no ve el formulario', () => {
    sesion.role = 'gestor_institucional';
    render(<NewNeedPage />);
    expect(screen.queryByLabelText('Título')).toBeNull();
    expect(screen.getByText(/las registra un representante empresarial/)).toBeTruthy();
  });
});
