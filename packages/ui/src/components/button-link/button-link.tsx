"use client";

import React from "react";
import type { LucideIcon } from "lucide-react";
import styles from "./button-link.module.css";

type Variant = "primary" | "secondary" | "tertiary" | "danger";
type Size = "comfortable" | "compact" | "lg";

export interface ButtonLinkProps
  extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "disabled"> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  iconStart?: LucideIcon;
  iconEnd?: LucideIcon;
  children?: React.ReactNode;
}

export const ButtonLink = React.forwardRef<HTMLAnchorElement, ButtonLinkProps>(
  (
    {
      variant = "primary",
      size = "comfortable",
      loading = false,
      disabled = false,
      className,
      iconStart: IconStart,
      iconEnd: IconEnd,
      children,
      ...props
    },
    ref
  ) => {
    const soloIcono = !children && (IconStart || IconEnd);
    if (
      process.env.NODE_ENV !== "production" &&
      soloIcono &&
      !props["aria-label"] &&
      !props["aria-labelledby"]
    ) {
      console.warn(
        "ButtonLink: un enlace solo con icono necesita aria-label; sin el, " +
          "quien usa lector de pantalla oye «enlace» y nada mas."
      );
    }

    const classes = [
      styles.button,
      styles[`variant-${variant}`],
      styles[`size-${size}`],
      loading && styles.loading,
      disabled && styles.disabled,
      className,
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <a
        ref={ref}
        className={classes}
        aria-disabled={disabled || undefined}
        {...props}
      >
        {IconStart && <IconStart className={styles.iconStart} aria-hidden size={16} />}
        {children}
        {IconEnd && <IconEnd className={styles.iconEnd} aria-hidden size={16} />}
      </a>
    );
  }
);

ButtonLink.displayName = "ButtonLink";
