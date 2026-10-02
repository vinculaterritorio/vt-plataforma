import React from "react";
import styles from "./checkbox.module.css";
import { describedBy } from "../required-mark/described-by";
import { invalido } from "../required-mark/invalido";

/**
 * Checkbox component — single or multiple selection
 *
 * Use when: enabling users to select zero, one, or multiple options from a list.
 * Don't use for: mutually exclusive options (use Radio instead), simple yes/no (use Toggle).
 *
 * States: rest, hover, active, focus-visible, disabled, checked, indeterminate
 * Label can be external (via htmlFor) or embedded within the checkbox wrapper.
 * Themes: light and dark, verified by check:contrast
 */

export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  label?: string;
  error?: string;
  helperText?: string;
  indeterminate?: boolean;
  size?: "comfortable" | "compact";
}

export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  (
    {
      label,
      error,
      helperText,
      indeterminate = false,
      disabled = false,
      checked,
      onChange,
      className,
      size = "comfortable",
      "aria-describedby": ariaDescribedByConsumidor,
      "aria-invalid": ariaInvalidConsumidor,
      ...props
    },
    ref
  ) => {
    const hasError = Boolean(error && error.length > 0);

    return (
      <div className={styles.container}>
        <div className={styles.wrapper}>
          <input
            ref={ref}
            type="checkbox"
            className={[
              styles.checkbox,
              indeterminate ? styles.indeterminate : "",
              hasError ? styles.error : "",
              size === "compact" ? styles.compact : "",
              className,
            ]
              .filter(Boolean)
              .join(" ")}
            disabled={disabled}
            checked={checked}
            onChange={onChange}
            aria-invalid={invalido(hasError, ariaInvalidConsumidor)}
            {...props}
            // Después de repartir las props, y uniendo: si no, el
            // `aria-describedby` de quien lo usa pisaba el del error (#276).
            aria-describedby={describedBy(
              ariaDescribedByConsumidor,
              hasError
                ? `${props.id}-error`
                : helperText && `${props.id}-helper`,
            )}
          />
          <span className={styles.checkmark} aria-hidden="true" />
          {label && (
            <label htmlFor={props.id} className={styles.label}>
              {label}
            </label>
          )}
        </div>
        {helperText && !hasError && (
          <p className={styles["helper-text"]} id={`${props.id}-helper`}>
            {helperText}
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

Checkbox.displayName = "Checkbox";
