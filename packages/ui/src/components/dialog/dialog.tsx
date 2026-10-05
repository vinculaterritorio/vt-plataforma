"use client";

/**
 * Dialog — modal overlay para confirmar lo irreversible
 * Accesibilidad: role=dialog, aria-labelledby, aria-describedby,
 * ::backdrop scrim, Esc cierra, focus trap
 *
 * ─── Dónde se prueba cada cosa ──────────────────────────────────────────────
 * El MODAL —el foco que entra, el fondo inerte, el `::backdrop` y el foco que
 * vuelve al cerrar— en `apps/web/e2e/dialogo.spec.ts`, contra el navegador:
 * jsdom no implementa `HTMLDialogElement.showModal` ni `.close` y no puede
 * emular nada de eso. Un polyfill lo pondría verde midiendo un modal de mentira.
 *
 * El CONTRATO del componente —que pide `showModal()` y no otra cosa, qué hace
 * con Escape, con `cancel`, con el clic fuera, sus atributos ARIA y el botón de
 * cerrar— en `dialog.test.tsx`, con dos espías en lugar de `showModal`/`close`
 * que no emulan nada. Ese fichero tuvo siete pruebas en `it.skip` desde
 * `7aadfd4` (morían con «dialog.showModal is not a function»); se reescribieron
 * el 02-10-2026 (T-05 de la épica 4) para medir sólo lo que jsdom sí ve.
 */

import {
  ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  forwardRef,
  ButtonHTMLAttributes,
} from 'react';
import styles from './dialog.module.css';

export interface DialogProps {
  /**
   * Estado abierto/cerrado
   */
  open: boolean;

  /**
   * Callback al cerrar (Esc, backdrop, botón cerrar)
   */
  onClose: () => void;

  /**
   * ID del heading para aria-labelledby
   */
  titleId?: string;

  /**
   * Descripción para aria-describedby
   */
  descriptionId?: string;

  /**
   * Contenido principal
   */
  children: ReactNode;

  /**
   * Tamaño: default | tall (90vh)
   */
  size?: 'default' | 'tall';
}

/**
 * Dialog — modal accesible
 *
 * Úsalo cuando:
 * - Necesites confirmar una acción irreversible
 * - Recopilar datos de un formulario modal
 * - Mostrar información crítica que requiere cierre explícito
 *
 * No lo uses para:
 * - Notificaciones (usa Toast)
 * - Contexto no bloqueante (usa Drawer)
 * - Múltiples acciones secuenciales (usa Stepper)
 *
 * Accesibilidad:
 * - Incluye heading con id={titleId}
 * - role=dialog heredado de <dialog>
 * - Esc cierra; click en ::backdrop cierra
 * - Focus trap automático
 * - aria-labelledby y aria-describedby soportados
 * - Al cerrar, el foco vuelve a quien lo abrió. Vale para las dos formas de
 *   usarlo: dejarlo montado y cambiar `open`, o montarlo sólo mientras está
 *   abierto (`{condición && <Dialog open … />}`).
 */
export const Dialog = forwardRef<HTMLDialogElement, DialogProps>(
  ({ open, onClose, titleId, descriptionId, children, size = 'default' }, ref) => {
    const internalRef = useRef<HTMLDialogElement>(null);
    const dialogRef = ref || internalRef;

    /** Quién tenía el foco al abrir. Sólo sirve si el diálogo se desmonta abierto. */
    const quienAbrio = useRef<HTMLElement | null>(null);

    useEffect(() => {
      const dialog = (dialogRef as any)?.current as HTMLDialogElement | null;
      if (!dialog) return;

      if (open) {
        // Se apunta ANTES de abrir, y nunca un nodo de dentro del diálogo: si
        // el efecto se repite con el modal ya abierto (StrictMode), el foco ya
        // está dentro y eso no es «quien abrió».
        const activo = document.activeElement;
        if (activo instanceof HTMLElement && activo !== document.body && !dialog.contains(activo)) {
          quienAbrio.current = activo;
        }
        dialog.showModal();
      } else {
        dialog.close();
      }
    }, [open, dialogRef]);

    /*
     * DESMONTARSE ABIERTO.
     *
     * Con `open` pasando a `false` el efecto de arriba llama a `close()` y el
     * navegador devuelve el foco a quien abrió. Pero hay pantallas que montan
     * el diálogo con `{condición && <Dialog open …>}`: al cerrar, el `<dialog>`
     * sale del documento TODAVÍA ABIERTO, nadie llama a `close()` y el foco,
     * que estaba dentro, se queda sin dueño. Medido en Chromium el 05-10-2026
     * en `/admin/users` (Cancelar y Escape): caía a <body>, y el siguiente Tab
     * empezaba desde el principio de la página.
     *
     * Así que al desmontarse abierto se cierra —mientras siga abierto, lo de
     * fuera es inerte y no admite foco— y se devuelve el foco. Mismo criterio
     * de destino que `Alert`: quien abrió si sigue en el documento; si no,
     * `main#contenido`; si no, `<main>`. Nunca <body>.
     *
     * Sólo si el foco está perdido o dentro del diálogo: si quien cierra ya lo
     * llevó a otra parte, no se le quita. Y si el diálogo ya estaba cerrado, no
     * se toca nada.
     *
     * Con StrictMode la limpieza corre una vez de más al montar: cierra, y el
     * efecto de arriba vuelve a abrir en el mismo golpe, sin pintar en medio.
     *
     * EFECTO DE LAYOUT, y no es un matiz. La limpieza de un `useEffect` corre
     * DESPUÉS de que React retire el nodo, y cuando el cierre no nace de un
     * clic sino de una promesa —guardar y cerrar— corre después de pintar.
     * Medido en Chromium el 05-10-2026 al sustituir una membresía con éxito:
     * un fotograma con el <dialog> ya fuera del documento y el foco en <body>.
     * La limpieza de un efecto de layout corre con el nodo TODAVÍA conectado:
     * `close()` devuelve el foco como en un cierre normal, y nada se pinta
     * entre medias.
     */
    useLayoutEffect(() => {
      const dialog = (dialogRef as any)?.current as HTMLDialogElement | null;
      if (!dialog) return;
      return () => {
        if (!dialog.open) return;
        // jsdom no trae `close`, y hay pruebas que lo sustituyen y lo retiran
        // antes de que se desmonte el árbol: en un navegador existe siempre.
        if (typeof dialog.close === 'function') dialog.close();

        const activo = document.activeElement;
        const focoPerdido = !activo || activo === document.body || dialog.contains(activo);
        if (!focoPerdido) return;

        const candidatos: Array<Element | null> = [
          quienAbrio.current,
          document.querySelector('main#contenido'),
          document.querySelector('main'),
        ];
        for (const c of candidatos) {
          if (!(c instanceof HTMLElement) || !c.isConnected) continue;
          // `<main>` sin tabindex no admite foco por programa: -1 lo hace
          // enfocable sin meterlo en el orden de tabulación.
          if (c.tagName === 'MAIN' && !c.hasAttribute('tabindex')) c.setAttribute('tabindex', '-1');
          c.focus();
          if (document.activeElement === c) return;
        }
      };
    }, [dialogRef]);

    useEffect(() => {
      const dialog = (dialogRef as any)?.current;
      if (!dialog) return;

      /*
       * UNA sola vía para Escape: `cancel`.
       *
       * Hasta el 02-10-2026 se escuchaba además `keydown` con Escape, y en un
       * navegador un Escape sobre un <dialog> modal entrega LOS DOS eventos
       * (medido en Chromium: keydown 1, cancel 1): `onClose` se llamaba dos
       * veces por pulsación. Se queda `cancel` y no `keydown` porque:
       *   · es la petición de cierre del navegador, venga de Escape o del gesto
       *     de «atrás» en un teléfono, que no pasa por `keydown`;
       *   · si algo de dentro atiende Escape y lo anula (un desplegable que
       *     cierra su lista), el navegador no lo emite y el diálogo no se cierra
       *     llevándose el formulario.
       * Se anula para que cerrar lo decida quien controla `open`.
       */
      const handleCancel = (e: Event) => {
        e.preventDefault();
        onClose();
      };

      dialog.addEventListener('cancel', handleCancel);

      return () => {
        dialog.removeEventListener('cancel', handleCancel);
      };
    }, [onClose, dialogRef]);

    const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
      const dialog = e.currentTarget;
      /*
       * El fondo (`::backdrop`) ES el propio <dialog>: un clic en él llega con
       * el diálogo como destino. Un clic que sube desde un hijo no es del fondo,
       * caiga donde caiga su posición — y el que nace del teclado (Enter o
       * Espacio sobre un botón) no trae posición: llega con (0, 0), que la
       * cuenta de abajo tomaba por «fuera». Medido en Chromium el 05-10-2026:
       * activar con el teclado un botón de dentro cerraba el diálogo.
       */
      if (e.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      ) {
        onClose();
      }
    };

    return (
      <dialog
        ref={dialogRef as any}
        className={`${styles.dialog} ${styles[size]}`}
        onClick={handleBackdropClick}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      >
        {children}
      </dialog>
    );
  },
);

Dialog.displayName = 'Dialog';

/**
 * DialogClose — botón cerrar
 */
export const DialogClose = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { children?: ReactNode }
>(({ children, className, ...props }, ref) => (
  // `type="button"` por defecto: sin él es `submit`, y los diálogos del
  // producto llevan formularios que la X no debe enviar. Va antes de las props
  // para que quien lo use pueda cambiarlo.
  <button
    ref={ref}
    type="button"
    className={`${styles.close} ${className || ''}`}
    aria-label="Cerrar diálogo"
    {...props}
  >
    {children || (
      <svg
        aria-hidden="true"
        focusable="false"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <line x1="18" y1="6" x2="6" y2="18" />
        <line x1="6" y1="6" x2="18" y2="18" />
      </svg>
    )}
  </button>
));

DialogClose.displayName = 'DialogClose';

/**
 * DialogHeader — encabezado
 */
export const DialogHeader = ({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) => <div className={`${styles.header} ${className}`}>{children}</div>;

/**
 * DialogTitle — título (usar con titleId en Dialog)
 */
export const DialogTitle = ({
  id,
  children,
  className = '',
}: {
  id?: string;
  children: ReactNode;
  className?: string;
}) => (
  <h2 id={id} className={`${styles.title} ${className}`}>
    {children}
  </h2>
);

/**
 * DialogContent — cuerpo principal
 *
 * Acepta `id` por lo mismo que `DialogTitle`: el `descriptionId` del Dialog
 * pone `aria-describedby` apuntando a un elemento, y ese elemento es el cuerpo.
 * Sin un `id` que casara, el `aria-describedby` señalaba a la nada. Lo destapó
 * el typecheck de `@vt/ui` al conectarse (15-09-2026): el test de accesibilidad
 * pasaba `id="desc"` y no compilaba.
 */
export const DialogContent = ({
  id,
  children,
  className = '',
}: {
  id?: string;
  children: ReactNode;
  className?: string;
}) => (
  <div id={id} className={`${styles.content} ${className}`}>
    {children}
  </div>
);

/**
 * DialogFooter — pie con acciones
 */
export const DialogFooter = ({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) => <div className={`${styles.footer} ${className}`}>{children}</div>;
