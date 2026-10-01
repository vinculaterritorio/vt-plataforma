import React from "react";
import styles from "./required-mark.module.css";

/**
 * Marca de campo obligatorio — el UNICO mecanismo del sistema para decirlo.
 *
 * Use when: un campo que el API rechaza vacio. No se escribe a mano: se pasa
 * `required` a `Input`, `Textarea`, `Select` o `Combobox` y el componente pinta
 * la marca junto a la etiqueta y pone `required` en el control nativo, que es lo
 * que anuncia «obligatorio» al lector de pantalla.
 * Don't use for: un campo que el API acepta vacio (un borrador sin titulo sigue
 * siendo un borrador: `/needs/new`), ni un desplegable sin opcion vacia, que no
 * se puede dejar en blanco. Tampoco para estados de error: eso es `error`.
 *
 * Por que la marca va FUERA del `<label>`: dentro, el asterisco pasaba a formar
 * parte del nombre accesible y del texto de la etiqueta («Titulo *»), y el
 * lector leia «Titulo asterisco». Fuera y con `aria-hidden`, el nombre sigue
 * siendo «Titulo» y lo obligatorio lo dice el atributo nativo.
 *
 * El color no es el portador: es la forma (el asterisco) y la leyenda. Color
 * secundario, no el de peligro: todavia no ha fallado nada.
 */
export function RequiredMark() {
  return (
    <span className={styles.marca} aria-hidden="true" data-vt-obligatorio="">
      *
    </span>
  );
}

export interface FieldLabelProps {
  htmlFor?: string;
  className?: string;
  required?: boolean;
  children: React.ReactNode;
}

/**
 * La etiqueta de un campo con su marca de obligatorio, si la lleva. Interno de
 * los componentes de formulario; se exporta para el `<input type="file">` u
 * otro control nativo que no tenga componente propio.
 */
export function FieldLabel({ htmlFor, className, required, children }: FieldLabelProps) {
  const label = (
    <label htmlFor={htmlFor} className={className}>
      {children}
    </label>
  );
  if (!required) return label;
  return (
    <span className={styles.fila}>
      {label}
      <RequiredMark />
    </span>
  );
}

export type RequiredLegendProps = React.HTMLAttributes<HTMLParagraphElement>;

/**
 * La leyenda que explica el asterisco. Una vez por formulario, arriba, antes del
 * primer campo (WCAG 3.3.2, tecnica H90). El asterisco de la leyenda NO va
 * oculto: es la definicion, y sin el la frase no dice nada.
 */
export function RequiredLegend({ className, ...props }: RequiredLegendProps) {
  return (
    <p className={[styles.leyenda, className].filter(Boolean).join(" ")} {...props}>
      Los campos marcados con <span className={styles.marca}>*</span> son obligatorios.
    </p>
  );
}
