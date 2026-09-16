"use client";

import React, { useEffect } from "react";
import { CircleCheck, CircleX, Info, TriangleAlert, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "../button/button";
import styles from "./toast.module.css";

type Variant = "success" | "warning" | "danger" | "info";

export interface ToastProps {
  id: string;
  variant?: Variant;
  title: string;
  description?: string;
  duration?: number;
  action?: {
    label: string;
    onClick: () => void;
  };
  onDismiss: (id: string) => void;
}

/* Mismo cambio que en Alert y por la misma razon: los glifos «✓ ⚠ ✕ ℹ» los
   dibujaba la fuente del sistema, no el sistema de diseno, y CLAUDE.md fija
   Lucide. Ver la cabecera de `alert.tsx` para el porque completo. */
const ICONO: Record<Variant, LucideIcon> = {
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleX,
  info: Info,
};

export const Toast = React.forwardRef<HTMLDivElement, ToastProps>(
  (
    {
      id,
      variant = "info",
      title,
      description,
      duration = 5000,
      action,
      onDismiss,
    },
    ref
  ) => {
    useEffect(() => {
      if (duration > 0) {
        const timer = setTimeout(() => {
          onDismiss(id);
        }, duration);
        return () => clearTimeout(timer);
      }
    }, [id, duration, onDismiss]);

    const Icono = ICONO[variant];

    return (
      <div
        ref={ref}
        className={`${styles.toast} ${styles[`variant-${variant}`]}`}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        <Icono className={styles.icon} aria-hidden="true" focusable="false" />
        <div className={styles.content}>
          <div className={styles.title}>{title}</div>
          {description && (
            <div className={styles.description}>{description}</div>
          )}
        </div>
        {/* El Button del sistema. El `<button>` local que habia aqui no
            declaraba `:focus-visible` —el anillo lo ponia el navegador, no
            `--vt-sem-focus-ring`— y media 32px de alto, por debajo del objetivo
            tactil de 44px que CLAUDE.md exige bajo 768px. */}
        {action && (
          <Button variant="tertiary" onClick={action.onClick}>
            {action.label}
          </Button>
        )}
        <Button
          variant="tertiary"
          onClick={() => onDismiss(id)}
          iconStart={X}
          aria-label="Cerrar notificación"
        />
      </div>
    );
  }
);

Toast.displayName = "Toast";
