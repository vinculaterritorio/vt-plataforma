"use client";

/**
 * Dialog — modal overlay para confirmar lo irreversible
 * Accesibilidad: role=dialog, aria-labelledby, aria-describedby,
 * ::backdrop scrim, Esc cierra, focus trap
 *
 * ─── Dónde se prueba, y por qué no aquí ─────────────────────────────────────
 * En `apps/web/e2e/dialogo.spec.ts`, contra el navegador.
 *
 * Este directorio tuvo un `dialog.test.tsx` con siete pruebas, y las siete
 * estaban en `it.skip` desde el commit `7aadfd4`. El motivo, medido al volver a
 * encenderlas: jsdom no implementa `HTMLDialogElement.showModal` ni `.close`, y
 * las siete morían con «dialog.showModal is not a function». Un polyfill las
 * habría puesto verdes midiendo un modal de mentira —el foco que entra, el
 * fondo inerte, el `::backdrop` y el foco que vuelve al cerrar son justo lo que
 * jsdom no puede emular—, así que se borró y se midió donde el modal existe.
 *
 * Que eso no es teoría: el saboteo de cambiar `showModal()` por `show()` deja
 * el diálogo idéntico a la vista y pone tres de esas pruebas en rojo.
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

      const handleCancel = (e: Event) => {
        e.preventDefault();
        onClose();
      };

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          onClose();
        }
      };

      dialog.addEventListener('cancel', handleCancel);
      dialog.addEventListener('keydown', handleKeyDown);

      return () => {
        dialog.removeEventListener('cancel', handleCancel);
        dialog.removeEventListener('keydown', handleKeyDown);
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
  <button
    ref={ref}
    className={`${styles.close} ${className || ''}`}
    aria-label="Cerrar diálogo"
    {...props}
  >
    {children || (
      <svg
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
