"use client";

import React from "react";
import styles from "./textarea.module.css";
import { FieldLabel } from "../required-mark/required-mark";
import { describedBy } from "../required-mark/described-by";
import { invalido } from "../required-mark/invalido";

type Variant = "primary" | "secondary" | "tertiary";
type Size = "comfortable" | "compact";

/**
 * Textarea component — multi-line text input
 *
 * Use when: collecting longer-form user text (descriptions, comments, feedback).
 * Don't use for: single-line input (use Input instead), passwords, or read-only content.
 *
 * States: rest, hover, focus, disabled, error, readonly, loading
 * Densities: comfortable (min 5 rows) and compact (min 4 rows)
 * Themes: light and dark, verified by check:contrast
 */

export interface TextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "size"> {
  variant?: Variant;
  size?: Size;
  label?: string;
  error?: string;
  loading?: boolean;
  helpText?: string;
  maxLength?: number;
  rows?: number;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      variant = "primary",
      size = "comfortable",
      label,
      error,
      loading = false,
      disabled = false,
      readOnly = false,
      helpText,
      maxLength,
      rows = size === "comfortable" ? 5 : 4,
      value,
      onChange,
      className,
      "aria-describedby": ariaDescribedByConsumidor,
      "aria-invalid": ariaInvalidConsumidor,
      ...props
    },
    ref
  ) => {
    const baseClass = styles.textarea;
    const variantClass = styles[`variant-${variant}`];
    const sizeClass = styles[`size-${size}`];
    const stateClasses = [
      loading ? styles.loading : "",
      error ? styles.error : "",
      readOnly ? styles.readonly : "",
    ]
      .filter(Boolean)
      .join(" ");

    const wrapperClasses = [styles.wrapper, sizeClass]
      .filter(Boolean)
      .join(" ");

    const hasError = Boolean(error && error.length > 0);
    const charCount = value ? String(value).length : 0;
    const showCharCount = maxLength && value;

    return (
      <div className={styles.container}>
        <div className={styles.labelContainer}>
          {label && (
            <FieldLabel htmlFor={props.id} className={styles.label} required={props.required}>
              {label}
            </FieldLabel>
          )}
          {showCharCount && (
            <span className={styles.charCount} aria-live="polite">
              {charCount}/{maxLength}
            </span>
          )}
        </div>
        <div className={wrapperClasses}>
          <textarea
            ref={ref}
            className={[baseClass, variantClass, stateClasses, className]
              .filter(Boolean)
              .join(" ")}
            disabled={disabled || loading}
            readOnly={readOnly}
            value={value}
            onChange={onChange}
            rows={rows}
            maxLength={maxLength}
            aria-invalid={invalido(hasError, ariaInvalidConsumidor)}
            aria-describedby={
              /* Mismo defecto que en Select: el `helpText` se pintaba con un id
                 que nadie apuntaba, asi que no llegaba al lector de pantalla. */
              describedBy(
                ariaDescribedByConsumidor,
                helpText && !hasError && `${props.id}-help`,
                hasError && `${props.id}-error`,
              )
            }
            {...props}
          />
          {loading && (
            <span className={styles.spinner} aria-hidden="true">
              ◈
            </span>
          )}
        </div>
        {helpText && !hasError && (
          <p className={styles["help-text"]} id={`${props.id}-help`}>
            {helpText}
          </p>
        )}
        {hasError && (
          <p className={styles["error-text"]} id={`${props.id}-error`}>
            {error}
          </p>
        )}
      </div>
    );
  }
);

Textarea.displayName = "Textarea";
