"use client";

import React, { useState, useRef, useCallback, useMemo, useImperativeHandle } from "react";
import styles from "./combobox.module.css";
import { FieldLabel } from "../required-mark/required-mark";
import { describedBy } from "../required-mark/described-by";
import { invalido } from "../required-mark/invalido";

export interface ComboboxOption {
  value: string;
  label: string;
  disabled?: boolean;
}

type Size = "comfortable" | "compact";

export interface ComboboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> {
  size?: Size;
  options: ComboboxOption[];
  value?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  label?: string;
  error?: string;
  disabled?: boolean;
  clearable?: boolean;
}

export const Combobox = React.forwardRef<HTMLInputElement, ComboboxProps>(
  (
    {
      size = "comfortable",
      options = [],
      value = "",
      onValueChange,
      placeholder = "Buscar...",
      label,
      error,
      disabled = false,
      clearable = false,
      "aria-describedby": ariaDescribedByConsumidor,
      "aria-invalid": ariaInvalidConsumidor,
      ...props
    },
    ref
  ) => {
  const generatedId = React.useId();
  const inputId = props.id ?? generatedId;
  const listboxId = `${inputId}-listbox`;
  const [isOpen, setIsOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

    useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);

    const selectedOption = useMemo(
      () => options.find((opt) => opt.value === value),
      [value, options]
    );

    const filteredOptions = useMemo(() => {
      if (!searchValue) return options;
      const lower = searchValue.toLowerCase();
      return options.filter((opt) =>
        opt.label.toLowerCase().includes(lower)
      );
    }, [searchValue, options]);

    const handleInputChange = useCallback(
      (e: React.ChangeEvent<HTMLInputElement>) => {
        setSearchValue(e.target.value);
        setIsOpen(true);
        setActiveIndex(null);
      },
      []
    );

    const handleOptionSelect = useCallback(
      (optionValue: string) => {
        onValueChange?.(optionValue);
        setSearchValue("");
        setIsOpen(false);
        setActiveIndex(null);
      },
      [onValueChange]
    );

    const handleClear = useCallback(() => {
      onValueChange?.("");
      setSearchValue("");
      setIsOpen(false);
      setActiveIndex(null);
      inputRef.current?.focus();
    }, [onValueChange]);

    const findNextEnabledIndex = useCallback(
      (startIndex: number, direction: 1 | -1) => {
        if (filteredOptions.length === 0) return null;

        let index = startIndex;
        for (let attempt = 0; attempt < filteredOptions.length; attempt += 1) {
          index = (index + direction + filteredOptions.length) % filteredOptions.length;
          if (!filteredOptions[index].disabled) {
            return index;
          }
        }

        return null;
      },
      [filteredOptions]
    );

    const firstEnabledIndex = useCallback(() => {
      const index = filteredOptions.findIndex((option) => !option.disabled);
      return index === -1 ? null : index;
    }, [filteredOptions]);

    const lastEnabledIndex = useCallback(() => {
      for (let index = filteredOptions.length - 1; index >= 0; index -= 1) {
        if (!filteredOptions[index].disabled) {
          return index;
        }
      }
      return null;
    }, [filteredOptions]);

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Escape") {
          setIsOpen(false);
          setActiveIndex(null);
          return;
        }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          setIsOpen(true);
          setActiveIndex((current) => {
            const start =
              current === null
                ? e.key === "ArrowDown"
                  ? -1
                  : filteredOptions.length
                : current;
            return findNextEnabledIndex(start, e.key === "ArrowDown" ? 1 : -1);
          });
          return;
        }
        if (e.key === "Home") {
          e.preventDefault();
          setIsOpen(true);
          setActiveIndex(firstEnabledIndex());
          return;
        }
        if (e.key === "End") {
          e.preventDefault();
          setIsOpen(true);
          setActiveIndex(lastEnabledIndex());
          return;
        }
        if (e.key === "Enter" && isOpen && activeIndex !== null) {
          e.preventDefault();
          const option = filteredOptions[activeIndex];
          if (option && !option.disabled) {
            handleOptionSelect(option.value);
          }
        }
      },
      [
        activeIndex,
        filteredOptions,
        findNextEnabledIndex,
        firstEnabledIndex,
        handleOptionSelect,
        isOpen,
        lastEnabledIndex,
      ]
    );

    React.useEffect(() => {
      if (activeIndex === null) return;
      const option = filteredOptions[activeIndex];
      if (!option || option.disabled) {
        setActiveIndex(null);
      }
    }, [activeIndex, filteredOptions]);

    React.useEffect(() => {
      const handleClickOutside = (event: MouseEvent) => {
        if (
          containerRef.current &&
          !containerRef.current.contains(event.target as Node)
        ) {
          setIsOpen(false);
        }
      };

      document.addEventListener("mousedown", handleClickOutside);
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
      };
    }, []);

    const hasError = Boolean(error && error.length > 0);
    const showClearButton = clearable && value && !disabled;

    return (
      <div className={styles.container} ref={containerRef}
        onBlur={(event) => {
          // El clic en una opción puede mover el foco dentro antes de onClick.
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setIsOpen(false);
            setActiveIndex(null);
          }
        }}>
        {label && (
          <FieldLabel htmlFor={inputId} className={styles.label} required={props.required}>
            {label}
          </FieldLabel>
        )}
        <div
          className={`${styles.wrapper} ${styles[`size-${size}`]}`}
          data-vt-density={size === "compact" ? "compact" : undefined}
        >
          <input
            ref={inputRef}
            {...props}
            id={inputId}
            role="combobox"
            type="text"
            className={styles.input}
            value={selectedOption ? selectedOption.label : searchValue}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            onFocus={() => setIsOpen(true)}
            placeholder={placeholder}
            disabled={disabled}
            aria-invalid={invalido(hasError, ariaInvalidConsumidor)}
            aria-describedby={describedBy(
              ariaDescribedByConsumidor,
              hasError && `${inputId}-error`,
            )}
            aria-haspopup="listbox"
            aria-autocomplete="list"
            aria-expanded={isOpen}
            aria-controls={listboxId}
            aria-activedescendant={
              isOpen && activeIndex !== null
                ? `${inputId}-option-${filteredOptions[activeIndex]?.value}`
                : undefined
            }
          />
          {showClearButton && (
            <button
              type="button"
              className={styles["clear-button"]}
              onClick={handleClear}
              disabled={disabled}
              aria-label="Clear selection"
              tabIndex={-1}
            >
              ✕
            </button>
          )}
          <span className={styles["dropdown-icon"]} aria-hidden="true">
            ▼
          </span>
        </div>
        {isOpen && filteredOptions.length > 0 && (
          <ul className={styles.listbox} role="listbox" id={listboxId}>
            {filteredOptions.map((option) => (
              <li
                key={option.value}
                id={`${inputId}-option-${option.value}`}
                aria-disabled={option.disabled || undefined}
              >
                <button
                  type="button"
                  className={`${styles.option} ${
                    option.value === value ? styles.selected : ""
                  } ${option.disabled ? styles.disabled : ""}`}
                  onClick={() => handleOptionSelect(option.value)}
                  disabled={option.disabled}
                  role="option"
                  aria-selected={option.value === value}
                  tabIndex={-1}
                >
                  {option.label}
                </button>
              </li>
            ))}
          </ul>
        )}
        {isOpen && filteredOptions.length === 0 && (
          <div className={styles["no-results"]}>Sin resultados</div>
        )}
        {hasError && (
          <p className={styles["error-text"]} id={`${inputId}-error`}>
            {error}
          </p>
        )}
      </div>
    );
  }
);

Combobox.displayName = "Combobox";
