/**
 * Dialog — lo que SÍ se puede comprobar en jsdom, y nada más.
 *
 * Este fichero tuvo siete pruebas en `it.skip` (T-05 de #4). Se saltaron en
 * `7aadfd4` sin motivo escrito; el motivo, medido: jsdom no implementa
 * `HTMLDialogElement.showModal`, `.show` ni `.close`, y las siete morían con
 * «dialog.showModal is not a function».
 *
 * Qué se hace aquí: `showModal` y `close` se sustituyen por dos ESPÍAS que sólo
 * ponen y quitan el atributo `open`. No son un polyfill y no emulan un modal:
 * sirven para comprobar el CONTRATO del componente con el navegador —que llama
 * a `showModal()` y no a otra cosa, que cierra con `close()`, y qué hace con
 * Escape, con `cancel`, con el clic en el fondo y con sus atributos ARIA—.
 *
 * Qué NO se mide aquí, porque jsdom no lo puede emular y un verde sería
 * mentira: que el foco entre al abrir, que el fondo quede inerte, que el
 * `::backdrop` reciba el clic y que el foco vuelva al disparador al cerrar.
 * Eso se mide contra un navegador en `apps/web/e2e/dialogo.spec.ts`.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Dialog,
  DialogClose,
  DialogHeader,
  DialogTitle,
  DialogContent,
  DialogFooter,
} from './dialog';

expect.extend(toHaveNoViolations);

type Proto = {
  showModal?: (this: HTMLDialogElement) => void;
  close?: (this: HTMLDialogElement) => void;
};
const proto = HTMLDialogElement.prototype as unknown as Proto;
const originales: Proto = { showModal: proto.showModal, close: proto.close };

const showModal = vi.fn(function (this: HTMLDialogElement) {
  this.setAttribute('open', '');
});
const close = vi.fn(function (this: HTMLDialogElement) {
  this.removeAttribute('open');
});

beforeEach(() => {
  showModal.mockClear();
  close.mockClear();
  proto.showModal = showModal;
  proto.close = close;
});

afterEach(() => {
  proto.showModal = originales.showModal;
  proto.close = originales.close;
});

/** El `<dialog>`, esté abierto o no (cerrado no sale por rol). */
const elDialogo = (c: HTMLElement) => c.querySelector('dialog') as HTMLDialogElement;

/** jsdom no maqueta: sin esto el rectángulo es 0×0 y «fuera» no existe. */
function conRectangulo(dialogo: HTMLDialogElement) {
  dialogo.getBoundingClientRect = () =>
    ({ left: 100, top: 100, right: 300, bottom: 300, width: 200, height: 200, x: 100, y: 100 }) as DOMRect;
}

describe('Dialog', () => {
  it('abre con showModal() y cierra con close(), siguiendo la prop open', () => {
    const cuerpo = (
      <>
        <DialogTitle>Título</DialogTitle>
        <DialogContent>Contenido</DialogContent>
      </>
    );
    const { container, rerender } = render(
      <Dialog open={false} onClose={() => {}}>
        {cuerpo}
      </Dialog>,
    );

    // Cerrado: no se abrió nada y el diálogo no está expuesto.
    expect(showModal).not.toHaveBeenCalled();
    expect(elDialogo(container)).not.toHaveAttribute('open');
    expect(screen.queryByRole('dialog')).toBeNull();

    rerender(
      <Dialog open={true} onClose={() => {}}>
        {cuerpo}
      </Dialog>,
    );
    // `showModal()`, no el atributo `open` ni `show()`: es lo que hace inerte
    // el fondo en el navegador. Aquí sólo se comprueba que se pide.
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(showModal.mock.instances[0]).toBe(elDialogo(container));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    close.mockClear();
    rerender(
      <Dialog open={false} onClose={() => {}}>
        {cuerpo}
      </Dialog>,
    );
    expect(close).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Escape avisa a onClose UNA vez, no dos', () => {
    /*
     * En un navegador, Escape sobre un <dialog> abierto con showModal() da DOS
     * eventos: el `keydown` y, a continuación, `cancel` (la petición de cierre).
     * El componente escuchaba los dos y llamaba a onClose dos veces: quien
     * registra, navega o conmuta estado en onClose lo hacía doble. jsdom no
     * fabrica el `cancel`, así que aquí se despacha la pareja a mano; que el
     * navegador la emite de verdad lo mide `apps/web/e2e/dialogo.spec.ts`.
     */
    const alCerrar = vi.fn();
    render(
      <Dialog open={true} onClose={alCerrar}>
        <DialogTitle>Título</DialogTitle>
        <DialogContent>Contenido</DialogContent>
      </Dialog>,
    );
    const dialogo = screen.getByRole('dialog');

    fireEvent.keyDown(dialogo, { key: 'Enter' });
    fireEvent.keyDown(dialogo, { key: 'a' });
    expect(alCerrar).not.toHaveBeenCalled();

    fireEvent.keyDown(dialogo, { key: 'Escape' });
    dialogo.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('un Escape que alguien de dentro ya atendió no cierra el diálogo', () => {
    // Un desplegable abierto dentro del diálogo cierra SU lista con Escape y
    // anula el evento; el navegador entonces no emite `cancel`. Con la escucha
    // de `keydown` el diálogo se cerraba igual, llevándose el formulario.
    const alCerrar = vi.fn();
    render(
      <Dialog open={true} onClose={alCerrar}>
        <DialogTitle>Título</DialogTitle>
        <input
          aria-label="Buscar"
          onKeyDown={(e) => {
            if (e.key === 'Escape') e.preventDefault();
          }}
        />
      </Dialog>,
    );
    fireEvent.keyDown(screen.getByLabelText('Buscar'), { key: 'Escape' });
    expect(alCerrar).not.toHaveBeenCalled();
  });

  it('el evento cancel no cierra por su cuenta: se anula y decide onClose', () => {
    // Si el navegador cerrara el <dialog> sin pasar por quien lo controla, la
    // prop `open` seguiría en true con el diálogo cerrado.
    const alCerrar = vi.fn();
    render(
      <Dialog open={true} onClose={alCerrar}>
        <DialogTitle>Título</DialogTitle>
      </Dialog>,
    );
    const cancel = new Event('cancel', { cancelable: true });
    screen.getByRole('dialog').dispatchEvent(cancel);

    expect(cancel.defaultPrevented).toBe(true);
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('el clic fuera del rectángulo cierra; el clic dentro, no', () => {
    const alCerrar = vi.fn();
    render(
      <Dialog open={true} onClose={alCerrar}>
        <DialogTitle>Título</DialogTitle>
        <DialogContent>Contenido</DialogContent>
      </Dialog>,
    );
    const dialogo = screen.getByRole('dialog') as HTMLDialogElement;
    conRectangulo(dialogo);

    // Dentro: en un hijo y en el propio diálogo. Un componente que cerrara con
    // cualquier clic pasaría la otra mitad y sería inservible.
    fireEvent.click(screen.getByText('Contenido'), { clientX: 150, clientY: 150 });
    fireEvent.click(dialogo, { clientX: 299, clientY: 101 });
    expect(alCerrar).not.toHaveBeenCalled();

    // Fuera, por cada lado.
    fireEvent.click(dialogo, { clientX: 5, clientY: 150 });
    fireEvent.click(dialogo, { clientX: 350, clientY: 150 });
    fireEvent.click(dialogo, { clientX: 150, clientY: 5 });
    fireEvent.click(dialogo, { clientX: 150, clientY: 350 });
    expect(alCerrar).toHaveBeenCalledTimes(4);
  });

  /*
   * Un clic que nace del TECLADO —Enter o Espacio sobre un botón— no trae
   * posición: `clientX` y `clientY` valen 0. Con sólo la cuenta del rectángulo,
   * (0, 0) cae «fuera» y el diálogo se cerraba al activar con el teclado
   * CUALQUIER botón de dentro. Medido en Chromium el 05-10-2026 en
   * `/admin/users`: Enter sobre «Asignar» cerraba el diálogo con el guardado
   * todavía en curso. El fondo es el propio <dialog>: sólo cuenta el clic cuyo
   * destino es él.
   */
  it('activar con el teclado un botón de dentro no cierra: su clic llega sin posición', async () => {
    const user = userEvent.setup();
    const alCerrar = vi.fn();
    const alGuardar = vi.fn();
    render(
      <Dialog open={true} onClose={alCerrar}>
        <DialogTitle>Título</DialogTitle>
        <DialogFooter>
          <button type="button" onClick={alGuardar}>
            Guardar
          </button>
        </DialogFooter>
      </Dialog>,
    );
    conRectangulo(screen.getByRole('dialog') as HTMLDialogElement);
    const guardar = screen.getByRole('button', { name: 'Guardar' });

    guardar.focus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    // Y el clic sin posición dicho a mano, que es lo que entrega el navegador.
    fireEvent.click(guardar, { clientX: 0, clientY: 0 });

    expect(alGuardar).toHaveBeenCalledTimes(3);
    expect(alCerrar).not.toHaveBeenCalled();
  });

  it('titleId y descriptionId dan nombre y descripción que resuelven a texto', () => {
    render(
      <Dialog open={true} onClose={() => {}} titleId="titulo" descriptionId="desc">
        <DialogTitle id="titulo">Revocar membresía</DialogTitle>
        <DialogContent id="desc">Esta acción no se puede deshacer.</DialogContent>
      </Dialog>,
    );
    // Por nombre accesible, no por atributo: `aria-labelledby` apuntando a un
    // id que no existe deja el atributo puesto y el diálogo sin nombre.
    const dialogo = screen.getByRole('dialog', { name: 'Revocar membresía' });
    expect(dialogo).toHaveAccessibleDescription('Esta acción no se puede deshacer.');
    expect(screen.getByRole('heading', { level: 2, name: 'Revocar membresía' })).toBeInTheDocument();
  });

  it('sin titleId ni descriptionId no pinta atributos ARIA vacíos', () => {
    render(
      <Dialog open={true} onClose={() => {}}>
        <DialogTitle>Título</DialogTitle>
      </Dialog>,
    );
    const dialogo = screen.getByRole('dialog');
    expect(dialogo).not.toHaveAttribute('aria-labelledby');
    expect(dialogo).not.toHaveAttribute('aria-describedby');
  });

  it('pasa axe abierto, con cabecera, cuerpo y pie', async () => {
    const { container } = render(
      <Dialog open={true} onClose={() => {}} titleId="titulo" descriptionId="desc">
        <DialogHeader>
          <DialogTitle id="titulo">Revocar membresía</DialogTitle>
          <DialogClose />
        </DialogHeader>
        <DialogContent id="desc">
          <p>Esta acción no se puede deshacer.</p>
        </DialogContent>
        <DialogFooter>
          <button type="button">Cancelar</button>
          <button type="button">Revocar</button>
        </DialogFooter>
      </Dialog>,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('cabecera, cuerpo y pie salen en el orden en que se escriben', () => {
    render(
      <Dialog open={true} onClose={() => {}}>
        <DialogHeader>
          <DialogTitle>Título</DialogTitle>
        </DialogHeader>
        <DialogContent>Contenido</DialogContent>
        <DialogFooter>
          <button type="button">Acción</button>
        </DialogFooter>
      </Dialog>,
    );
    const dialogo = screen.getByRole('dialog');
    const texto = dialogo.textContent ?? '';
    expect(texto.indexOf('Título')).toBeGreaterThanOrEqual(0);
    expect(texto.indexOf('Título')).toBeLessThan(texto.indexOf('Contenido'));
    expect(texto.indexOf('Contenido')).toBeLessThan(texto.indexOf('Acción'));
  });
});

describe('DialogClose', () => {
  it('se alcanza con Tab y se activa con Enter y con Espacio', async () => {
    const alCerrar = vi.fn();
    const user = userEvent.setup();
    render(
      <Dialog open={true} onClose={() => {}}>
        <DialogHeader>
          <DialogTitle>Título</DialogTitle>
          <DialogClose onClick={alCerrar} />
        </DialogHeader>
      </Dialog>,
    );

    const cerrar = screen.getByRole('button', { name: 'Cerrar diálogo' });
    await user.tab();
    expect(cerrar).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(alCerrar).toHaveBeenCalledTimes(1);
    await user.keyboard(' ');
    expect(alCerrar).toHaveBeenCalledTimes(2);
  });

  it('dentro de un formulario no lo envía: es type="button"', async () => {
    // Un <button> sin `type` es `submit`. Los diálogos del producto llevan
    // formularios: cerrar con la X no puede enviarlos.
    const alEnviar = vi.fn((e: React.FormEvent) => e.preventDefault());
    const user = userEvent.setup();
    render(
      <Dialog open={true} onClose={() => {}}>
        <form onSubmit={alEnviar}>
          <DialogClose />
        </form>
      </Dialog>,
    );

    const cerrar = screen.getByRole('button', { name: 'Cerrar diálogo' });
    expect(cerrar).toHaveAttribute('type', 'button');
    await user.click(cerrar);
    expect(alEnviar).not.toHaveBeenCalled();
  });

  it('el icono es decorativo y el nombre lo puede cambiar quien lo usa', () => {
    render(
      <Dialog open={true} onClose={() => {}}>
        <DialogClose aria-label="Cerrar" />
      </Dialog>,
    );
    const cerrar = screen.getByRole('button', { name: 'Cerrar' });
    expect(cerrar.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});
