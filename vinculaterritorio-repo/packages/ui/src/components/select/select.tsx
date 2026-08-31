import React from "react";
import styles from "./select.module.css";

type Variant = "primary" | "secondary" | "tertiary";
type Size = "comfortable" | "compact";

/**
 * Select component — native HTML select wrapper
 *
 * Use when: presenting a predefined list of options (static or from a server).
 * Don't use for: dynamic filtering (use Combobox instead), custom styling on options.
 *
 * States: rest, hover, focus, disabled, error, readonly
 * Densities: comfortable (40px) and compact (32px)
 * Themes: light and dark, verified by check:contrast
 *
 * Note: The advanced Combobox component (with search, filtering, and context-aware
 * options) is in Tanda 2. This Select is for simple, static lists.
 */

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  variant?: Variant;
  size?: Size;
  label?: string;
  error?: string;
  placeholder?: string;
  options: SelectOption[];
  helpText?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      variant = "primary",
      size = "comfortable",
      label,
      error,
      placeholder,
      options,
      disabled = false,
      readOnly = false,
      helpText,
      value,
      onChange,
      className,
      ...props
    },
    ref
  ) => {
    const baseClass = styles.select;
    const variantClass = styles[`variant-${variant}`];
    const sizeClass = styles[`size-${size}`];
    const stateClasses = [
      error ? styles.error : "",
      readOnly ? styles.readonly : "",
    ]
      .filter(Boolean)
      .join(" ");

    const wrapperClasses = [styles.wrapper, sizeClass]
      .filter(Boolean)
      .join(" ");

    const hasError = error && error.length > 0;

    return (
      <div className={styles.container}>
        {label && (
          <label htmlFor={props.id} className={styles.label}>
            {label}
          </label>
        )}
        <div className={wrapperClasses}>
          <select
            ref={ref}
            className={[baseClass, variantClass, stateClasses, className]
              .filter(Boolean)
              .join(" ")}
            disabled={disabled}
            value={value}
            onChange={onChange}
            aria-invalid={hasError}
            aria-describedby={
              hasError ? `${props.id}-error` : undefined
            }
            {...props}
          >
            {placeholder && (
              <option value="" disabled defaultValue="">
                {placeholder}
              </option>
            )}
            {options.map((option) => (
              <option
                key={option.value}
                value={option.value}
                disabled={option.disabled}
              >
                {option.label}
              </option>
            ))}
          </select>
          <span className={styles.chevron} aria-hidden="true">
            ▼
          </span>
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

Select.displayName = "Select";
