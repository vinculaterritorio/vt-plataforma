"use client";

import React from "react";
import styles from "./input.module.css";
import { FieldLabel } from "../required-mark/required-mark";
import { describedBy } from "../required-mark/described-by";
import { invalido } from "../required-mark/invalido";

type Variant = "primary" | "secondary" | "tertiary";
type Size = "comfortable" | "compact";
type InputType =
  | "text"
  | "password"
  | "email"
  | "tel"
  | "number"
  | "search"
  | "url"
  // Las fechas comprometidas de un hito (M05 RF-005) se escriben aqui. El
  // selector nativo del navegador ya respeta el idioma y el teclado del
  // dispositivo; un campo de texto obligaria a inventar un formato y a
  // validarlo dos veces.
  | "date";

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
      "aria-describedby": ariaDescribedByConsumidor,
      "aria-invalid": ariaInvalidConsumidor,
      ...props
    },
    ref
  ) => {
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
    ]
      .filter(Boolean)
      .join(" ");

    // `isClearing` vivía aquí: se ponía a true y a false 100 ms después, y no
    // lo leía nadie —tampoco había clase `clearing` en el CSS—. Eran dos
    // renders de más por cada limpieza y un temporizador capaz de dispararse
    // sobre un componente ya desmontado. Lo encontró el lint el 06-09-2026, la
    // primera vez que alguien miró este paquete.
    const handleClear = () => {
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
          <FieldLabel htmlFor={props.id} className={styles.label} required={props.required}>
            {label}
          </FieldLabel>
        )}
        {/* `data-vt-density` re-declara `--vt-density-control` en este
            envoltorio, que es el mismo mecanismo que usa `Button`. Antes la
            densidad de este control la fijaba una clase con el alto escrito a
            mano, y por eso un campo compacto y un boton comodo podian acabar en
            la misma fila midiendo distinto. */}
        <div
          className={wrapperClasses}
          data-vt-density={size === "compact" ? "compact" : undefined}
        >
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
            aria-invalid={invalido(hasError, ariaInvalidConsumidor)}
            aria-describedby={describedBy(
              ariaDescribedByConsumidor,
              hasError && `${props.id}-error`,
            )}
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
