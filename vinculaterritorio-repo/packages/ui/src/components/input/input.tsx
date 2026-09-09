"use client";

import React, { useState } from "react";
import styles from "./input.module.css";

type Variant = "primary" | "secondary" | "tertiary";
type Size = "comfortable" | "compact";
type InputType =
  | "text"
  | "password"
  | "email"
  | "tel"
  | "number"
  | "search"
  | "url";

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> {
  variant?: Variant;
  size?: Size;
  type?: InputType;
  label?: string;
  error?: string;
  loading?: boolean;
  icon?: React.ReactNode;
  clearable?: boolean;
  onClear?: () => void;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      variant = "primary",
      size = "comfortable",
      type = "text",
      label,
      error,
      loading = false,
      disabled = false,
      readOnly = false,
      icon,
      clearable = false,
      onClear,
      value,
      onChange,
      className,
      ...props
    },
    ref
  ) => {
    const [isClearing, setIsClearing] = useState(false);

    const baseClass = styles.input;
    const variantClass = styles[`variant-${variant}`];
    const sizeClass = styles[`size-${size}`];
    const stateClasses = [
      loading ? styles.loading : "",
      error ? styles.error : "",
      readOnly ? styles.readonly : "",
    ]
      .filter(Boolean)
      .join(" ");

    const wrapperClasses = [
      styles.wrapper,
      sizeClass,
      variantClass,
      loading ? styles.loading : "",
      error ? styles.error : "",
      readOnly ? styles.readonly : "",
      disabled ? styles.disabled : "",
    ]
      .filter(Boolean)
      .join(" ");

    const handleClear = () => {
      setIsClearing(true);
      setTimeout(() => setIsClearing(false), 100);
      onClear?.();
    };

    const showClearButton =
      clearable &&
      !loading &&
      !disabled &&
      !readOnly &&
      value &&
      String(value).length > 0;

    const hasError = Boolean(error && error.length > 0);

    return (
      <div className={styles.container}>
        {label && (
          <label htmlFor={props.id} className={styles.label}>
            {label}
          </label>
        )}
        <div className={wrapperClasses}>
          {icon && <span className={styles.icon}>{icon}</span>}
          <input
            ref={ref}
            type={type}
            className={[baseClass, variantClass, stateClasses, className]
              .filter(Boolean)
              .join(" ")}
            disabled={disabled || loading}
            readOnly={readOnly}
            value={value}
            onChange={onChange}
            {...props}
            aria-invalid={hasError}
            aria-describedby={hasError ? `${props.id}-error` : undefined}
          />
          {loading && (
            <span className={styles.spinner} aria-hidden="true">
              ◈
            </span>
          )}
          {showClearButton && (
            <button
              type="button"
              className={styles["clear-button"]}
              onClick={handleClear}
              disabled={disabled || loading}
              aria-label="Clear input"
            >
              ✕
            </button>
          )}
        </div>
        {hasError && (
          <p className={styles["error-text"]} id={`${props.id}-error`}>
            {error}
          </p>
        )}
      </div>
    );
  }
);

Input.displayName = "Input";
