/**
 * Registrar necesidad es el paso 1 del MISMO flujo que la ficha, con el mismo
 * formulario (`NeedForm`): mismos rótulos y mismos controles. Hasta el
 * 01-10-2026 crear y editar eran dos formularios distintos.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import userEvent from '@testing-library/user-event';
import NewNeedPage from './page';
import { createNeed } from '@/services/needs';
import { attachNeedDocument } from '@/services/documents';

expect.extend(toHaveNoViolations);

const push = vi.hoisted(() => vi.fn());
// `organizationKind` es el tipo de la organización que manda el servidor desde
// #333; `undefined` es un API anterior, que no lo manda.
const sesion = vi.hoisted(() => ({
  role: 'representante_empresarial',
  organizationKind: 'empresa' as string | undefined,
}));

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
        ...(sesion.organizationKind === undefined
          ? {}
          : { organizationKind: sesion.organizationKind }),
      },
      platformAdmin: false,
    },
  }),
}));

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
  sesion.role = 'representante_empresarial';
  sesion.organizationKind = 'empresa';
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
  it('tiene los mismos campos que la ficha, el cuestionario de empresa y dice quién puede verlo', async () => {
    const { container } = render(<NewNeedPage />);
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Paso 1 Cuenta la necesidad');
    const cajas = screen.getAllByRole('textbox').map((c) => c.id);
    expect(cajas[0]).toBe('need-title');
    expect(cajas.at(-1)).toBe('need-description');
    // #006 · Q4: el cuestionario es un bloque único antes del párrafo.
    expect(cajas).toHaveLength(2 + 7);
    expect(screen.getByLabelText('Qué produce o vende')).toBeTruthy();
    expect(screen.getByLabelText('Resultado que busca')).toBeTruthy();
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

describe('#006 · el cuestionario de empresa forma el borrador en palabras de ella', () => {
  function responder(respuestas: Record<string, string>) {
    for (const [label, texto] of Object.entries(respuestas)) {
      fireEvent.change(screen.getByLabelText(label), { target: { value: texto } });
    }
  }

  it('guardar sin asistencia crea la necesidad con el texto compuesto de sus respuestas', async () => {
    render(<NewNeedPage />);
    responder({
      'Qué produce o vende': 'Frutilla de temporada',
      'A quién vende hoy y a quién no llega': 'Sólo a mayoristas de Chillán',
      'Resultado que busca': 'Llegar al retail de Ñuble',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/needs/need-1'));
    expect(createNeed).toHaveBeenCalledWith({
      description:
        'Qué produce o vende: Frutilla de temporada\n\n' +
        'A quién vende hoy y a quién no llega: Sólo a mayoristas de Chillán\n\n' +
        'Resultado que busca: Llegar al retail de Ñuble',
    });
  });

  it('dos recorridos —un predio y una empresa grande— no terminan en el mismo párrafo (SC-001)', async () => {
    const { unmount } = render(<NewNeedPage />);
    responder({
      'Qué produce o vende': 'Un predio: dos hectáreas de hortalizas para la feria',
      'Resultado que busca': 'Vender la cosecha entera en la comuna',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/needs/need-1'));
    const delPredio = (vi.mocked(createNeed).mock.calls[0][0] as { description: string })
      .description;
    expect(delPredio).toContain('dos hectáreas');
    unmount();

    render(<NewNeedPage />);
    responder({
      'Qué produce o vende': 'Planta procesadora con tres líneas de envasado',
      'A quién vende hoy y a quién no llega': 'Exporto a tres países; no vendo en línea',
      'Resultado que busca': 'Abrir canal digital en un año',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/needs/need-1'));
    const deLaGrande = (vi.mocked(createNeed).mock.calls[1][0] as { description: string })
      .description;
    expect(deLaGrande).toContain('tres líneas');
    expect(deLaGrande).not.toBe(delPredio);
  });

  it('el API recibe sólo el texto: ni la estructura del cuestionario ni la organización', async () => {
    render(<NewNeedPage />);
    responder({ 'Qué produce o vende': 'Miel de ulmo' });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/needs/need-1'));
    const payload = vi.mocked(createNeed).mock.calls[0][0] as Record<string, unknown>;
    // VT-AI-PRIV-001 por construcción: el cuerpo del alta es title/description/
    // territorio; las respuestas ya se fundieron en el texto. (`createNeed`
    // recibe también `title`/`territory` con `undefined`, que el servicio no
    // envía; lo que aquí se comprueba es que no viaje nada más.)
    const claves = Object.entries(payload)
      .filter(([, valor]) => valor !== undefined)
      .map(([clave]) => clave)
      .sort();
    expect(claves).toEqual(['description']);
  });

  it('si sólo responde el cuestionario, no se pide confirmación de «Sin título» (#345)', async () => {
    render(<NewNeedPage />);
    responder({ 'Qué produce o vende': 'Miel de ulmo' });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(push).toHaveBeenCalledWith('/needs/need-1'));
    expect(createNeed).toHaveBeenCalledTimes(1);
  });
});

/**
 * #338 — una necesidad por guardado, por mucho que se insista.
 *
 * El `Button` en `loading` ya no es un `disabled` nativo (conserva el foco), y
 * el `disabled` nativo era lo único que impedía aquí el segundo envío: ningún
 * manejador volvía temprano. Dos caminos, los dos escriben (`POST /needs`):
 * el botón `type="submit"` del formulario y el de `onClick` de al lado.
 */
/*
 * #333. Con el rol de quien registra pero fuera de una empresa, esta ruta ya no
 * ofrece el formulario: el servidor respondería 403 al guardar. Dice qué pasó y
 * qué hacer, que es otra cosa que lo que se le dice a un gestor.
 */
describe('#333 · fuera de una empresa no se registra, tampoco con el rol de quien registra', () => {
  it.each(['universidad', 'operador', 'estado'])(
    'en una organización de tipo %s: sin formulario, con la explicación y la salida',
    (tipo) => {
      sesion.organizationKind = tipo;
      render(<NewNeedPage />);
      expect(screen.queryByLabelText('Título')).toBeNull();
      expect(screen.queryByRole('button', { name: /Guardar/ })).toBeNull();
      expect(screen.getByText(/Las necesidades las registra una empresa, y Agrícola Las Vegas no lo es/)).toBeTruthy();
      expect(screen.getByText(/cambia a ese contexto desde la barra superior/)).toBeTruthy();
      expect(createNeed).not.toHaveBeenCalled();
    },
  );

  it('si el API no manda el tipo de la organización (uno anterior a #333), tampoco se ofrece', () => {
    sesion.organizationKind = undefined;
    render(<NewNeedPage />);
    expect(screen.queryByLabelText('Título')).toBeNull();
    expect(screen.queryByRole('button', { name: /Guardar/ })).toBeNull();
    expect(createNeed).not.toHaveBeenCalled();
  });

  /*
   * «Tipo ausente» no es «tipo distinto» (QA, 07-10-2026). Sin el campo la
   * pantalla no sabe si la organización es una empresa —aquí lo ES—, así que no
   * puede afirmar «no lo es». Dice que no se pudo comprobar, y qué hacer.
   */
  it.each([undefined, '', 'fundacion'])(
    'con el tipo sin comprobar (%j) NO afirma que la organización no es una empresa',
    (tipo) => {
      sesion.organizationKind = tipo;
      render(<NewNeedPage />);
      expect(screen.getByText(/No se pudo comprobar el tipo de organización\. Recarga la página\./)).toBeTruthy();
      expect(screen.queryByText(/no lo es/)).toBeNull();
      expect(screen.queryByLabelText('Título')).toBeNull();
    },
  );

  it('a un gestor institucional se le sigue diciendo lo suyo, no lo de la empresa', () => {
    sesion.role = 'gestor_institucional';
    sesion.organizationKind = 'universidad';
    render(<NewNeedPage />);
    expect(screen.getByText(/las registra un representante empresarial/)).toBeTruthy();
    expect(screen.queryByText(/no lo es/)).toBeNull();
  });
});

describe('#338 · guardar no crea dos necesidades', () => {
  function pendiente() {
    let soltar!: (v: unknown) => void;
    const promesa = new Promise((r) => (soltar = r));
    return { promesa, soltar };
  }

  it('«Guardar borrador» (submit en un <form>): doble clic, Enter y Espacio, Enter repetido desde el campo y envío directo crean UNA', async () => {
    const { promesa, soltar } = pendiente();
    vi.mocked(createNeed).mockReturnValue(promesa as never);
    await rellenar();
    const user = userEvent.setup();
    const boton = screen.getByRole('button', { name: 'Guardar borrador' });

    await user.click(boton);
    expect(createNeed).toHaveBeenCalledTimes(1);
    // Guardando: ocupado, sin `disabled` nativo y con el foco donde estaba.
    expect(boton.getAttribute('aria-busy')).toBe('true');
    expect(boton.getAttribute('aria-disabled')).toBe('true');
    expect((boton as HTMLButtonElement).disabled).toBe(false);
    expect(document.activeElement).toBe(boton);

    await user.click(boton);
    await user.dblClick(boton);
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    // El envío implícito: Enter desde un campo, repetido.
    await user.click(screen.getByLabelText('Título'));
    await user.keyboard('{Enter}{Enter}');
    // Y un envío que no pasa por el botón: lo para el formulario, no el botón.
    fireEvent.submit(boton.closest('form')!);
    fireEvent.submit(boton.closest('form')!);
    expect(createNeed).toHaveBeenCalledTimes(1);

    soltar({ id: 'need-1' });
    await waitFor(() => expect(push).toHaveBeenCalledWith('/needs/need-1'));
    expect(createNeed).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('«Guardar y revisar con el asistente» (onClick, fuera del envío): pulsar de más crea UNA, y «Guardar borrador» mientras tanto tampoco crea otra', async () => {
    const { promesa, soltar } = pendiente();
    vi.mocked(createNeed).mockReturnValue(promesa as never);
    await rellenar();
    const user = userEvent.setup();
    const conAsistente = screen.getByRole('button', { name: 'Guardar y revisar con el asistente' });

    await user.click(conAsistente);
    expect(createNeed).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(conAsistente);
    expect((conAsistente as HTMLButtonElement).disabled).toBe(false);

    await user.click(conAsistente);
    await user.dblClick(conAsistente);
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(createNeed).toHaveBeenCalledTimes(1);

    // El otro botón del mismo guardado, y el Enter desde un campo.
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await user.click(screen.getByLabelText('Título'));
    await user.keyboard('{Enter}');
    expect(createNeed).toHaveBeenCalledTimes(1);

    soltar({ id: 'need-1' });
    await waitFor(() => expect(push).toHaveBeenCalledWith('/needs/need-1?asistente=1'));
    expect(createNeed).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledTimes(1);
  });
});

describe('#345 · guardar borrador con todo vacío avisa antes de crear «Sin título»', () => {
  it('al pulsar «Guardar borrador» con el formulario vacío, no crea y muestra el diálogo de confirmación', async () => {
    const { container } = render(<NewNeedPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));

    expect(createNeed).not.toHaveBeenCalled();

    const dialogo = await screen.findByRole('dialog');
    expect(dialogo).toBeDefined();
    expect(screen.getByText('¿Guardar borrador sin contenido?')).toBeDefined();
    expect(screen.getByText(/El formulario está completamente vacío/)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Guardar como «Sin título»' })).toBeDefined();

    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole('button', { name: 'Volver a editar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(createNeed).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByLabelText('Título'));
  });

  it('al confirmar en el diálogo, crea el borrador «Sin título» y navega a la ficha', async () => {
    render(<NewNeedPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));

    const confirmar = await screen.findByRole('button', { name: 'Guardar como «Sin título»' });
    fireEvent.click(confirmar);

    await waitFor(() => expect(push).toHaveBeenCalledWith('/needs/need-1'));
    expect(createNeed).toHaveBeenCalledTimes(1);
  });

  it('al pulsar «Guardar y revisar con el asistente» con todo vacío, pide confirmación y al confirmar navega con asistente=1', async () => {
    render(<NewNeedPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y revisar con el asistente' }));

    expect(createNeed).not.toHaveBeenCalled();
    expect(await screen.findByRole('dialog')).toBeDefined();

    const confirmar = screen.getByRole('button', { name: 'Guardar como «Sin título»' });
    fireEvent.click(confirmar);

    await waitFor(() => expect(push).toHaveBeenCalledWith('/needs/need-1?asistente=1'));
    expect(createNeed).toHaveBeenCalledTimes(1);
  });

  it('si el título tiene texto, guarda directamente sin diálogo', async () => {
    render(<NewNeedPage />);
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Nueva necesidad' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(push).toHaveBeenCalledWith('/needs/need-1'));
    expect(createNeed).toHaveBeenCalledWith({
      title: 'Nueva necesidad',
    });
  });
});
