"use client";

import React from "react";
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
}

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
    },
    ref
  ) => {
    const [isDismissed, setIsDismissed] = React.useState(false);

    const handleDismiss = () => {
      setIsDismissed(true);
      onDismiss?.();
    };

    if (isDismissed) return null;

    const iconMap: Record<Variant, string> = {
      success: "✓",
      warning: "⚠",
      danger: "✕",
      info: "ℹ",
    };

    const icon = iconMap[variant];

    return (
      <div
        ref={ref}
        className={`${styles.alert} ${styles[`variant-${variant}`]} ${styles[`size-${size}`]}`}
        role="alert"
        data-vt-density={size === "compact" ? "compact" : undefined}
      >
        <div className={styles.icon} aria-hidden="true">
          {icon}
        </div>
        <div className={styles.content}>
          <h3 className={styles.title}>{title}</h3>
          {description && (
            <p className={styles.description}>{description}</p>
          )}
          {children}
        </div>
        <div className={styles.actions}>
          {action && (
            <button
              type="button"
              className={styles["action-button"]}
              onClick={action.onClick}
            >
              {action.label}
            </button>
          )}
          {dismissible && (
            <button
              type="button"
              className={styles["dismiss-button"]}
              onClick={handleDismiss}
              aria-label="Cerrar alerta"
            >
              ✕
            </button>
          )}
        </div>
      </div>
    );
  }
);

Alert.displayName = "Alert";
