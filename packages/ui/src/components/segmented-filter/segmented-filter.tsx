import React from "react";
import { Button } from "../button/button";
import styles from "./segmented-filter.module.css";

export interface SegmentedFilterOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedFilterProps<T extends string> {
  /** Nombre del grupo; el lector de pantalla lo anuncia antes de las opciones. */
  label: string;
  options: readonly SegmentedFilterOption<T>[];
  /** Opción aplicada; `null` cuando no hay filtro (segmento `allLabel`). */
  value: T | null;
  onChange: (value: T | null) => void;
  /** Si se da, añade al principio un segmento que quita el filtro. */
  allLabel?: string;
  size?: "comfortable" | "compact";
  className?: string;
}

/**
 * Úsalo para 2–6 opciones excluyentes que filtran una vista y cuya opción aplicada
 * debe verse sin abrir nada. No lo uses para acciones, para más de seis opciones
 * (usa Select) ni para navegar entre páginas (usa enlaces).
 */
export function SegmentedFilter<T extends string>({
  label,
  options,
  value,
  onChange,
  allLabel,
  size = "compact",
  className,
}: SegmentedFilterProps<T>) {
  const segmento = (key: string, texto: string, activo: boolean, elegir: () => void) => (
    <Button
      key={key}
      type="button"
      variant={activo ? "secondary" : "tertiary"}
      size={size}
      aria-pressed={activo}
      className={`${styles.segmento} vt-focus-inset`}
      onClick={(e) => {
        const grupo = e.currentTarget.closest('[role="group"]');
        elegir();
        /*
         * Tras cambiar el filtro el árbol padre suele rematar (lista/skeleton)
         * y el foco cae a <body>, que Chrome desplaza al inicio. Enter/Espacio
         * disparan este mismo click. Se recupera el segmento activo sin scroll,
         * tras el commit de React (doble rAF: layout + paint).
         */
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const vivo = grupo?.querySelector(
              'button[aria-pressed="true"]',
            ) as HTMLButtonElement | null;
            vivo?.focus({ preventScroll: true });
          });
        });
      }}
    >
      {texto}
    </Button>
  );

  return (
    <span role="group" aria-label={label} className={[styles.grupo, className].filter(Boolean).join(" ")}>
      {allLabel !== undefined && segmento("__todas", allLabel, value === null, () => onChange(null))}
      {options.map((o) => segmento(o.value, o.label, value === o.value, () => onChange(o.value)))}
    </span>
  );
}
