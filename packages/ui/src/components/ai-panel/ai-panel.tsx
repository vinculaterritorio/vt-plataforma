"use client";

import React, { useState, useEffect } from "react";
import { Check, X } from "lucide-react";
import styles from "./ai-panel.module.css";

export interface AiPanelProps {
  originalText: string;
  suggestedText: string;
  onApply?: (finalText: string, wasEdited: boolean) => void;
  onDiscard?: () => void;
  loading?: boolean;
  density?: "comfortable" | "compact";
  label?: string;
}

export const AiPanel = React.forwardRef<HTMLDivElement, AiPanelProps>(
  (
    {
      originalText,
      suggestedText,
      onApply,
      onDiscard,
      loading = false,
      density = "comfortable",
      label = "Sugerencia de IA",
    },
    ref
  ) => {
    const [editedText, setEditedText] = useState(suggestedText);
    const wasEdited = editedText !== suggestedText;

    useEffect(() => {
      setEditedText(suggestedText);
    }, [suggestedText]);

    const handleApply = () => {
      onApply?.(editedText, wasEdited);
    };

    const handleDiscard = () => {
      setEditedText(suggestedText);
      onDiscard?.();
    };

    return (
      <div
        ref={ref}
        className={`${styles.panel} ${styles[`density-${density}`]}`}
        role="region"
        aria-label={label}
        aria-live="polite"
      >
        <div className={styles.header}>
          <span className={styles.label}>{label}</span>
          {wasEdited && <span className={styles.editedBadge}>Editado</span>}
        </div>

        <div className={styles.comparison}>
          <div className={styles.original}>
            <span className={styles.originalLabel}>Original</span>
            <p className={styles.originalText}>{originalText}</p>
          </div>

          <div className={styles.suggested}>
            <span className={styles.suggestedLabel}>Sugerencia IA</span>
            <textarea
              className={styles.suggestedText}
              value={editedText}
              onChange={(e) => setEditedText(e.target.value)}
              disabled={loading}
              aria-label="Texto sugerido (editable)"
            />
          </div>
        </div>

        <div className={styles.actions}>
          <button
            className={styles.discardButton}
            onClick={handleDiscard}
            disabled={loading}
            type="button"
            aria-label="Descartar sugerencia"
          >
            <X size={16} aria-hidden />
            Descartar
          </button>
          <button
            className={styles.applyButton}
            onClick={handleApply}
            disabled={loading}
            type="button"
            aria-label={`Aplicar sugerencia${wasEdited ? " (con ediciones)" : ""}`}
          >
            <Check size={16} aria-hidden />
            {loading ? "Aplicando..." : "Aplicar"}
          </button>
        </div>
      </div>
    );
  }
);

AiPanel.displayName = "AiPanel";
