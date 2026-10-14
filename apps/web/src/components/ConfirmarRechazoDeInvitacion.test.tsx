/**
 * `ConfirmarRechazoDeInvitacion`, a solas — #343.
 *
 * Es un modal, y lo es por la única razón que el sistema admite: confirma algo
 * que no se deshace. Lo que se mide aquí:
 *
 *  · lo que PROMETE el texto, frase por frase, porque cada una es una afirmación
 *    sobre lo que hace el servidor;
 *  · el recorrido por teclado dentro del diálogo;
 *  · que mientras se envía no se puede cancelar ni enviar otra vez;
 *  · `axe` sin violaciones en sus tres estados.
 *
 * jsdom no implementa `HTMLDialogElement.showModal` ni `.close`. El apaño de
 * abajo pone `open` y nada más: el foco que entra, el fondo inerte y el
 * `::backdrop` sólo los ve un navegador, y se miden en `e2e/dialogo.spec.ts` y
 * `e2e/m04-invitada.spec.ts`. Aquí no se afirma nada de eso.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import {
  ConfirmarRechazoDeInvitacion,
  type ConfirmarRechazoDeInvitacionProps,
} from './ConfirmarRechazoDeInvitacion';

expect.extend(toHaveNoViolations);

const onConfirmar = vi.fn();
const onCancelar = vi.fn();

function montar(over: Partial<ConfirmarRechazoDeInvitacionProps> = {}) {
  const props: ConfirmarRechazoDeInvitacionProps = {
    open: true,
    tituloDelDesafio: 'Pérdidas de agua en canales de riego',
    invita: 'Agrícola Las Vegas Ltda.',
    organizacion: 'Universidad de Ñuble',
    conNota: false,
    onConfirmar,
    onCancelar,
    ...over,
  };
  const vista = render(<ConfirmarRechazoDeInvitacion {...props} />);
  return {
    ...vista,
    volverAPintar: (otras: Partial<ConfirmarRechazoDeInvitacionProps>) =>
      vista.rerender(<ConfirmarRechazoDeInvitacion {...props} {...otras} />),
  };
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
  onConfirmar.mockReset();
  onCancelar.mockReset();
});

const dialogo = () => screen.getByRole('dialog');
const cancelar = () => within(dialogo()).getByRole('button', { name: 'Cancelar' });
const confirmar = () => within(dialogo()).getByRole('button', { name: /rechazar la invitación|Enviando/ });
const dicho = () => (dialogo().textContent ?? '').replace(/\s+/g, ' ');

describe('ConfirmarRechazoDeInvitacion · qué promete', () => {
  it('nombra el desafío en el título, y el diálogo se llama y se describe con su propio texto', () => {
    montar();
    const titulo = within(dialogo()).getByRole('heading', { level: 2 });
    expect(titulo.textContent).toBe('¿Rechazar la invitación a «Pérdidas de agua en canales de riego»?');
    expect(dialogo().getAttribute('aria-labelledby')).toBe(titulo.id);
    const descripcion = document.getElementById(dialogo().getAttribute('aria-describedby')!)!;
    expect(descripcion.textContent?.replace(/\s+/g, ' ')).toBe(
      'Al confirmar, Agrícola Las Vegas Ltda. verá en su desafío que Universidad de Ñuble rechazó su invitación.',
    );
  });

  it('dice lo que no se deshace: sólo quien invita vuelve a invitar, y se puede dejar de leer el desafío', () => {
    montar();
    expect(dicho()).toContain('No se puede deshacer desde aquí: sólo Agrícola Las Vegas Ltda. puede invitar de nuevo.');
    // «Si no tiene otra»: con otra invitación vigente al mismo desafío sigue leyendo.
    expect(dicho()).toContain(
      'Si Universidad de Ñuble no tiene otra invitación vigente a este desafío, dejará de leerlo.',
    );
  });

  it('sin nota escrita no habla de ninguna nota', () => {
    montar({ conNota: false });
    expect(dicho()).not.toMatch(/nota/i);
    expect(within(dialogo()).getAllByRole('listitem')).toHaveLength(2);
  });

  /*
   * CONTRA, patrón X-01. La nota queda en la invitación, que es una fila de la
   * organización que invita; ninguna ruta se la entrega a una pantalla, y la
   * invitada deja de leerla al rechazar. Este texto decía «verá… junto con la
   * nota que escribiste»: prometía una lectura que no ocurre.
   */
  it('con nota: la respuesta primero —la organización que invitó NO la leerá (I-19)—, después dónde, quién deja de verla y qué hacer', () => {
    montar({ conNota: true });
    const puntos = within(dialogo()).getAllByRole('listitem');
    expect(puntos).toHaveLength(3);
    // H-05 de ui-ux: la frase entera, en su orden.
    expect((puntos[2]!.textContent ?? '').replace(/\s+/g, ' ').trim()).toBe(
      'Agrícola Las Vegas Ltda. no leerá la nota que escribiste: queda guardada con la invitación, pero ninguna pantalla suya la muestra ni sale en la descarga de los datos de su organización. Universidad de Ñuble deja de verla al rechazar. Si necesitas que la lea, escríbele también por otro medio.',
    );
    expect(dicho()).not.toMatch(/junto con la nota|verá (la|tu) nota/);
    // I-19 (#357): desde ese día la nota no sale en la descarga de quien
    // invitó. Hasta entonces este texto decía «podrá leer», que era cierto.
    expect(dicho()).not.toMatch(/podrá leer la nota|y sale en la descarga/);
  });

  it('la advertencia no depende del color: lleva icono decorativo y texto', () => {
    montar();
    const icono = dialogo().querySelector('svg');
    expect(icono?.getAttribute('aria-hidden')).toBe('true');
    expect(within(dialogo()).getAllByRole('listitem')[0]!.textContent).toMatch(/No se puede deshacer/);
  });

  it('cerrado no expone ningún diálogo', () => {
    montar({ open: false });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('ConfirmarRechazoDeInvitacion · recorrido por teclado', () => {
  it('al abrir, el foco entra en «Cancelar»: lo que no hace daño', () => {
    montar();
    expect(document.activeElement).toBe(cancelar());
  });

  it('Tab va de «Cancelar» a «Sí, rechazar la invitación», y Mayús+Tab vuelve', async () => {
    const user = userEvent.setup();
    montar();
    await user.tab();
    expect(document.activeElement).toBe(confirmar());
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(cancelar());
  });

  it('Intro en «Cancelar» cancela y no confirma', async () => {
    const user = userEvent.setup();
    montar();
    await user.keyboard('{Enter}');
    expect(onCancelar).toHaveBeenCalledTimes(1);
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it('Tab e Intro confirman; Espacio también', async () => {
    const user = userEvent.setup();
    montar();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(onConfirmar).toHaveBeenCalledTimes(1);
    await user.keyboard(' ');
    expect(onConfirmar).toHaveBeenCalledTimes(2);
    expect(onCancelar).not.toHaveBeenCalled();
  });

  it('Escape —la petición de cierre del navegador— cancela, una sola vez', () => {
    montar();
    // jsdom no convierte Escape en `cancel`; un navegador sí.
    fireEvent(dialogo(), new Event('cancel', { cancelable: true }));
    expect(onCancelar).toHaveBeenCalledTimes(1);
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it('al abrirse desde cerrado, el foco entra igual en «Cancelar»', async () => {
    const vista = montar({ open: false });
    vista.volverAPintar({ open: true });
    await waitFor(() => expect(document.activeElement).toBe(cancelar()));
  });
});

describe('ConfirmarRechazoDeInvitacion · mientras se envía', () => {
  it('«Cancelar» se deshabilita, confirmar queda ocupado y el foco va al título', async () => {
    const vista = montar();
    vista.volverAPintar({ enviando: true });

    expect((cancelar() as HTMLButtonElement).disabled).toBe(true);
    expect(confirmar().getAttribute('aria-busy')).toBe('true');
    expect(confirmar().textContent).toBe('Enviando…');
    // Chrome suelta el foco de un control que se deshabilita: se lleva al
    // título, que no entra en la tabulación.
    const titulo = within(dialogo()).getByRole('heading', { level: 2 });
    await waitFor(() => expect(document.activeElement).toBe(titulo));
    expect(titulo.getAttribute('tabindex')).toBe('-1');
  });

  it('no se envía dos veces: un segundo clic y un Intro sobre confirmar no hacen nada', async () => {
    const user = userEvent.setup();
    const vista = montar();
    vista.volverAPintar({ enviando: true });
    await user.click(confirmar());
    confirmar().focus();
    await user.keyboard('{Enter}');
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it('la petición ya salió: Escape no cancela', () => {
    const vista = montar();
    vista.volverAPintar({ enviando: true });
    fireEvent(dialogo(), new Event('cancel', { cancelable: true }));
    expect(onCancelar).not.toHaveBeenCalled();
  });

  it('si el navegador cierra el diálogo por su cuenta mientras se envía, se vuelve a abrir', () => {
    const vista = montar();
    vista.volverAPintar({ enviando: true });
    const d = dialogo() as HTMLDialogElement;
    // Chrome cierra un <dialog> a la tercera Escape aunque se anule `cancel`.
    d.open = false;
    fireEvent(d, new Event('close'));
    expect(d.open).toBe(true);
    expect(onCancelar).not.toHaveBeenCalled();
  });

  it('si se cierra por su cuenta SIN estar enviando, eso es cancelar', () => {
    montar();
    const d = dialogo() as HTMLDialogElement;
    d.open = false;
    fireEvent(d, new Event('close'));
    expect(onCancelar).toHaveBeenCalledTimes(1);
  });
});

/*
 * Un análisis de axe por prueba, no tres encadenados. Con la máquina cargada
 * —la puerta corre los cuatro paquetes a la vez— cada análisis se multiplica;
 * medido el 13-10-2026 con la CPU al 87 %: los tres juntos, 6 s de un límite de
 * 15. Separados, cada uno tiene su margen entero.
 */
describe('ConfirmarRechazoDeInvitacion · axe', () => {
  it('sin violaciones abierto, sin nota', async () => {
    expect(await axe(montar().container)).toHaveNoViolations();
  });

  it('sin violaciones abierto, con la tercera advertencia de la nota', async () => {
    expect(await axe(montar({ conNota: true }).container)).toHaveNoViolations();
  });

  it('sin violaciones mientras se envía: un botón deshabilitado y otro ocupado', async () => {
    const vista = montar({ conNota: true });
    vista.volverAPintar({ conNota: true, enviando: true });
    expect(await axe(vista.container)).toHaveNoViolations();
  });
});
