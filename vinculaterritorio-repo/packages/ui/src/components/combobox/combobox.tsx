"use client";

import React, { useState, useRef, useCallback, useMemo, useImperativeHandle } from "react";
import styles from "./combobox.module.css";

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
      ...props
    },
    ref
  ) => {
    const [isOpen, setIsOpen] = useState(false);
    const [searchValue, setSearchValue] = useState("");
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
      },
      []
    );

    const handleOptionSelect = useCallback(
      (optionValue: string) => {
        onValueChange?.(optionValue);
        setSearchValue("");
        setIsOpen(false);
      },
      [onValueChange]
    );

    const handleClear = useCallback(() => {
      onValueChange?.("");
      setSearchValue("");
      setIsOpen(false);
      inputRef.current?.focus();
    }, [onValueChange]);

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Escape") {
          setIsOpen(false);
          return;
        }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          setIsOpen(true);
        }
      },
      []
    );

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
      <div className={styles.container} ref={containerRef}>
        {label && (
          <label htmlFor={props.id} className={styles.label}>
            {label}
          </label>
        )}
        <div className={`${styles.wrapper} ${styles[`size-${size}`]}`}>
          <input
            ref={inputRef}
            type="text"
            className={styles.input}
            value={selectedOption ? selectedOption.label : searchValue}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            onFocus={() => setIsOpen(true)}
            placeholder={placeholder}
            disabled={disabled}
            aria-invalid={hasError}
            aria-describedby={hasError ? `${props.id}-error` : undefined}
            aria-haspopup="listbox"
            {...props}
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
          <ul className={styles.listbox} role="listbox">
            {filteredOptions.map((option) => (
              <li key={option.value}>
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
          <p className={styles["error-text"]} id={`${props.id}-error`}>
            {error}
          </p>
        )}
      </div>
    );
  }
);

Combobox.displayName = "Combobox";
