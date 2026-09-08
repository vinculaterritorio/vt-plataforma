"use client";

import React, { useEffect } from "react";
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
        className={`${styles.toast} ${styles[`variant-${variant}`]}`}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        <div className={styles.icon} aria-hidden="true">
          {icon}
        </div>
        <div className={styles.content}>
          <div className={styles.title}>{title}</div>
          {description && (
            <div className={styles.description}>{description}</div>
          )}
        </div>
        {action && (
          <button
            type="button"
            className={styles["action-button"]}
            onClick={action.onClick}
          >
            {action.label}
          </button>
        )}
        <button
          type="button"
          className={styles["close-button"]}
          onClick={() => onDismiss(id)}
          aria-label="Cerrar notificación"
        >
          ✕
        </button>
      </div>
    );
  }
);

Toast.displayName = "Toast";
