"use client";

import React from "react";
import styles from "./button.module.css";

type Variant = "primary" | "secondary" | "tertiary" | "destructive";
type Size = "comfortable" | "compact";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  children?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "comfortable",
      loading = false,
      disabled = false,
      type = "button",
      className,
      children,
      ...props
    },
    ref
  ) => {
    const classes = [
      styles.button,
      styles[`variant-${variant}`],
      styles[`size-${size}`],
      loading ? styles.loading : "",
      className,
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <button
        ref={ref}
        className={classes}
        {...props}
        type={type}
        data-vt-density={size === "compact" ? "compact" : undefined}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
      >
        {loading && (
          <span className={styles.spinner} aria-hidden="true" />
        )}
        <span className={styles.label}>{children}</span>
      </button>
    );
  }
);

Button.displayName = "Button";
