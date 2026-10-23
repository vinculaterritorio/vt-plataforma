/**
 * #006 · la semilla del cuestionario en la conversión (T009/T010).
 *
 * El «resultado que busca» pre-rellena el objetivo como propuesta editable, y
 * nunca pisa lo que la persona ya escribió — ni lo recuperado de una sesión a
 * mitad de la conversión. La propuesta de la asistencia sigue mandando al
 * pulsarse «Usar en el desafío» (acto explícito).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ConvertStepper } from './ConvertStepper';
import type { Need } from '@/services/needs';

const need = {
  id: 'need-9',
  title: 'Vender más',
  description: 'Qué produce o vende: Miel de ulmo\n\nResultado que busca: Llegar al retail',
} as unknown as Need;

const base = {
  orgName: 'Agrícola Las Vegas',
  converting: false,
  onConvert: vi.fn(async () => {}),
  tituloExterno: 'paso-conversion',
};

function renderizar(props: Partial<Parameters<typeof ConvertStepper>[0]> = {}) {
  return render(<ConvertStepper need={need} {...base} {...props} />);
}

async function pasarAlObjetivo() {
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
  await waitFor(() => expect(screen.getByLabelText('Objetivo')).toBeTruthy());
  return screen.getByLabelText('Objetivo') as HTMLTextAreaElement;
}

beforeEach(() => {
  window.sessionStorage.clear();
  base.onConvert.mockClear();
});

describe('ConvertStepper · semilla del cuestionario (#006)', () => {
  it('pre-rellena el objetivo con el «resultado que busca», editable', async () => {
    renderizar({ objetivoSemilla: 'Llegar al retail' });
    const objetivo = await pasarAlObjetivo();
    expect(objetivo.value).toBe('Llegar al retail');
    // Es una propuesta: la persona puede cambiarla.
    fireEvent.change(objetivo, { target: { value: 'Llegar al retail de Ñuble' } });
    expect(objetivo.value).toBe('Llegar al retail de Ñuble');
  });

  it('no pisa lo recuperado de una sesión a mitad de la conversión', async () => {
    window.sessionStorage.setItem(
      'vt:conversion:need-9',
      JSON.stringify({ title: 'Vender más', objective: 'Mi objetivo escrito', scope: '' }),
    );
    renderizar({ objetivoSemilla: 'Llegar al retail' });
    const objetivo = await pasarAlObjetivo();
    expect(objetivo.value).toBe('Mi objetivo escrito');
  });

  it('sin semilla, el objetivo arranca vacío como antes', async () => {
    renderizar();
    const objetivo = await pasarAlObjetivo();
    expect(objetivo.value).toBe('');
  });

  it('la propuesta de la asistencia sigue adoptándose al pulsarse «Usar en el desafío»', async () => {
    const { rerender } = renderizar({ objetivoSemilla: 'Llegar al retail' });
    rerender(
      <ConvertStepper
        need={need}
        {...base}
        objetivoSemilla="Llegar al retail"
        objetivoPropuesto="Duplicar ventas en 18 meses"
      />,
    );
    const objetivo = await pasarAlObjetivo();
    expect(objetivo.value).toBe('Duplicar ventas en 18 meses');
  });
});
