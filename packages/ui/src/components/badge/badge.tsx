import React from "react";
import styles from "./badge.module.css";

/**
 * Status Badge — nombra estados reales del modelo de datos (CHECK del DDL).
 *
 * Use when: mostrar el estado de una entidad (necesidad, desafío, invitación)
 * o un estado de visibilidad ("No publicado", "Privada").
 * Don't use for: acciones (usa Button), conteos, filtros interactivos ni texto libre.
 *
 * Reglas duras:
 * - Un solo tono por estado (surface + border + text de la misma familia).
 * - El color nunca es el único portador: texto siempre visible + glifo de forma
 *   distinta por tono (glifos provisionales — iconografía pendiente, L-023/P-20).
 * - Los badges de estado no se animan jamás (CLAUDE.md §Movimiento).
 *
 * No interactivo: sin tabindex, sin estados hover/active/focus. Si un estado
 * debe ser accionable, envuélvelo en un enlace o botón real, no en el badge.
 *
 * Densities: comfortable y compact. Themes: claro y oscuro vía tokens --vt-sem-*.
 */

export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger";

/** Estados de need según el DDL (D1 §1.6-1.7). */
export type NeedStatus = "draft" | "structured" | "converted" | "archived";

const STATUS_TONE: Record<NeedStatus, BadgeTone> = {
  draft: "warning",
  structured: "info",
  converted: "success",
  archived: "neutral",
};

const STATUS_LABEL: Record<NeedStatus, string> = {
  draft: "Borrador",
  structured: "Estructurada",
  converted: "Convertida",
  archived: "Archivada",
};

/** Glifo geométrico por tono: la forma acompaña al color (nunca color solo). */
const TONE_GLYPH: Record<BadgeTone, string> = {
  neutral: "◌",
  info: "◑",
  success: "●",
  warning: "◐",
  danger: "○",
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** Estado del dominio; deduce tono y etiqueta por defecto. */
  status?: NeedStatus;
  /** Tono explícito para estados genéricos ("Privada", "No publicado", "Revocada"). */
  tone?: BadgeTone;
  size?: "comfortable" | "compact";
  /** Texto visible. Obligatorio si no se pasa `status`. */
  children?: React.ReactNode;
}

export const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  (
    { status, tone, size = "comfortable", className, children, ...props },
    ref
  ) => {
    const resolvedTone: BadgeTone =
      tone ?? (status ? STATUS_TONE[status] : "neutral");
    const label = children ?? (status ? STATUS_LABEL[status] : null);

    return (
      <span
        ref={ref}
        className={[
          styles.badge,
          styles[`tone-${resolvedTone}`],
          styles[`size-${size}`],
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        {...props}
      >
        <span className={styles.glyph} aria-hidden="true">
          {TONE_GLYPH[resolvedTone]}
        </span>
        {label}
      </span>
    );
  }
);

Badge.displayName = "Badge";
