import React from "react";
import { ChevronDown } from "lucide-react";
import styles from "./select.module.css";
import { FieldLabel } from "../required-mark/required-mark";
import { describedBy } from "../required-mark/described-by";
import { invalido } from "../required-mark/invalido";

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
  /** <select> nativo no soporta readonly: el componente lo emula (CU11-1). */
  readOnly?: boolean;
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
      defaultValue,
      onChange,
      className,
      "aria-describedby": ariaDescribedByConsumidor,
      "aria-invalid": ariaInvalidConsumidor,
      ...props
    },
    ref
  ) => {
    // Con placeholder y sin valor controlado ni defaultValue, el select debe
    // mostrar el placeholder (option value="") como selección inicial.
    const resolvedDefaultValue =
      placeholder !== undefined && value === undefined && defaultValue === undefined
        ? ""
        : defaultValue;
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
          <select
            ref={ref}
            className={[baseClass, variantClass, stateClasses, className]
              .filter(Boolean)
              .join(" ")}
            disabled={disabled}
            value={value}
            defaultValue={resolvedDefaultValue}
            // CU11-1: readOnly REAL — un <select> nativo no lo soporta, así que
            // se impide la mutación de verdad: cualquier cambio se REVIERTE al
            // valor fijado (no basta preventDefault: los AT/tests mutan el DOM),
            // el dropdown no se abre y las teclas de selección se bloquean
            // (Tab/Escape siguen libres). aria-readonly deja de mentir al AT.
            onChange={
              readOnly
                ? (e) => {
                    const fixed =
                      value !== undefined
                        ? String(value)
                        : resolvedDefaultValue !== undefined
                          ? String(resolvedDefaultValue)
                          : "";
                    e.currentTarget.value = fixed;
                  }
                : onChange
            }
            onMouseDown={readOnly ? (e) => e.preventDefault() : props.onMouseDown}
            onKeyDown={
              readOnly
                ? (e) => {
                    // Shift+Tab conserva key === "Tab": la navegación sale libre.
                    if (e.key !== "Tab" && e.key !== "Escape") e.preventDefault();
                  }
                : props.onKeyDown
            }
            aria-invalid={invalido(hasError, ariaInvalidConsumidor)}
            aria-readonly={readOnly || undefined}
            /*
             * El texto de ayuda TAMBIEN se anuncia, y hasta el 13-09-2026 no se
             * anunciaba.
             *
             * `helpText` se pintaba con `id={props.id}-help` y ese identificador
             * no lo apuntaba nadie: existia en el DOM, se veia en pantalla y era
             * invisible para un lector de pantalla. La frase que explica por que
             * este campo se comporta como se comporta —justo la que hace falta
             * cuando no puedes ver el formulario— se perdia entera.
             *
             * Se resuelve como una lista porque puede haber ayuda Y error a la
             * vez conceptualmente; hoy la ayuda se oculta cuando hay error
             * (`helpText && !hasError` mas abajo), asi que solo uno de los dos
             * id existe en el DOM y se filtra el que no.
             */
            aria-describedby={
              describedBy(
                ariaDescribedByConsumidor,
                helpText && !hasError && `${props.id}-help`,
                hasError && `${props.id}-error`,
              )
            }
            {...props}
          >
            {placeholder && (
              <option value="" disabled>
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
          {/*
            * Chevron de verdad, no el caracter ▼.
            *
            * Hasta el 13-09-2026 esto era un glifo de texto U+25BC a 10px. Tres
            * problemas, y ninguno es de gusto: se dibuja con la fuente, asi que
            * cambia de forma y de peso segun la plataforma; no tiene trazo, asi
            * que a 10px se ve como una mancha; y no se parece a ningun otro
            * chevron del producto —el del selector de contexto de la barra
            * superior ya es Lucide—, de modo que dos controles que hacen lo
            * mismo se anunciaban distinto.
            */}
          <ChevronDown className={styles.chevron} aria-hidden="true" focusable="false" />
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
