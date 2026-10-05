/**
 * Dialog — el foco cuando el diálogo se DESMONTA abierto.
 *
 * Hay dos maneras de cerrar un `Dialog` y sólo una devolvía el foco:
 *
 *   · dejarlo montado y pasar `open` a `false`: el componente llama a `close()`
 *     y el NAVEGADOR devuelve el foco a quien lo abrió. Así lo usa
 *     `/memberships`, y así lo mide `apps/web/e2e/dialogo.spec.ts`.
 *   · montarlo con `{condición && <Dialog open …>}`: al cerrar, el `<dialog>`
 *     desaparece del documento todavía abierto. Nadie llama a `close()`, el
 *     foco estaba dentro y no tiene adónde volver. Medido en Chromium el
 *     05-10-2026 sobre `/admin/users` (Cancelar y Escape): caía a <body>.
 *
 * ─── Por qué aquí sí hay un modal emulado ───────────────────────────────────
 * `dialog.test.tsx` mide el CONTRATO con dos espías que no emulan nada, y dice
 * por qué: un polyfill pone verde un modal de mentira. Esto es otra cosa y se
 * dice igual de claro: se emula UNA propiedad del modal, la que causa el
 * defecto —mientras está abierto, lo de fuera es inerte y `focus()` sobre ello
 * no hace nada— y que al abrir el foco entra. No se emula la capa superior, el
 * `::backdrop` ni que `close()` devuelva el foco: si el componente dependiera
 * de eso último al desmontarse, aquí fallaría, que es lo correcto. La medida
 * contra el navegador de verdad está en el e2e.
 */
import { StrictMode, useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from './dialog';

expect.extend(toHaveNoViolations);

type Proto = {
  showModal?: (this: HTMLDialogElement) => void;
  close?: (this: HTMLDialogElement) => void;
};
const proto = HTMLDialogElement.prototype as unknown as Proto;
const originales = { showModal: proto.showModal, close: proto.close, focus: HTMLElement.prototype.focus };

beforeEach(() => {
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
    this.setAttribute('data-modal', '');
    // Al abrir, el foco entra: al primer control de dentro.
    this.querySelector<HTMLElement>('button, input, select, textarea, a[href]')?.focus();
  };
  proto.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.removeAttribute('data-modal');
  };
  HTMLElement.prototype.focus = function (this: HTMLElement, ...args: [FocusOptions?]) {
    if (!this.isConnected) return;
    const modal = document.querySelector('dialog[data-modal]');
    if (modal && !modal.contains(this)) return; // inerte
    originales.focus.apply(this, args);
  };
});

afterEach(() => {
  proto.showModal = originales.showModal;
  proto.close = originales.close;
  HTMLElement.prototype.focus = originales.focus;
  document.documentElement.removeAttribute('data-vt-theme');
  document.documentElement.removeAttribute('data-vt-density');
});

/** Una pantalla que monta el diálogo con `{abierto && <Dialog open …>}`. */
function Pantalla({ siempreMontado = false }: { siempreMontado?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const dialogo = (
    <Dialog open={abierto} onClose={() => setAbierto(false)} titleId="titulo-prueba">
      <DialogHeader>
        <DialogTitle id="titulo-prueba">Asignar organización</DialogTitle>
      </DialogHeader>
      <DialogContent>Elige una organización.</DialogContent>
      <DialogFooter>
        <button type="button" onClick={() => setAbierto(false)}>
          Cancelar
        </button>
      </DialogFooter>
    </Dialog>
  );
  return (
    <main id="contenido" tabIndex={0}>
      <h1>Personas</h1>
      <button type="button" onClick={() => setAbierto(true)}>
        Asignar
      </button>
      <button type="button">Otra cosa</button>
      {siempreMontado ? dialogo : abierto && dialogo}
    </main>
  );
}

const abrir = () => {
  const quienAbre = screen.getByRole('button', { name: 'Asignar' });
  quienAbre.focus();
  fireEvent.click(quienAbre);
  const dialogo = screen.getByRole('dialog');
  expect(dialogo.contains(document.activeElement), 'al abrir, el foco no entró').toBe(true);
  return { quienAbre, dialogo };
};

describe('Dialog · se desmonta abierto', () => {
  it('«Cancelar» devuelve el foco a quien lo abrió, no a <body>', async () => {
    render(<Pantalla />);
    const { quienAbre } = abrir();

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement, 'el foco cayó a <body>').not.toBe(document.body);
    expect(document.activeElement).toBe(quienAbre);
  });

  it('Escape (la petición `cancel` del navegador) hace lo mismo', async () => {
    render(<Pantalla />);
    const { quienAbre, dialogo } = abrir();

    dialogo.dispatchEvent(new Event('cancel', { cancelable: true }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(quienAbre);
  });

  it('con StrictMode (efectos dos veces al montar) también vuelve a quien abrió', async () => {
    render(
      <StrictMode>
        <Pantalla />
      </StrictMode>,
    );
    const { quienAbre } = abrir();
    // La doble invocación no puede dejarlo cerrado ni sin el foco dentro.
    expect(screen.getByRole('dialog')).toHaveAttribute('open');

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(quienAbre);
  });

  it('si quien lo abrió ya no está, el foco va a main#contenido: nunca a <body>', async () => {
    render(<Pantalla />);
    const { quienAbre } = abrir();
    quienAbre.remove();

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });

  it('sin `main#contenido`, a `<main>`, al que se le da tabindex=-1 para poder enfocarlo', async () => {
    function SinId() {
      const [abierto, setAbierto] = useState(true);
      return (
        <main>
          {abierto && (
            <Dialog open onClose={() => setAbierto(false)} titleId="t2">
              <DialogTitle id="t2">Aviso</DialogTitle>
              <button type="button" onClick={() => setAbierto(false)}>
                Cerrar
              </button>
            </Dialog>
          )}
        </main>
      );
    }
    render(<SinId />);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const principal = screen.getByRole('main');
    expect(document.activeElement).toBe(principal);
    expect(principal.getAttribute('tabindex')).toBe('-1');
  });
});

/*
 * CUÁNDO se cierra, no sólo adónde va el foco (#324).
 *
 * Medido en Chromium el 05-10-2026 con un grabador por fotograma, al sustituir
 * una membresía con éxito: entre que el <dialog> salía del documento y el foco
 * llegaba a quien abrió se PINTÓ un fotograma con el foco en <body>. La
 * limpieza iba en un `useEffect`, que React ejecuta DESPUÉS de retirar el nodo
 * y, si el cierre no viene de un clic sino de una promesa —guardar y cerrar—,
 * después de pintar.
 *
 * En la limpieza de un efecto de layout el nodo sigue en el documento: se
 * cierra y se devuelve el foco en el mismo golpe en que React lo retira, sin
 * fotograma en medio. jsdom no pinta, pero sí ve lo que lo decide: si al
 * llamar a `close()` el diálogo seguía conectado.
 */
describe('Dialog · se desmonta abierto: cierra ANTES de salir del documento', () => {
  it('close() se llama con el <dialog> todavía conectado, y el foco ya está en quien abrió al retirarse el nodo', async () => {
    const alCerrar: Array<{ conectado: boolean }> = [];
    const cerrarDeAntes = proto.close!;
    proto.close = function (this: HTMLDialogElement) {
      alCerrar.push({ conectado: this.isConnected });
      cerrarDeAntes.call(this);
    };
    render(<Pantalla />);
    const { quienAbre, dialogo } = abrir();

    // Dónde está el foco en el instante en que el nodo sale del documento.
    let focoAlRetirarse: Element | null | undefined;
    const vigia = new MutationObserver((cambios) => {
      for (const c of cambios) {
        if ([...c.removedNodes].includes(dialogo) && focoAlRetirarse === undefined) {
          focoAlRetirarse = document.activeElement;
        }
      }
    });
    vigia.observe(document.body, { childList: true, subtree: true });

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    vigia.disconnect();

    expect(alCerrar, 'no se llamó a close() al desmontar').toHaveLength(1);
    expect(alCerrar[0]!.conectado, 'close() se llamó con el diálogo ya fuera del documento').toBe(true);
    expect(focoAlRetirarse, 'al retirarse el nodo el foco no estaba aún en quien abrió').toBe(quienAbre);
  });
});

describe('Dialog · lo que el arreglo NO cambia', () => {
  it('montado siempre y cerrado con `open=false`: se llama a close() y no se roba el foco a nadie', async () => {
    render(<Pantalla siempreMontado />);
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Aquí devolver el foco es cosa del navegador (`close()`), que este modal
    // de prueba no emula. Lo que se fija es que el componente no lo mande a
    // <main> por su cuenta: el diálogo sigue montado, no hay nada que rescatar.
    expect(document.activeElement).not.toBe(screen.getByRole('main'));
  });

  it('desmontar un diálogo que ya estaba CERRADO no mueve el foco', () => {
    const { rerender } = render(
      <main id="contenido" tabIndex={0}>
        <button type="button">Otra cosa</button>
        <Dialog open={false} onClose={() => {}}>
          <DialogTitle>Cerrado</DialogTitle>
        </Dialog>
      </main>,
    );
    const otra = screen.getByRole('button', { name: 'Otra cosa' });
    otra.focus();
    rerender(
      <main id="contenido" tabIndex={0}>
        <button type="button">Otra cosa</button>
      </main>,
    );
    expect(document.activeElement).toBe(otra);
  });
});

/*
 * Temas y densidades. El arreglo no toca la hoja de estilos —es
 * comportamiento—, así que lo que se comprueba es que NO depende de ninguno de
 * los dos: el mismo recorrido y axe limpio en las cuatro combinaciones.
 */
describe.each([
  ['light', 'comfortable'],
  ['light', 'compact'],
  ['dark', 'comfortable'],
  ['dark', 'compact'],
] as const)('Dialog · tema %s, densidad %s', (tema, densidad) => {
  it('abierto pasa axe, y al desmontarse abierto el foco vuelve a quien abrió', async () => {
    document.documentElement.setAttribute('data-vt-theme', tema);
    document.documentElement.setAttribute('data-vt-density', densidad);
    const { container } = render(<Pantalla />);
    const { quienAbre } = abrir();
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(quienAbre);
    expect(await axe(container)).toHaveNoViolations();
  });
});
