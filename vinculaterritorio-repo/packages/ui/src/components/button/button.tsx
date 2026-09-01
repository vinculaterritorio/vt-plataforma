"use client";

import React from "react";
import styles from "./button.module.css";

type Variant = "primary" | "secondary" | "tertiary";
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
      className,
      children,
      ...props
    },
    ref
  ) => {
    const baseClass = styles.button;
    const variantClass = styles[`variant-${variant}`];
    const sizeClass = styles[`size-${size}`];
    const stateClass = loading ? styles.loading : "";

    return (
      <button
        ref={ref}
        className={[baseClass, variantClass, sizeClass, stateClass, className]
          .filter(Boolean)
          .join(" ")}
        disabled={disabled || loading}
        {...props}
      >
        {loading && (
          <span className={styles["spinner"]} aria-hidden="true">
            ◈
          </span>
        )}
        <span className={styles.label}>{children}</span>
      </button>
    );
  }
);

Button.displayName = "Button";
