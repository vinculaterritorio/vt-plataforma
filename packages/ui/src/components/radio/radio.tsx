import React from "react";
import styles from "./radio.module.css";
import { describedBy } from "../required-mark/described-by";
import { invalido } from "../required-mark/invalido";

/**
 * Radio component — mutually exclusive selection within a group
 *
 * Use when: users must select exactly one option from a set.
 * Don't use for: multiple selection (use Checkbox), zero-or-one (use Checkbox).
 *
 * States: rest, hover, active, focus-visible, disabled, checked
 * Always wrap multiple radios in a fieldset with legend for accessibility.
 * Themes: light and dark, verified by check:contrast
 */

export interface RadioProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  label?: string;
  error?: string;
  helperText?: string;
  size?: "comfortable" | "compact";
}

export const Radio = React.forwardRef<HTMLInputElement, RadioProps>(
  (
    {
      label,
      error,
      helperText,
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
            type="radio"
            className={[
              styles.radio,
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
          <span className={styles.radio_dot} aria-hidden="true" />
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

Radio.displayName = "Radio";

/**
 * RadioGroup component — container for managing radio button groups
 *
 * Use when: you need to group multiple radio buttons together with a legend.
 * Provides semantic HTML with fieldset + legend for accessibility.
 */

export interface RadioGroupProps
  extends React.FieldsetHTMLAttributes<HTMLFieldSetElement> {
  legend: string;
  children: React.ReactNode;
  error?: string;
  helperText?: string;
  disabled?: boolean;
}

export const RadioGroup = React.forwardRef<HTMLFieldSetElement, RadioGroupProps>(
  (
    {
      legend,
      children,
      error,
      helperText,
      disabled = false,
      className,
      ...props
    },
    ref
  ) => {
    const hasError = Boolean(error && error.length > 0);
    const groupId = props.id || `radio-group-${Math.random().toString(36).slice(2, 9)}`;

    return (
      <fieldset
        ref={ref}
        className={[styles.group, className].filter(Boolean).join(" ")}
        disabled={disabled}
        {...props}
      >
        <legend className={styles.legend}>{legend}</legend>
        <div className={styles.options}>{children}</div>
        {helperText && !hasError && (
          <p className={styles["helper-text"]} id={`${groupId}-helper`}>
            {helperText}
          </p>
        )}
        {hasError && (
          <p className={styles["error-text"]} id={`${groupId}-error`}>
            {error}
          </p>
        )}
      </fieldset>
    );
  }
);

RadioGroup.displayName = "RadioGroup";
