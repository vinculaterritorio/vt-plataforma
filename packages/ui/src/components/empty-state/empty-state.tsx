"use client";

import React from "react";
import styles from "./empty-state.module.css";

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  size?: "comfortable" | "compact";
}

export const EmptyState = React.forwardRef<HTMLDivElement, EmptyStateProps>(
  (
    {
      icon,
      title,
      description,
      action,
      size = "comfortable",
    },
    ref
  ) => {
    return (
      <div
        ref={ref}
        className={`${styles["empty-state"]} ${styles[`size-${size}`]}`}
        role="status"
        data-vt-density={size === "compact" ? "compact" : undefined}
      >
        {icon && (
          <div className={styles.icon} aria-hidden="true">
            {icon}
          </div>
        )}
        <div className={styles.content}>
          <h3 className={styles.title}>{title}</h3>
          {description && (
            <p className={styles.description}>{description}</p>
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
      </div>
    );
  }
);

EmptyState.displayName = "EmptyState";
