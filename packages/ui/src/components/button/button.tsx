"use client";

import React from "react";
import type { LucideIcon } from "lucide-react";
import styles from "./button.module.css";

/**
 * `danger` no es «primario pero rojo».
 *
 * Se dibuja con la familia de feedback —superficie, borde y texto de peligro—
 * y NO con relleno solido, por dos razones que se sostienen solas:
 *
 *  · **Contraste garantizado en los dos temas.** El par
 *    `--vt-sem-fb-danger-text` sobre `--vt-sem-fb-danger-surface` YA lo vigila
 *    `scripts/check-contrast.mjs`. Un relleno solido tendria que usar
 *    `--vt-sem-fb-danger-solid`, que en claro es un rojo oscuro y en oscuro un
 *    rojo CLARO: el texto encima tendria que cambiar de color con el tema, y
 *    ese par no lo mide nadie.
 *  · **Jerarquia.** «Terminar convenio» o «Retirar» no deben ser lo mas
 *    llamativo de la pantalla. Tienen que ser inconfundibles, que no es lo
 *    mismo que dominantes. Lo irreversible se confirma en un modal (CLAUDE.md);
 *    el boton solo tiene que decir de que color es el riesgo antes de pulsarlo.
 */
type Variant = "primary" | "secondary" | "tertiary" | "danger";
type Size = "comfortable" | "compact" | "lg";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  /**
   * La acción que este botón disparó sigue en curso.
   *
   * NO es un `disabled` nativo (issue 338). Un control que se deshabilita con el
   * foco puesto lo suelta: medido en Chromium, en cada guardado el foco pasaba
   * por <body>, y con un lector de pantalla eso es volver al principio del
   * documento. En `loading` el botón lleva `aria-disabled="true"` y
   * `aria-busy="true"`, CONSERVA el foco y sigue en el orden de tabulación.
   *
   * Lo que el `disabled` nativo hacía de paso —impedir la segunda activación—
   * lo hace el botón mismo: mientras dura, el clic se anula y no llega ni a
   * `onClick` ni a quien lo envuelve. Eso cubre el ratón, Enter y Espacio
   * (los dos acaban en un clic) y, con `type="submit"`, también el envío del
   * formulario: anular el clic de un botón de envío anula el envío, y el Enter
   * desde un campo pasa por un clic que el navegador manda al botón por
   * defecto del formulario.
   *
   * LO QUE NO CUBRE: un envío que no pase por este botón —`requestSubmit()`,
   * u otro botón de envío antes que éste en el formulario—. Un `onSubmit` que
   * escriba debe volver temprano si ya está enviando; no se apoya sólo en esto.
   *
   * Con `disabled` y `loading` a la vez manda `loading`: es el
   * `disabled={!listo || guardando}` de las pantallas, y si el nativo ganara,
   * el foco se seguiría perdiendo justo al guardar.
   */
  loading?: boolean;
  /**
   * Icono a la izquierda del rotulo. Es el COMPONENTE, no un elemento ya
   * construido: `iconStart={Save}`, no `iconStart={<Save />}`. Asi el boton
   * decide el tamano y el `aria-hidden`, y ningun consumidor puede colar un
   * icono de 32px ni uno que se anuncie al lector de pantalla.
   */
  iconStart?: LucideIcon;
  /** Icono a la derecha. Para «continuar», «abrir en otra pantalla» y poco mas. */
  iconEnd?: LucideIcon;
  children?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "comfortable",
      loading = false,
      disabled = false,
      type = "button",
      className,
      iconStart: IconStart,
      iconEnd: IconEnd,
      children,
      onClick,
      ...props
    },
    ref
  ) => {
    /** En `loading` el clic se anula aquí: ni `onClick`, ni envío, ni burbuja. */
    const negarActivacion = (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
    };

    /*
     * Un boton SOLO de icono no dice nada por si mismo: sin rotulo visible, el
     * unico nombre accesible posible es `aria-label`. Aqui se avisa en
     * desarrollo en vez de dejar pasar un control mudo hasta que lo cace axe en
     * una pantalla cualquiera. No se lanza: romper la pantalla por una etiqueta
     * que falta es peor que la etiqueta que falta.
     */
    const soloIcono = !children && (IconStart || IconEnd);
    if (
      process.env.NODE_ENV !== "production" &&
      soloIcono &&
      !props["aria-label"] &&
      !props["aria-labelledby"]
    ) {
      console.warn(
        "Button: un boton solo con icono necesita aria-label; sin el, quien usa " +
          "lector de pantalla oye «boton» y nada mas.",
      );
    }

    const classes = [
      styles.button,
      styles[`variant-${variant}`],
      styles[`size-${size}`],
      loading ? styles.loading : "",
      soloIcono ? styles["solo-icono"] : "",
      className,
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <button
        ref={ref}
        className={classes}
        {...props}
        type={type}
        data-vt-density={size === "compact" ? "compact" : undefined}
        disabled={disabled && !loading}
        aria-disabled={loading ? true : props["aria-disabled"]}
        aria-busy={loading || undefined}
        onClick={loading ? negarActivacion : onClick}
      >
        {loading && (
          <span className={styles.spinner} aria-hidden="true" />
        )}
        {/*
          * Los iconos son decorativos y el rotulo es el nombre accesible. Con
          * `loading` el de la izquierda cede el sitio al girador: dos glifos a
          * la vez a la izquierda del texto no significan nada.
          */}
        {IconStart && !loading && (
          <IconStart className={styles.icon} aria-hidden="true" focusable="false" />
        )}
        {children != null && children !== "" && (
          <span className={styles.label}>{children}</span>
        )}
        {IconEnd && (
          <IconEnd className={styles.icon} aria-hidden="true" focusable="false" />
        )}
      </button>
    );
  }
);

Button.displayName = "Button";

/**
 * Apariencia de boton para un elemento que NO es un boton.
 *
 * Existe por un caso concreto y repetido: «Registrar necesidad» y «Elegir
 * contexto» NAVEGAN. Navegar es un enlace, no un boton — se abre en otra
 * pestana, se copia, se marca como favorito y el lector de pantalla lo anuncia
 * como «enlace», que es lo que es. Envolverlo en `<Button onClick={push}>` para
 * que se vea bien seria cambiar la semantica por la pintura.
 *
 * Lo que hacia `apps/web` en su lugar era peor: copiar la hoja del boton en un
 * `.module.css` de pagina —`.btn`, `.btnPrimary`, `.btnSecondary`— y dejarla
 * desviarse sola. Esa copia no tenia `size`, no tenia `tertiary` ni `danger`, y
 * su `:focus-visible` se mantenia a mano.
 *
 * Devuelve props para esparcir sobre el `<Link>`/`<a>` del router del
 * consumidor, no un componente: `packages/ui` no conoce Next y no debe.
 *
 *   <Link href="/needs/new" {...buttonLinkProps()}>Registrar necesidad</Link>
 *
 * No incluye `disabled`: un enlace no se deshabilita. Si la accion puede estar
 * vetada, el control correcto es un `<Button disabled>` — o directamente no
 * dibujar el enlace, que es lo que hace `mi-trabajo` con `canRegisterNeed`.
 */
export interface ButtonLinkAppearance {
  variant?: Variant;
  size?: Size;
  className?: string;
}

export function buttonLinkProps({
  variant = "primary",
  size = "comfortable",
  className,
}: ButtonLinkAppearance = {}): {
  className: string;
  "data-vt-density": "compact" | undefined;
} {
  return {
    className: [
      styles.button,
      styles[`variant-${variant}`],
      styles[`size-${size}`],
      className,
    ]
      .filter(Boolean)
      .join(" "),
    "data-vt-density": size === "compact" ? "compact" : undefined,
  };
}
