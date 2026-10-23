/**
 * #006 · las puertas del cuestionario (FR-001, FR-008).
 *
 * Se ofrece sólo a una organización `kind='empresa'` y sólo mientras la
 * descripción está vacía (Q3, condición de estado); quien lee (soloLectura)
 * jamás lo ve.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NeedForm, type ValoresDeNecesidad } from './NeedForm';

vi.mock('@/services/territorio', () => ({
  getRegiones: vi.fn(async () => [
    { codigo: '16', nombre: 'Ñuble', nombreCorto: 'Ñuble', orden: 10 },
  ]),
  getComunas: vi.fn(async () => [{ cut: '16101', nombre: 'Chillán', region: '16' }]),
  getComunasParaCombobox: vi.fn(async () => [
    { cut: '16101', nombre: 'Chillán', region: '16' },
  ]),
}));

const vacios: ValoresDeNecesidad = {
  title: '',
  description: '',
  territory: null,
  respuestasDelDiagnostico: {},
};

function renderizar(
  props: Partial<Parameters<typeof NeedForm>[0]> & {
    valores?: ValoresDeNecesidad;
  } = {},
) {
  const onCambio = vi.fn();
  const resultado = render(
    <NeedForm
      valores={props.valores ?? vacios}
      onCambio={props.onCambio ?? onCambio}
      onGuardar={props.onGuardar ?? vi.fn()}
      orgName="Agrícola Las Vegas"
      documentos={[]}
      {...props}
    />,
  );
  return { ...resultado, onCambio: props.onCambio ?? onCambio };
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn();
  HTMLDialogElement.prototype.close = vi.fn();
});

describe('NeedForm · cuestionario de empresa (#006)', () => {
  it('se ofrece a una empresa con la descripción vacía: bloque único antes del párrafo', () => {
    const { container } = renderizar({ organizationKind: 'empresa' });
    expect(screen.getByText('Antes de escribir el párrafo, respóndete esto')).toBeTruthy();
    // Las 7 preguntas, antes del párrafo de descripción en el orden del DOM.
    const cajas = [...container.querySelectorAll('textarea')].map((t) => t.id);
    expect(cajas.at(-1)).toBe('need-description');
    expect(cajas.slice(0, 7)).toEqual([
      'diag-que-produce',
      'diag-donde-esta-el-problema',
      'diag-a-quien-vende',
      'diag-desde-cuando',
      'diag-que-ya-intento',
      'diag-que-puede-poner',
      'diag-resultado-que-busca',
    ]);
  });

  it('no se ofrece si la descripción ya existe, a otra organización o en sólo lectura', () => {
    const { container: conDescripcion } = renderizar({
      organizationKind: 'empresa',
      valores: { ...vacios, description: 'Ya escribí mi párrafo.' },
    });
    expect(conDescripcion.querySelector('[id^="diag-"]')).toBeNull();

    const { container: otraOrg } = renderizar({ organizationKind: 'universidad' });
    expect(otraOrg.querySelector('[id^="diag-"]')).toBeNull();

    const { container: leyendo } = renderizar({ organizationKind: 'empresa', soloLectura: true });
    expect(leyendo.querySelector('[id^="diag-"]')).toBeNull();
  });

  it('cada respuesta sube al estado como respuestas del diagnóstico', () => {
    const { onCambio } = renderizar({ organizationKind: 'empresa' });
    fireEvent.change(screen.getByLabelText('Qué produce o vende'), {
      target: { value: 'Miel de ulmo' },
    });
    expect(onCambio).toHaveBeenCalledWith({
      respuestasDelDiagnostico: { 'que-produce': 'Miel de ulmo' },
    });
  });
});
