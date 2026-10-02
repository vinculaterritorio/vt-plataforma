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
 */
export const Dialog = forwardRef<HTMLDialogElement, DialogProps>(
  ({ open, onClose, titleId, descriptionId, children, size = 'default' }, ref) => {
    const internalRef = useRef<HTMLDialogElement>(null);
    const dialogRef = ref || internalRef;

    useEffect(() => {
      const dialog = (dialogRef as any)?.current;
      if (!dialog) return;

      if (open) {
        dialog.showModal();
      } else {
        dialog.close();
      }
    }, [open, dialogRef]);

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
