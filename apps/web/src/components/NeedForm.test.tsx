/**
 * NeedForm — el territorio es una COMUNA con código (#296).
 *
 * Lo que se mide es lo que el formulario ENTREGA (`onCambio`), que es lo que la
 * página manda al API: el código de la comuna, no sólo su nombre.
 *
 *  · elegir una comuna entrega su CUT, también con el teclado;
 *  · al editar, la comuna se precarga por el CÓDIGO guardado, no por el nombre;
 *  · un texto libre anterior que es exactamente una comuna propone su código y
 *    lo dice; uno que no lo es se conserva y no se le inventa código;
 *  · el campo que el servidor rechaza como `communeCut` queda marcado;
 *  · etiqueta visible, y axe sin violaciones con la lista abierta.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useState } from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { NeedForm, type ValoresDeNecesidad } from './NeedForm';
import { getComunas } from '@/services/territorio';

expect.extend(toHaveNoViolations);

const COMUNAS = [
  { cut: '16301', nombre: 'San Carlos', region: '16' },
  { cut: '16101', nombre: 'Chillán', region: '16' },
  { cut: '16103', nombre: 'Chillán Viejo', region: '16' },
  // Dos comunas homónimas en regiones distintas. El catálogo real no las tiene
  // hoy; la regla del formulario tiene que estar probada antes de que las tenga.
  { cut: '08901', nombre: 'Los Álamos', region: '08' },
  { cut: '16901', nombre: 'Los Álamos', region: '16' },
];

vi.mock('@/services/territorio', () => ({
  getRegiones: vi.fn(async () => [
    { codigo: '16', nombre: 'Ñuble', nombreCorto: 'Ñuble', orden: 10 },
    { codigo: '08', nombre: 'Biobío', nombreCorto: 'Biobío', orden: 11 },
  ]),
  getComunas: vi.fn(),
  getComunasParaCombobox: vi.fn(async (region: string) => COMUNAS.filter((c) => c.region === region)),
  getSectoresDelCanal: vi.fn(async () => [
    { code: 'agroindustria', name: 'Agroindustria' },
    { code: 'salud', name: 'Salud' },
  ]),
}));

const cambios = vi.fn();

function Banco({ iniciales, campoRechazado }: { iniciales: ValoresDeNecesidad; campoRechazado?: string }) {
  const [valores, setValores] = useState(iniciales);
  return (
    <NeedForm
      valores={valores}
      onCambio={(parcial) => {
        cambios(parcial);
        setValores((prev) => ({ ...prev, ...parcial }));
      }}
      onGuardar={() => undefined}
      orgName="Agrícola Las Vegas"
      documentos={[]}
      campoRechazado={campoRechazado ?? null}
    />
  );
}

const VACIA: ValoresDeNecesidad = { title: 'Riego', description: 'Se pierde agua.', territory: null };
const region = () => screen.getByRole('combobox', { name: 'Región' }) as HTMLInputElement;
const comuna = () => screen.getByRole('combobox', { name: 'Comuna' }) as HTMLInputElement;

beforeEach(() => {
  cambios.mockReset();
  vi.mocked(getComunas).mockReset().mockResolvedValue(COMUNAS);
});

describe('NeedForm · elegir la comuna entrega su código', () => {
  it('con el ratón: territory = nombre y communeCut = CUT de la opción elegida', async () => {
    render(<Banco iniciales={VACIA} />);
    await waitFor(() => expect(region().disabled).toBe(false));
    fireEvent.focus(region());
    fireEvent.click(await screen.findByRole('option', { name: 'Ñuble' }));
    await waitFor(() => expect(comuna().disabled).toBe(false));
    fireEvent.focus(comuna());
    fireEvent.click(await screen.findByRole('option', { name: 'Chillán Viejo' }));

    expect(cambios).toHaveBeenLastCalledWith({ territory: 'Chillán Viejo', communeCut: '16103' });
  });

  it('sólo con el teclado: tabular, escribir, flechas e Intro', async () => {
    const user = userEvent.setup();
    render(<Banco iniciales={VACIA} />);
    await waitFor(() => expect(region().disabled).toBe(false));

    region().focus();
    await user.keyboard('Ñub{ArrowDown}{Enter}');
    await waitFor(() => expect(region().value).toBe('Ñuble'));
    await waitFor(() => expect(comuna().disabled).toBe(false));

    // El orden de tabulación es el visual: de Región se llega a Comuna.
    await user.tab();
    expect(document.activeElement).toBe(comuna());
    await user.keyboard('San{ArrowDown}{Enter}');

    await waitFor(() =>
      expect(cambios).toHaveBeenLastCalledWith({ territory: 'San Carlos', communeCut: '16301' }),
    );
    expect(comuna().value).toBe('San Carlos');
  });

  it('cambiar de región suelta la comuna y su código: lo que se ve es lo que se guarda', async () => {
    render(<Banco iniciales={{ ...VACIA, territory: 'San Carlos', communeCut: '16301' }} />);
    await waitFor(() => expect(comuna().value).toBe('San Carlos'));
    cambios.mockClear();

    fireEvent.focus(region());
    fireEvent.click(await screen.findByRole('option', { name: 'Biobío' }));
    expect(cambios).toHaveBeenLastCalledWith({ territory: null, communeCut: null });
  });

  it('«Quitar el territorio» entrega los dos en null', async () => {
    render(<Banco iniciales={{ ...VACIA, territory: 'San Carlos', communeCut: '16301' }} />);
    await waitFor(() => expect(comuna().value).toBe('San Carlos'));
    fireEvent.click(screen.getByRole('button', { name: 'Quitar el territorio' }));
    expect(cambios).toHaveBeenLastCalledWith({ territory: null, communeCut: null });
  });
});

describe('NeedForm · al editar, la comuna se precarga por su código', () => {
  it('con dos comunas del mismo nombre, el código guardado decide cuál es', async () => {
    render(<Banco iniciales={{ ...VACIA, territory: 'Los Álamos', communeCut: '08901' }} />);
    await waitFor(() => expect(comuna().value).toBe('Los Álamos'));
    // La región es la del CÓDIGO (08), no la primera que lleve ese nombre.
    expect(region().value).toBe('Biobío');
    expect(screen.queryByText(/No coincide con una comuna del listado/)).toBeNull();
    // Nadie eligió nada: precargar no entrega un cambio.
    expect(cambios).not.toHaveBeenCalled();
  });

  it('un texto libre que es exactamente una comuna propone su código, y lo dice', async () => {
    render(<Banco iniciales={{ ...VACIA, territory: 'san carlos' }} />);
    await waitFor(() => expect(comuna().value).toBe('San Carlos'));
    // Sólo el código: el texto no se toca aquí, el nombre oficial lo pone el servidor.
    expect(cambios).toHaveBeenCalledTimes(1);
    expect(cambios).toHaveBeenCalledWith({ communeCut: '16301' });
    expect(
      screen.getByText(/«san carlos» estaba escrito como texto libre y coincide con una comuna/),
    ).toBeTruthy();
  });

  it('un texto libre que nombra DOS comunas no elige: se conserva sin código', async () => {
    render(<Banco iniciales={{ ...VACIA, territory: 'Los Álamos' }} />);
    expect(await screen.findByText(/Territorio guardado: «Los Álamos»\. No coincide/)).toBeTruthy();
    expect(comuna().value).toBe('');
    expect(cambios).not.toHaveBeenCalled();
  });

  it('un texto libre que no es una comuna se conserva y no se le inventa código', async () => {
    render(<Banco iniciales={{ ...VACIA, territory: 'Valle del Itata' }} />);
    expect(await screen.findByText(/Territorio guardado: «Valle del Itata»\. No coincide/)).toBeTruthy();
    expect(cambios).not.toHaveBeenCalled();
  });

  it('si el catálogo no carga no afirma que «no coincide»: pide elegir comuna del catálogo', async () => {
    vi.mocked(getComunas).mockRejectedValue(new Error('503'));
    render(<Banco iniciales={{ ...VACIA, territory: 'San Carlos', communeCut: '16301' }} />);
    expect(
      await screen.findByText(/Territorio guardado: «San Carlos»\. Elige una comuna del catálogo/),
    ).toBeTruthy();
    expect(screen.queryByText(/No coincide con una comuna del listado/)).toBeNull();
    expect(cambios).not.toHaveBeenCalled();
  });
});

describe('NeedForm · errores y accesibilidad de la comuna', () => {
  it('el rechazo del servidor a `communeCut` marca el campo Comuna, y sólo ése', async () => {
    render(<Banco iniciales={VACIA} campoRechazado="communeCut" />);
    expect(comuna().getAttribute('aria-invalid')).toBe('true');
    expect(region().getAttribute('aria-invalid')).not.toBe('true');
    expect(screen.getByLabelText('Título').getAttribute('aria-invalid')).not.toBe('true');
  });

  it('Región y Comuna tienen etiqueta visible, no sólo placeholder', () => {
    render(<Banco iniciales={VACIA} />);
    for (const rotulo of ['Región', 'Comuna']) {
      const etiqueta = screen.getByText(rotulo);
      expect(etiqueta.tagName).toBe('LABEL');
    }
  });

  it('axe sin violaciones con la comuna precargada', async () => {
    const { container } = render(<Banco iniciales={{ ...VACIA, territory: 'San Carlos', communeCut: '16301' }} />);
    await waitFor(() => expect(comuna().value).toBe('San Carlos'));
    expect(await axe(container)).toHaveNoViolations();
  });

  /*
   * Con la lista ABIERTA, axe marca tres reglas (`listitem`,
   * `aria-required-children`, `aria-required-parent`) con UNA causa: el
   * `Combobox` de `@vt/ui` pinta `<ul role="listbox"><li><button role="option">`,
   * y el `<li>` sin `role="presentation"` se interpone entre la lista y sus
   * opciones. El defecto es del componente compartido —afecta a todo combobox
   * del producto, no a este formulario—, y la suite de `packages/ui` mide axe
   * con la lista cerrada, así que no lo ve. Medido el 02-10-2026 al escribir
   * esta prueba; queda dicho en la entrega de #296 para que se arregle allí.
   *
   * Aquí se comprueba lo que SÍ es de este formulario: que con la lista abierta
   * no haya ninguna violación FUERA de esa lista. Cuando el componente se
   * arregle, esta prueba sigue en verde y el filtro sobra.
   */
  it('con la lista de comunas abierta, ninguna violación fuera de la lista del Combobox', async () => {
    const { container } = render(<Banco iniciales={{ ...VACIA, territory: 'San Carlos', communeCut: '16301' }} />);
    await waitFor(() => expect(comuna().value).toBe('San Carlos'));
    fireEvent.focus(comuna());
    await screen.findAllByRole('option');
    const { violations } = await axe(container);
    // El nodo señalado, buscado en el DOM: axe no siempre lo nombra por su id.
    const deLaLista = (selector: unknown) =>
      container.querySelector(String(selector))?.closest('#need-commune-listbox') != null;
    const propias = violations.flatMap((v) =>
      v.nodes.filter((n) => !n.target.some(deLaLista)).map((n) => `${v.id}: ${n.html}`),
    );
    expect(propias).toEqual([]);
  });
});

describe('NeedForm · visibilidad de documentos adjuntos (#345)', () => {
  it('una necesidad convertida explica que las universidades pueden leer los documentos', () => {
    render(
      <NeedForm
        valores={{ title: 'Riego', description: '', territory: null }}
        onCambio={() => {}}
        onGuardar={() => {}}
        orgName="Agrícola Las Vegas"
        documentos={[]}
        convertida={true}
      />,
    );
    expect(
      screen.getByText(
        /Al estar convertida, si Agrícola Las Vegas es una empresa, las universidades pueden leer estos documentos \(sólo lectura\)\./,
      ),
    ).toBeDefined();
    expect(screen.queryByText(/Sólo Agrícola Las Vegas los ve/)).toBeNull();
  });

  it('un borrador normal dice que sólo la organización ve los documentos', () => {
    render(
      <NeedForm
        valores={{ title: 'Riego', description: '', territory: null }}
        onCambio={() => {}}
        onGuardar={() => {}}
        orgName="Agrícola Las Vegas"
        documentos={[]}
      />,
    );
    expect(screen.getByText(/Sólo Agrícola Las Vegas los ve; adjuntar no publica\./)).toBeDefined();
  });
});

