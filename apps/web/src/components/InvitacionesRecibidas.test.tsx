/**
 * `InvitacionesRecibidas`, a solas — 0089, #343.
 *
 * La ficha (`challenges/[id]/page.invitada.test.tsx`) mide qué pasa DESPUÉS de
 * responder: releer, explicar que ya no se lee. Aquí se mide el componente sin
 * la ficha alrededor, que es lo que pide la definición de terminado: `axe` sin
 * violaciones en cada estado y un recorrido completo por teclado, sin ratón.
 *
 * `onResponder` es un doble: lo que devuelve es lo que el componente tiene que
 * pintar junto a los botones.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import type { ReceivedInvitation } from '@/services/challenges';
import { InvitacionesRecibidas, type ResultadoDeResponder } from './InvitacionesRecibidas';

expect.extend(toHaveNoViolations);

const invitacion = (over: Partial<ReceivedInvitation> = {}): ReceivedInvitation => ({
  id: 'inv-1',
  status: 'enviada',
  message: 'Nos interesa su laboratorio de poscosecha.',
  sentAt: '2026-10-01T15:00:00.000Z',
  expiresAt: '2026-10-20T15:00:00.000Z',
  respondedAt: null,
  responseNote: null,
  capabilityId: 'cap-9',
  capabilityTitle: 'Laboratorio de poscosecha',
  ...over,
});

type Responder = (
  _invitacion: ReceivedInvitation,
  _respuesta: 'aceptada' | 'rechazada',
  _nota: string | undefined,
) => Promise<ResultadoDeResponder>;

const onResponder = vi.fn<Responder>();

function montar(invitaciones: ReceivedInvitation[] = [invitacion()]) {
  return render(
    <InvitacionesRecibidas
      invitaciones={invitaciones}
      tituloDelDesafio="Pérdidas de agua en canales de riego"
      invita="Agrícola Las Vegas Ltda."
      organizacion="Universidad de Ñuble"
      onResponder={onResponder}
    />,
  );
}

beforeEach(() => {
  // jsdom no implementa `<dialog>`. El apaño pone `open` y lleva el foco al
  // primer botón; no emula la vuelta del foco ni el fondo inerte, que sólo ve
  // un navegador (`e2e/dialogo.spec.ts`).
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
    this.querySelector<HTMLElement>('button')?.focus();
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
  onResponder.mockReset().mockResolvedValue({});
});

const nota = () => screen.getByLabelText(/^Nota \(opcional\)/) as HTMLTextAreaElement;
const aceptar = () => screen.getByRole('button', { name: 'Aceptar la invitación' });
const rechazar = () => screen.getByRole('button', { name: 'Rechazar…' });

describe('InvitacionesRecibidas · qué pinta', () => {
  it('una invitación por responder: estado en palabra, capacidad, plazo, mensaje y los dos botones', () => {
    montar();
    const s = screen.getByRole('region', { name: 'La invitación de tu organización' });
    expect(within(s).getByText('Por responder')).toBeDefined();
    // El rótulo dice qué es el dato: una capacidad de la propia organización.
    expect(within(s).getByText('Capacidad por la que te invitan').tagName).toBe('DT');
    expect(within(s).queryByText('Te invitan por')).toBeNull();
    expect(within(s).getByText('Laboratorio de poscosecha')).toBeDefined();
    expect(within(s).getByText('Nos interesa su laboratorio de poscosecha.')).toBeDefined();
    expect(within(s).getByText('Se puede responder hasta')).toBeDefined();
    // Dos fechas, cada una con su valor de máquina.
    const fechas = [...s.querySelectorAll('time')].map((t) => t.getAttribute('datetime'));
    expect(fechas).toEqual(['2026-10-20T15:00:00.000Z', '2026-10-01T15:00:00.000Z']);
    expect(aceptar()).toBeDefined();
    expect(rechazar()).toBeDefined();
  });

  /*
   * Guardar ≠ publicar. La nota que la invitada escribe al responder queda en
   * una fila de quien invita. Hasta I-19 (#357) salía además en la descarga de
   * los datos de esa organización, y el texto lo decía (Q-1 del CONTRA). Desde
   * I-19 ya no sale ahí (`inventario-organizacion.ts`), y ninguna pantalla de
   * quien invita la muestra: hoy la lee sólo la organización invitada, y el
   * texto dice eso, sin prometer lo que la otra parte no recibe.
   */
  describe('junto al campo de la nota se dice quién la leerá (I-19)', () => {
    const explicacion = () => screen.getByText('Quién leerá la nota:').parentElement!;
    const dicho = () => (explicacion().textContent ?? '').replace(/\s+/g, ' ');

    it('la respuesta primero: la leen las personas de la propia organización', () => {
      montar();
      expect(dicho()).toMatch(/^Quién leerá la nota: las personas de Universidad de Ñuble\./);
    });

    it('dice que la organización que invitó todavía no la lee, ni en pantalla ni en su descarga, y qué hacer', () => {
      montar();
      expect(dicho()).toContain(
        'Agrícola Las Vegas Ltda., que te invitó, todavía no: la nota queda guardada con la invitación, pero ninguna pantalla suya la muestra y no sale en la descarga de los datos de su organización.',
      );
      expect(dicho()).toContain('Si necesitas que la lea, escríbele también por otro medio.');
    });

    it('no promete que la otra organización la lea en su descarga (lo que decía hasta I-19)', () => {
      montar();
      expect(dicho()).not.toMatch(/sale en la descarga de los datos de Agrícola|la verá|Nota para/);
    });

    it('el campo la lleva como descripción (`aria-describedby`), y está a la vista', () => {
      montar();
      const ids = (nota().getAttribute('aria-describedby') ?? '').split(/\s+/);
      expect(explicacion().id).not.toBe('');
      expect(ids).toContain(explicacion().id);
      expect(explicacion().hasAttribute('hidden')).toBe(false);
    });

    it('con dos invitaciones, cada campo apunta a SU explicación', () => {
      montar([invitacion(), invitacion({ id: 'inv-2', capabilityTitle: 'Planta piloto' })]);
      const campos = screen.getAllByLabelText(/^Nota \(opcional\)/);
      const explicaciones = screen.getAllByText('Quién leerá la nota:').map((e) => e.parentElement!.id);
      expect(new Set(explicaciones).size).toBe(2);
      campos.forEach((campo, i) =>
        expect((campo.getAttribute('aria-describedby') ?? '').split(/\s+/)).toContain(explicaciones[i]),
      );
    });
  });

  /*
   * H-02 (#343). Vence a las 22:30 de Chile, que en UTC es la 01:30 del día
   * siguiente. La ficha dice el día de Chile —el mismo que la bandeja y el
   * listado— y, mientras se puede responder, la hora y de dónde es.
   */
  it('el plazo, mientras se puede responder: día y hora de Chile, y el ISO sólo en dateTime', () => {
    montar([invitacion({ expiresAt: '2026-10-21T01:30:00.000Z' })]);
    const plazo = screen.getByText('Se puede responder hasta').parentElement!;
    expect(plazo.querySelector('dd')!.textContent).toBe('20 de octubre de 2026, 22:30 (hora de Chile)');
    const hora = plazo.querySelector('time')!;
    expect(hora.textContent).toBe('20 de octubre de 2026, 22:30');
    expect(hora.getAttribute('datetime')).toBe('2026-10-21T01:30:00.000Z');
    // Ni el día UTC ni la fecha de máquina en el texto.
    expect(plazo.textContent).not.toMatch(/21 de octubre|\d{4}-\d{2}-\d{2}/);
  });

  it('las fechas de constancia llevan el día, sin hora: cuándo se envió, y el plazo ya respondido', () => {
    montar([
      invitacion({
        status: 'aceptada',
        sentAt: '2026-10-07T02:10:00.000Z', // 23:10 del 6 en Chile
        expiresAt: '2026-10-21T01:30:00.000Z',
        respondedAt: '2026-10-09T01:00:00.000Z', // 22:00 del 8 en Chile
      }),
    ]);
    const dato = (rotulo: string) => screen.getByText(rotulo).parentElement!.querySelector('dd')!.textContent;
    expect(dato('Enviada')).toBe('6 de octubre de 2026');
    expect(dato('El plazo para responder era')).toBe('20 de octubre de 2026');
    expect(dato('Respuesta registrada')).toBe('8 de octubre de 2026');
  });

  it('sin mensaje ni título de capacidad lo dice, no deja el dato en blanco', () => {
    montar([invitacion({ message: '   ', capabilityTitle: null })]);
    expect(screen.getByText('No escribió ningún mensaje.')).toBeDefined();
    expect(screen.getByText('Una capacidad de tu organización (sin título)')).toBeDefined();
  });

  it('una fecha que no se puede leer se pinta tal cual, no como «Invalid Date»', () => {
    montar([invitacion({ expiresAt: 'sin-fecha' })]);
    expect(screen.getByText('sin-fecha')).toBeDefined();
    expect(screen.queryByText(/Invalid Date/)).toBeNull();
  });

  it('aceptada: sin campo ni botones, con cuándo se respondió y la nota', () => {
    montar([
      invitacion({
        status: 'aceptada',
        respondedAt: '2026-10-05T12:00:00.000Z',
        responseNote: 'Contamos con equipo disponible.',
      }),
    ]);
    expect(screen.getByText('Aceptada')).toBeDefined();
    expect(screen.getByText('El plazo para responder era')).toBeDefined();
    expect(screen.getByText('Contamos con equipo disponible.')).toBeDefined();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(/No queda nada que responder aquí/)).toBeDefined();
  });

  it('aceptada sin nota lo dice', () => {
    montar([invitacion({ status: 'aceptada', respondedAt: '2026-10-05T12:00:00.000Z' })]);
    expect(screen.getByText('La respuesta se registró sin nota.')).toBeDefined();
  });

  /*
   * C-3 del CONTRA (13-10-2026). Hay dos manos sobre la invitación: la invitada
   * responde desde esta ficha y la organización que invita conserva su ruta
   * para anotar la respuesta que le dieron. Lo que figura como aceptado pudo
   * escribirlo cualquiera de las dos, y la nota también. La pantalla decía
   * «Universidad de Ñuble aceptó esta invitación» y «Nota de tu organización»:
   * le atribuía a la invitada un compromiso que quizá no tomó.
   *
   * Desde el 13-10 (concilio, P8) el API dice de qué lado vino: `respondedBy`.
   * Estas pruebas son las del caso en que ese dato NO LLEGA —un API anterior,
   * que es lo que hay en producción mientras la web se despliega antes que él,
   * o un código que esta web no conoce—: entonces no se sabe, y la pantalla
   * calla en vez de suponer. Con el dato, las del bloque de más abajo.
   */
  describe('aceptada y SIN `respondedBy`: no dice quién respondió ni de quién es la nota (C-3)', () => {
    const aceptadaConNota = () =>
      montar([
        invitacion({
          status: 'aceptada',
          respondedAt: '2026-10-05T12:00:00.000Z',
          responseNote: 'Contamos con equipo disponible.',
        }),
      ]);
    const dicho = () =>
      (screen.getByRole('region', { name: 'La invitación de tu organización' }).textContent ?? '').replace(
        /\s+/g,
        ' ',
      );

    it('dice lo que consta: figura como aceptada, cuándo se registró y qué nota lleva', () => {
      aceptadaConNota();
      expect(dicho()).toContain('Figura como aceptada, y Agrícola Las Vegas Ltda. lo ve así en su desafío.');
      expect(screen.getByText('Respuesta registrada')).toBeDefined();
      expect(screen.getByText('Nota registrada con la respuesta')).toBeDefined();
      expect(screen.getByText('Contamos con equipo disponible.')).toBeDefined();
    });

    it('no afirma que la aceptó la organización invitada, ni nadie', () => {
      aceptadaConNota();
      // Ni la organización como sujeto de «aceptó»/«respondió», ni la segunda persona.
      expect(dicho()).not.toMatch(/Universidad de Ñuble (aceptó|respondió|la aceptó)/);
      expect(dicho()).not.toMatch(/tu organización (aceptó|respondió|la aceptó)/i);
      expect(dicho()).not.toMatch(/\b(aceptaste|respondiste|aceptamos)\b/i);
      // Tampoco se le atribuye a quien invita.
      expect(dicho()).not.toMatch(/Agrícola Las Vegas Ltda\. (aceptó|respondió|registró)/);
    });

    it('no dice de quién es la nota', () => {
      aceptadaConNota();
      expect(dicho()).not.toMatch(/Nota de (tu organización|Universidad de Ñuble|Agrícola)/);
      expect(dicho()).not.toMatch(/(tu|su) nota/i);
    });

    it('dice con quién aclararlo si la organización no la respondió', () => {
      aceptadaConNota();
      expect(dicho()).toContain(
        'si tu organización no la respondió, consúltalo con Agrícola Las Vegas Ltda.',
      );
      // El nombre ya termina en punto: no se duplica.
      expect(dicho()).not.toContain('Ltda..');
    });

    it('tampoco con un código que esta web no conoce: no lo toma por ninguno de los dos lados', () => {
      montar([
        invitacion({ status: 'aceptada', respondedAt: '2026-10-05T12:00:00.000Z', respondedBy: 'quien_invita' as never }),
      ]);
      expect(dicho()).toContain('Figura como aceptada, y Agrícola Las Vegas Ltda. lo ve así en su desafío.');
      expect(screen.queryByText('Quién respondió')).toBeNull();
      expect(dicho()).not.toMatch(/quien_invita/);
    });
  });

  /*
   * ATRIBUCIÓN (concilio del 13-10-2026, P8; #343). La invitación guarda de qué
   * LADO vino la respuesta, y el API se lo dice a las dos partes
   * (`respondedBy`: invited | inviter). Para la invitada el caso que importa es
   * `inviter`: su invitación figura aceptada sin que nadie de su organización
   * la haya aceptado en la plataforma. La pantalla lo dice con palabras —no con
   * un color— y sin nombrar a ninguna persona, que no viaja por el API.
   */
  describe('de qué lado vino la respuesta (P8)', () => {
    const aceptada = (respondedBy: 'invited' | 'inviter' | null, nota: string | null = null) =>
      montar([
        invitacion({ status: 'aceptada', respondedAt: '2026-10-05T12:00:00.000Z', responseNote: nota, respondedBy }),
      ]);
    const region = () => screen.getByRole('region', { name: 'La invitación de tu organización' });
    const dicho = () => (region().textContent ?? '').replace(/\s+/g, ' ');
    const dato = (rotulo: string) =>
      (within(region()).getByText(rotulo).parentElement!.querySelector('dd')!.textContent ?? '').replace(/\s+/g, ' ');

    describe('la registró QUIEN INVITA (`inviter`): figura aceptada sin que la invitada respondiera', () => {
      it('lo dice de frente: no la aceptó nadie de la organización, la registró quien invita', () => {
        aceptada('inviter');
        expect(dicho()).toContain(
          'Figura como aceptada, pero no la aceptó nadie de Universidad de Ñuble: la respuesta la registró quien invita.',
        );
        expect(dato('Quién respondió')).toBe('Quien invita, no tu organización');
      });

      it('dice qué hacer, y con quién: no deja a la organización sin salida', () => {
        aceptada('inviter');
        expect(dicho()).toContain('Si no era lo acordado, consúltalo con Agrícola Las Vegas Ltda.');
        expect(dicho()).not.toContain('Ltda..');
        expect(dicho()).toContain('Sigues leyendo el desafío mientras esté publicado.');
      });

      it('NO le atribuye la aceptación a la organización invitada', () => {
        aceptada('inviter');
        expect(dicho()).not.toMatch(/La aceptó (tu organización|Universidad de Ñuble)/);
        expect(dicho()).not.toMatch(/(tu organización|Universidad de Ñuble) (aceptó|la aceptó|respondió)/);
        expect(dicho()).not.toMatch(/\b(aceptaste|respondiste)\b/i);
      });

      it('la nota es de quien la registró, y se dice así', () => {
        aceptada('inviter', 'Lo acordamos por teléfono el viernes.');
        expect(dato('Nota que dejó quien invita')).toBe('Lo acordamos por teléfono el viernes.');
        expect(within(region()).queryByText('Nota de tu organización')).toBeNull();
      });

      it('se dice con TEXTO: el aviso lleva su rótulo escrito, no sólo otro fondo', () => {
        aceptada('inviter');
        const aviso = within(region()).getByText('Respuesta registrada por quien invita.');
        expect(aviso.tagName).toBe('STRONG');
        // El estado sigue siendo «Aceptada»: lo que cambia es que se explica.
        expect(within(region()).getByText('Aceptada')).toBeDefined();
      });

      it('no ofrece responder ni ninguna acción nueva: la pantalla no decide lo que sigue abierto', () => {
        aceptada('inviter');
        expect(screen.queryByRole('button')).toBeNull();
        expect(screen.queryByRole('textbox')).toBeNull();
        expect(screen.queryByRole('link')).toBeNull();
      });
    });

    describe('la respondió la INVITADA (`invited`)', () => {
      it('lo dice: la aceptó su organización, y quien invita lo ve', () => {
        aceptada('invited');
        expect(dicho()).toContain(
          'La aceptó Universidad de Ñuble, y Agrícola Las Vegas Ltda. lo ve así en su desafío.',
        );
        expect(dato('Quién respondió')).toBe('Tu organización');
        expect(dicho()).toContain('No queda nada que responder aquí.');
      });

      it('la nota es de su organización', () => {
        aceptada('invited', 'Contamos con equipo disponible.');
        expect(dato('Nota de tu organización')).toBe('Contamos con equipo disponible.');
      });

      it('no menciona a quien invita como autor de la respuesta, ni pide consultarle', () => {
        aceptada('invited');
        expect(dicho()).not.toMatch(/registró quien invita|Quien invita, no tu organización/);
        expect(dicho()).not.toMatch(/consúltalo/);
      });
    });

    it('en ningún caso se nombra a una persona: sólo organizaciones y lados', () => {
      for (const lado of ['invited', 'inviter'] as const) {
        const vista = aceptada(lado, 'Nota.');
        // Lo que el contrato podría traer de una persona si un día viajara.
        expect(dicho()).not.toMatch(/María|Rodrigo|Fuentes|Pérez|@|identidad|usuario|persona que/i);
        vista.unmount();
      }
    });

    it('PENDIENTE (`respondedBy: null`): no se dice nada de quién respondió', () => {
      montar([invitacion({ respondedBy: null })]);
      expect(within(region()).queryByText('Quién respondió')).toBeNull();
      expect(dicho()).not.toMatch(/registró quien invita|La aceptó|Figura como/);
      // Y se sigue pudiendo responder.
      expect(aceptar()).toBeDefined();
      expect(rechazar()).toBeDefined();
    });

    it('una rechazada que llegara de un servidor más nuevo también dice de qué lado vino', () => {
      montar([invitacion({ status: 'rechazada' as never, respondedAt: '2026-10-05T12:00:00.000Z', respondedBy: 'inviter' })]);
      expect(dicho()).toContain('Figura como rechazada: la registró quien invita, no tu organización.');
      expect(dicho()).toContain('Esta invitación ya no admite respuesta.');
      expect(screen.queryByRole('button')).toBeNull();
    });

    it('axe sin violaciones con la respuesta registrada por quien invita', async () => {
      const { container } = aceptada('inviter', 'Lo acordamos por teléfono.');
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  it('varias: el encabezado va en plural y cada una tiene su campo, con ids distintos', () => {
    montar([invitacion(), invitacion({ id: 'inv-2', capabilityTitle: 'Planta piloto' })]);
    const s = screen.getByRole('region', { name: 'Las invitaciones de tu organización' });
    expect(within(s).getAllByRole('listitem')).toHaveLength(2);
    const campos = screen.getAllByLabelText(/^Nota \(opcional\)/);
    expect(campos).toHaveLength(2);
    expect(campos[0]!.id).not.toBe(campos[1]!.id);
  });

  /*
   * H-04 de ui-ux (#343). Un estado que la web no conoce —el contrato sólo
   * entrega dos— no se pinta con su código en la insignia, y no ofrece
   * responder: sólo se responde lo que viene `enviada`.
   */
  it('un estado que la web no conoce: «Estado no reconocido», sin su código y sin botones', () => {
    montar([invitacion({ status: 'retirada' as never })]);
    const s = screen.getByRole('region', { name: 'La invitación de tu organización' });
    expect(within(s).getByText('Estado no reconocido')).toBeDefined();
    expect(s.textContent).not.toMatch(/retirada/);
    expect(within(s).getByText('Esta invitación ya no admite respuesta.')).toBeDefined();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    // Y no se le llama «aceptada» por descarte.
    expect(s.textContent).not.toMatch(/Figura como aceptada/);
  });

  it('sin ninguna —no debería ocurrir— lo dice y no ofrece nada', () => {
    montar([]);
    const s = screen.getByRole('region', { name: 'La invitación de tu organización' });
    expect(s.textContent).toMatch(/no envió ninguna invitación vigente/);
    expect(s.textContent).toMatch(/consulta a Agrícola Las Vegas Ltda\./);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('InvitacionesRecibidas · responder', () => {
  it('aceptar es un clic: manda la invitación, la respuesta y la nota sin los espacios de los bordes', async () => {
    const user = userEvent.setup();
    montar();
    await user.type(nota(), '  Podemos partir en noviembre.  ');
    await user.click(aceptar());

    expect(onResponder).toHaveBeenCalledTimes(1);
    const [inv, respuesta, texto] = onResponder.mock.calls[0]!;
    expect(inv.id).toBe('inv-1');
    expect(respuesta).toBe('aceptada');
    expect(texto).toBe('Podemos partir en noviembre.');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('una nota sólo de espacios no viaja como cadena vacía', async () => {
    const user = userEvent.setup();
    montar();
    await user.type(nota(), '    ');
    await user.click(aceptar());
    expect(onResponder.mock.calls[0]![2]).toBeUndefined();
  });

  it('mientras se envía: la nota en sólo lectura, «Aceptar» ocupado y «Rechazar…» deshabilitado', async () => {
    const user = userEvent.setup();
    let soltar: (_r: ResultadoDeResponder) => void = () => {};
    onResponder.mockReturnValue(
      new Promise((resolver) => {
        soltar = resolver;
      }),
    );
    montar();
    await user.click(aceptar());

    expect(nota().readOnly).toBe(true);
    expect(aceptar().getAttribute('aria-busy')).toBe('true');
    expect((rechazar() as HTMLButtonElement).disabled).toBe(true);
    // Un segundo clic, y otro con el teclado, no envían otra vez.
    await user.click(aceptar());
    aceptar().focus();
    await user.keyboard('{Enter}');
    expect(onResponder).toHaveBeenCalledTimes(1);

    soltar({});
    await waitFor(() => expect(nota().readOnly).toBe(false));
  });

  it('si no se registró: el error con el foco, como alerta, y lo escrito sigue ahí', async () => {
    const user = userEvent.setup();
    onResponder.mockResolvedValue({ error: 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.' });
    montar();
    await user.type(nota(), 'Podemos.');
    await user.click(aceptar());

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toBe('No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.');
    await waitFor(() => expect(document.activeElement).toBe(alerta));
    expect(nota().value).toBe('Podemos.');
    // Y se puede volver a intentar: los botones siguen ahí y sueltos.
    expect(aceptar().hasAttribute('aria-busy')).toBe(false);
    expect((rechazar() as HTMLButtonElement).disabled).toBe(false);
  });

  it('si salió bien: el aviso con el foco, como estado, y la nota se vacía', async () => {
    const user = userEvent.setup();
    onResponder.mockResolvedValue({ aviso: 'Invitación aceptada.' });
    montar();
    await user.type(nota(), 'Podemos.');
    await user.click(aceptar());

    const aviso = await screen.findByRole('status');
    expect(aviso.textContent).toBe('Invitación aceptada.');
    await waitFor(() => expect(document.activeElement).toBe(aviso));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(nota().value).toBe('');
  });

  it('un error nuevo sustituye al aviso anterior: no conviven dos mensajes', async () => {
    const user = userEvent.setup();
    onResponder.mockResolvedValueOnce({ error: 'Falló.' }).mockResolvedValueOnce({ aviso: 'Hecho.' });
    montar();
    await user.click(aceptar());
    await screen.findByRole('alert');
    await user.click(aceptar());
    expect((await screen.findByRole('status')).textContent).toBe('Hecho.');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('rechazar no envía: abre la confirmación; confirmar sí, y con la nota', async () => {
    const user = userEvent.setup();
    montar();
    await user.type(nota(), 'Sin capacidad este semestre.');
    await user.click(rechazar());
    expect(onResponder).not.toHaveBeenCalled();

    const dialogo = await screen.findByRole('dialog');
    expect(dialogo.textContent).toMatch(/Agrícola Las Vegas Ltda\. no leerá la nota que escribiste/);
    await user.click(within(dialogo).getByRole('button', { name: 'Sí, rechazar la invitación' }));

    expect(onResponder).toHaveBeenCalledTimes(1);
    expect(onResponder.mock.calls[0]![1]).toBe('rechazada');
    expect(onResponder.mock.calls[0]![2]).toBe('Sin capacidad este semestre.');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('con dos invitaciones, responder una no toca la otra', async () => {
    const user = userEvent.setup();
    montar([invitacion(), invitacion({ id: 'inv-2', capabilityTitle: 'Planta piloto' })]);
    const [primera, segunda] = screen.getAllByRole('listitem');
    await user.type(within(segunda!).getByLabelText(/^Nota \(opcional\)/), 'Sólo la segunda.');
    await user.click(within(segunda!).getByRole('button', { name: 'Aceptar la invitación' }));

    expect(onResponder).toHaveBeenCalledTimes(1);
    expect(onResponder.mock.calls[0]![0].id).toBe('inv-2');
    expect((within(primera!).getByLabelText(/^Nota \(opcional\)/) as HTMLTextAreaElement).value).toBe('');
  });
});

describe('InvitacionesRecibidas · recorrido por teclado, sin ratón', () => {
  it('Tab sigue el orden visual: nota → «Aceptar» → «Rechazar…»', async () => {
    const user = userEvent.setup();
    montar();
    await user.tab();
    expect(document.activeElement).toBe(nota());
    await user.tab();
    expect(document.activeElement).toBe(aceptar());
    await user.tab();
    expect(document.activeElement).toBe(rechazar());
    // Y de vuelta.
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(aceptar());
  });

  it('Intro en la nota no responde por nadie: añade un renglón', async () => {
    const user = userEvent.setup();
    montar();
    await user.tab();
    await user.keyboard('Primera{Enter}Segunda');
    expect(nota().value).toBe('Primera\nSegunda');
    expect(onResponder).not.toHaveBeenCalled();
  });

  it('aceptar entero con el teclado: escribir, Tab e Intro; el foco acaba en lo que pasó', async () => {
    const user = userEvent.setup();
    onResponder.mockResolvedValue({ aviso: 'Invitación aceptada.' });
    montar();
    await user.tab();
    await user.keyboard('Podemos.');
    await user.tab();
    await user.keyboard('{Enter}');

    expect(onResponder).toHaveBeenCalledTimes(1);
    expect(onResponder.mock.calls[0]![1]).toBe('aceptada');
    const aviso = await screen.findByRole('status');
    await waitFor(() => expect(document.activeElement).toBe(aviso));
  });

  it('«Aceptar» también se activa con Espacio', async () => {
    const user = userEvent.setup();
    montar();
    aceptar().focus();
    await user.keyboard(' ');
    expect(onResponder).toHaveBeenCalledTimes(1);
  });

  it('rechazar entero con el teclado: Espacio abre, el foco entra en «Cancelar», Tab e Intro confirman', async () => {
    const user = userEvent.setup();
    montar();
    await user.tab();
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(rechazar());
    await user.keyboard(' ');

    const dialogo = await screen.findByRole('dialog');
    const cancelar = within(dialogo).getByRole('button', { name: 'Cancelar' });
    const confirmar = within(dialogo).getByRole('button', { name: 'Sí, rechazar la invitación' });
    // Entra por lo que no hace daño.
    expect(document.activeElement).toBe(cancelar);
    expect(onResponder).not.toHaveBeenCalled();

    await user.tab();
    expect(document.activeElement).toBe(confirmar);
    await user.keyboard('{Enter}');
    expect(onResponder).toHaveBeenCalledTimes(1);
    expect(onResponder.mock.calls[0]![1]).toBe('rechazada');
  });

  it('arrepentirse con el teclado: Intro en «Cancelar» no envía y el foco vuelve a «Rechazar…»', async () => {
    const user = userEvent.setup();
    montar();
    rechazar().focus();
    await user.keyboard('{Enter}');
    const dialogo = await screen.findByRole('dialog');
    expect(document.activeElement).toBe(within(dialogo).getByRole('button', { name: 'Cancelar' }));

    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onResponder).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(rechazar());
  });

  it('Escape —la petición de cierre del navegador— cancela sin enviar y devuelve el foco', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(rechazar());
    const dialogo = await screen.findByRole('dialog');
    // jsdom no convierte Escape en `cancel`; un navegador sí. Se entrega el
    // evento que el navegador entregaría.
    fireEvent(dialogo, new Event('cancel', { cancelable: true }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onResponder).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(rechazar());
  });
});

/*
 * Un análisis de axe por prueba, no varios encadenados: con la máquina cargada
 * cada análisis se multiplica (medido el 13-10-2026 con la CPU al 87 %), y
 * separados cada uno tiene su margen entero frente al límite de 15 s.
 */
describe('InvitacionesRecibidas · axe', () => {
  it('sin violaciones por responder', async () => {
    expect(await axe(montar().container)).toHaveNoViolations();
  });

  it('sin violaciones con un error a la vista', async () => {
    const user = userEvent.setup();
    onResponder.mockResolvedValueOnce({ error: 'No se pudo enviar la respuesta. Inténtalo de nuevo.' });
    const { container } = montar();
    await user.click(aceptar());
    await screen.findByRole('alert');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('sin violaciones con la confirmación del rechazo abierta', async () => {
    const user = userEvent.setup();
    const { container } = montar();
    await user.click(rechazar());
    await screen.findByRole('dialog');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('sin violaciones con el aviso de que salió bien a la vista', async () => {
    const user = userEvent.setup();
    onResponder.mockResolvedValueOnce({ aviso: 'Invitación aceptada.' });
    const { container } = montar();
    await user.click(aceptar());
    await screen.findByRole('status');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('sin violaciones con la invitación ya aceptada', async () => {
    const { container } = montar([
      invitacion({ status: 'aceptada', respondedAt: '2026-10-05T12:00:00.000Z', responseNote: 'De acuerdo.' }),
    ]);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('sin violaciones con varias invitaciones: ningún id repetido entre ellas', async () => {
    const { container } = montar([invitacion(), invitacion({ id: 'inv-2', capabilityTitle: 'Planta piloto' })]);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('sin violaciones sin ninguna invitación', async () => {
    expect(await axe(montar([]).container)).toHaveNoViolations();
  });
});
