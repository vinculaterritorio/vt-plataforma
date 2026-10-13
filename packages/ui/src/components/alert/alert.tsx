"use client";

import React from "react";
import { CircleCheck, CircleX, Info, TriangleAlert, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "../button/button";
import styles from "./alert.module.css";

type Variant = "success" | "warning" | "danger" | "info";
type Size = "comfortable" | "compact";

export interface AlertProps {
  variant?: Variant;
  size?: Size;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  children?: React.ReactNode;
  dismissible?: boolean;
  onDismiss?: () => void;
  /**
   * Cómo lo anuncia un lector de pantalla. `alert` interrumpe (errores, lo
   * urgente); `status` espera a que termine lo que se está leyendo (una
   * confirmación de que algo salió bien).
   *
   * Por defecto `alert`, que es lo que este componente hacía siempre y lo que
   * esperan sus usos actuales. Pero una confirmación anunciada como `alert`
   * interrumpe a la persona para decirle que todo fue bien: lo midió QA en
   * `/admin/memberships` (la issue 255). Úsalo con `status` para éxitos e
   * informaciones que no requieren actuar.
   */
  role?: "alert" | "status";
  /**
   * Nivel del encabezado del título. Por defecto 3, como siempre. Un aviso
   * puesto justo bajo el `<h1>` de una página con `h3` salta un nivel, y axe
   * lo marca (`heading-order`, medido en `/admin/memberships`, la issue 255): ahí va 2.
   *
   * `"none"`: el título NO es un encabezado; se pinta igual, como párrafo. Es
   * para el aviso que va ANTES del `<h1>` de la página (la issue 337). Ahí no
   * hay nivel bueno: con `h2` queda un apartado por delante del título de la
   * pantalla, colgando de nada, y quien navega por encabezados lo encuentra
   * antes que la página. `axe` no lo marca —sólo mira que no se salte un nivel
   * al bajar—, así que no esperes a que lo diga él. El aviso se sigue
   * anunciando entero por su `role`.
   */
  headingLevel?: 2 | 3 | 4 | "none";
  /**
   * Adónde va el foco al cerrar el aviso con su botón (la issue 270). Un elemento o
   * una ref. Úsalo cuando el aviso tiene un origen claro —el botón cuya acción
   * lo produjo— y quieres que el foco vuelva ahí.
   *
   * Sin él, el destino es, por orden y sólo si sigue en el documento:
   *  1. el elemento que tenía el foco justo antes de que entrara en el aviso;
   *  2. el antepasado más cercano que admite foco (`tabindex`, como el
   *     contenedor de avisos de `useAvisoConFoco`);
   *  3. `main#contenido`, y si no existe, el primer `<main>`.
   *
   * El aviso nunca toma el foco al montarse: eso lo decide quien lo pinta.
   */
  returnFocusTo?: HTMLElement | React.RefObject<HTMLElement | null> | null;
}

type Destino = AlertProps["returnFocusTo"];

function resolverDestino(destino: Destino): HTMLElement | null {
  if (!destino) return null;
  if (destino instanceof HTMLElement) return destino;
  return destino.current ?? null;
}

/** ¿Sigue en el documento, fuera del aviso y puede recibir foco por programa? */
function sirve(el: Element | null | undefined, aviso: HTMLElement | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (!el.isConnected) return false;
  if (el === document.body || el === document.documentElement) return false;
  if (aviso && aviso.contains(el)) return false;
  if (el.closest("[inert]")) return false;
  if (el.matches(":disabled")) return false;
  return true;
}

function antepasadoEnfocable(aviso: HTMLElement): HTMLElement | null {
  let el = aviso.parentElement;
  while (el && el !== document.body) {
    if (el.hasAttribute("tabindex")) return el;
    el = el.parentElement;
  }
  return null;
}

function mezclarRefs<T>(...refs: Array<React.Ref<T> | undefined>) {
  return (valor: T | null) => {
    for (const r of refs) {
      if (typeof r === "function") r(valor);
      else if (r) (r as React.MutableRefObject<T | null>).current = valor;
    }
  };
}

/**
 * Iconografia: Lucide (CLAUDE.md § Sistema visual).
 *
 * Esto eran cuatro glifos de texto —«✓ ⚠ ✕ ℹ»— dibujados con `font-size:18px`
 * y `font-weight:700`. Tres problemas que no se ven en una captura:
 *
 *  · CLAUDE.md prohibe los emojis como iconografia y fija Lucide. Un glifo
 *    tipografico no es un emoji, pero se comporta igual de mal: lo dibuja la
 *    fuente del sistema, no el sistema de diseno. En Windows «⚠» se renderiza a
 *    color y con otra caja optica que «✓»; los cuatro no casaban entre si.
 *  · El grosor no lo controlaba nadie. `stroke-width` es el mismo que el del
 *    Button porque ahora es el mismo tipo de objeto.
 *  · «✕» de peligro y «✕» de cerrar eran EL MISMO caracter con dos
 *    significados en la misma caja. Ahora son `CircleX` y `X`.
 *
 * El color y el contraste no cambian: los siguen poniendo `.variant-* .icon`
 * sobre `--vt-sem-fb-*-solid`, que es lo que `check-contrast.mjs` ya vigila.
 */
const ICONO: Record<Variant, LucideIcon> = {
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleX,
  info: Info,
};

export const Alert = React.forwardRef<HTMLDivElement, AlertProps>(
  (
    {
      variant = "info",
      size = "comfortable",
      title,
      description,
      action,
      children,
      dismissible = false,
      onDismiss,
      role = "alert",
      headingLevel = 3,
      returnFocusTo,
    },
    ref
  ) => {
    const [isDismissed, setIsDismissed] = React.useState(false);
    const avisoRef = React.useRef<HTMLDivElement | null>(null);
    const previoRef = React.useRef<HTMLElement | null>(null);
    const refs = React.useMemo(() => mezclarRefs(ref, avisoRef), [ref]);

    // `onFocus` de React burbujea (es `focusin`): se entera cuando el foco
    // entra en cualquier hijo. `relatedTarget` es de dónde venía. Sólo se
    // anota si venía de FUERA del aviso; moverse entre sus botones no cuenta.
    const anotarPrevio = (e: React.FocusEvent<HTMLDivElement>) => {
      const desde = e.relatedTarget;
      if (desde instanceof HTMLElement && !e.currentTarget.contains(desde)) {
        previoRef.current = desde;
      }
    };

    /*
     * La issue 270: el botón de cerrar tenía el foco y desaparecía con el aviso, así
     * que el foco caía a `<body>` y el siguiente Tab empezaba desde el
     * principio de la página. Se mueve ANTES de desmontar —y antes de
     * `onDismiss`, porque hay pantallas que quitan el aviso desde ahí— y sólo
     * si el foco estaba en el aviso (o ya perdido en `<body>`): si está en
     * otra parte, no se le quita a nadie.
     */
    const devolverFoco = () => {
      const aviso = avisoRef.current;
      const activo = document.activeElement;
      const focoEnAviso = !!aviso && !!activo && aviso.contains(activo);
      const focoPerdido = !activo || activo === document.body;
      if (!focoEnAviso && !focoPerdido) return;

      const candidatos: Array<Element | null | undefined> = [
        resolverDestino(returnFocusTo),
        previoRef.current,
        aviso ? antepasadoEnfocable(aviso) : null,
        document.querySelector("main#contenido"),
        document.querySelector("main"),
      ];
      for (const c of candidatos) {
        if (!sirve(c, aviso)) continue;
        // `<main>` sin tabindex no admite foco por programa: se le da -1, que
        // lo hace enfocable sin meterlo en el orden de tabulación.
        if (c.tagName === "MAIN" && !c.hasAttribute("tabindex")) {
          c.setAttribute("tabindex", "-1");
        }
        c.focus();
        if (document.activeElement === c) return;
      }
    };

    const handleDismiss = () => {
      devolverFoco();
      setIsDismissed(true);
      onDismiss?.();
    };

    if (isDismissed) return null;

    const Icono = ICONO[variant];
    const Titulo = headingLevel === "none" ? "p" : (`h${headingLevel}` as const);

    return (
      <div
        ref={refs}
        onFocus={anotarPrevio}
        className={`${styles.alert} ${styles[`variant-${variant}`]} ${styles[`size-${size}`]}`}
        role={role}
        data-vt-density={size === "compact" ? "compact" : undefined}
      >
        <Icono
          className={styles.icon}
          aria-hidden="true"
          focusable="false"
        />
        <div className={styles.content}>
          <Titulo className={styles.title}>{title}</Titulo>
          {description && (
            <p className={styles.description}>{description}</p>
          )}
          {children}
        </div>
        {/*
          * El Button del sistema, no un `<button>` con hoja propia.
          *
          * El anterior se mantenia aparte en `alert.module.css` y ya se habia
          * desviado en dos puntos medibles: no declaraba `:focus-visible` —o
          * sea que el anillo lo ponia el navegador, no `--vt-sem-focus-ring`— y
          * fijaba `min-height:32px`, por debajo del objetivo tactil de 44px que
          * CLAUDE.md exige bajo 768px. Es el mismo arreglo que ya se hizo en
          * EmptyState, TopBar y ContextSwitcher.
          */}
        {(action || dismissible) && (
          <div className={styles.actions}>
            {action && (
              <Button
                variant="tertiary"
                size={size}
                onClick={action.onClick}
              >
                {action.label}
              </Button>
            )}
            {dismissible && (
              <Button
                variant="tertiary"
                size={size}
                onClick={handleDismiss}
                iconStart={X}
                aria-label="Cerrar alerta"
              />
            )}
          </div>
        )}
      </div>
    );
  }
);

Alert.displayName = "Alert";
