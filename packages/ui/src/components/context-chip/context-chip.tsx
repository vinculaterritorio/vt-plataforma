"use client";

import React from "react";
import { ChevronDown } from "lucide-react";
import styles from "./context-chip.module.css";

export interface ContextChipProps {
  organizationName: string;
  roleLabel: string; // Already localized, never snake_case
  territoryName?: string;
  density?: "comfortable" | "compact";
  onClick?: () => void;
  disabled?: boolean;
  "aria-label"?: string;
}

export const ContextChip = React.forwardRef<HTMLButtonElement, ContextChipProps>(
  (
    {
      organizationName,
      roleLabel,
      territoryName,
      density = "comfortable",
      onClick,
      disabled = false,
      "aria-label": ariaLabel,
      ...props
    },
    ref
  ) => {
    const a11yLabel = ariaLabel || `Cambiar contexto: ${organizationName}, ${roleLabel}${territoryName ? `, ${territoryName}` : ""}`;

    return (
      <button
        ref={ref}
        className={`${styles.chip} ${styles[`density-${density}`]}`}
        onClick={onClick}
        disabled={disabled}
        type="button"
        aria-label={a11yLabel}
        aria-haspopup="dialog"
        {...props}
      >
        <div className={styles.content}>
          <div className={styles.labels}>
            <span className={styles.organization}>{organizationName}</span>
            <span className={styles.role}>{roleLabel}</span>
          </div>
          {territoryName && <span className={styles.territory}>{territoryName}</span>}
        </div>
        <ChevronDown className={styles.icon} aria-hidden size={16} />
      </button>
    );
  }
);

ContextChip.displayName = "ContextChip";
