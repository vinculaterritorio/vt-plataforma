"use client";

import React from "react";
import { CircleCheck, CircleX, Info, TriangleAlert, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "../button/button";
import styles from "./alert.module.css";

type Variant = "success" | "warning" | "danger" | "info";
type Size = "comfortable" | "compact";

export interface AlertProps {
  variant?: Variant;
  size?: Size;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  children?: React.ReactNode;
  dismissible?: boolean;
  onDismiss?: () => void;
  /**
   * Cómo lo anuncia un lector de pantalla. `alert` interrumpe (errores, lo
   * urgente); `status` espera a que termine lo que se está leyendo (una
   * confirmación de que algo salió bien).
   *
   * Por defecto `alert`, que es lo que este componente hacía siempre y lo que
   * esperan sus usos actuales. Pero una confirmación anunciada como `alert`
   * interrumpe a la persona para decirle que todo fue bien: lo midió QA en
   * `/admin/memberships` (la issue 255). Úsalo con `status` para éxitos e
   * informaciones que no requieren actuar.
   */
  role?: "alert" | "status";
  /**
   * Nivel del encabezado del título. Por defecto 3, como siempre. Un aviso
   * puesto justo bajo el `<h1>` de una página con `h3` salta un nivel, y axe
   * lo marca (`heading-order`, medido en `/admin/memberships`, la issue 255): ahí va 2.
   */
  headingLevel?: 2 | 3 | 4;
}

/**
 * Iconografia: Lucide (CLAUDE.md § Sistema visual).
 *
 * Esto eran cuatro glifos de texto —«✓ ⚠ ✕ ℹ»— dibujados con `font-size:18px`
 * y `font-weight:700`. Tres problemas que no se ven en una captura:
 *
 *  · CLAUDE.md prohibe los emojis como iconografia y fija Lucide. Un glifo
 *    tipografico no es un emoji, pero se comporta igual de mal: lo dibuja la
 *    fuente del sistema, no el sistema de diseno. En Windows «⚠» se renderiza a
 *    color y con otra caja optica que «✓»; los cuatro no casaban entre si.
 *  · El grosor no lo controlaba nadie. `stroke-width` es el mismo que el del
 *    Button porque ahora es el mismo tipo de objeto.
 *  · «✕» de peligro y «✕» de cerrar eran EL MISMO caracter con dos
 *    significados en la misma caja. Ahora son `CircleX` y `X`.
 *
 * El color y el contraste no cambian: los siguen poniendo `.variant-* .icon`
 * sobre `--vt-sem-fb-*-solid`, que es lo que `check-contrast.mjs` ya vigila.
 */
const ICONO: Record<Variant, LucideIcon> = {
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleX,
  info: Info,
};

export const Alert = React.forwardRef<HTMLDivElement, AlertProps>(
  (
    {
      variant = "info",
      size = "comfortable",
      title,
      description,
      action,
      children,
      dismissible = false,
      onDismiss,
      role = "alert",
      headingLevel = 3,
    },
    ref
  ) => {
    const [isDismissed, setIsDismissed] = React.useState(false);

    const handleDismiss = () => {
      setIsDismissed(true);
      onDismiss?.();
    };

    if (isDismissed) return null;

    const Icono = ICONO[variant];
    const Titulo = `h${headingLevel}` as const;

    return (
      <div
        ref={ref}
        className={`${styles.alert} ${styles[`variant-${variant}`]} ${styles[`size-${size}`]}`}
        role={role}
        data-vt-density={size === "compact" ? "compact" : undefined}
      >
        <Icono
          className={styles.icon}
          aria-hidden="true"
          focusable="false"
        />
        <div className={styles.content}>
          <Titulo className={styles.title}>{title}</Titulo>
          {description && (
            <p className={styles.description}>{description}</p>
          )}
          {children}
        </div>
        {/*
          * El Button del sistema, no un `<button>` con hoja propia.
          *
          * El anterior se mantenia aparte en `alert.module.css` y ya se habia
          * desviado en dos puntos medibles: no declaraba `:focus-visible` —o
          * sea que el anillo lo ponia el navegador, no `--vt-sem-focus-ring`— y
          * fijaba `min-height:32px`, por debajo del objetivo tactil de 44px que
          * CLAUDE.md exige bajo 768px. Es el mismo arreglo que ya se hizo en
          * EmptyState, TopBar y ContextSwitcher.
          */}
        {(action || dismissible) && (
          <div className={styles.actions}>
            {action && (
              <Button
                variant="tertiary"
                size={size}
                onClick={action.onClick}
              >
                {action.label}
              </Button>
            )}
            {dismissible && (
              <Button
                variant="tertiary"
                size={size}
                onClick={handleDismiss}
                iconStart={X}
                aria-label="Cerrar alerta"
              />
            )}
          </div>
        )}
      </div>
    );
  }
);

Alert.displayName = "Alert";
