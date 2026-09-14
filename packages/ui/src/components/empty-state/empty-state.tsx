"use client";

import React from "react";
import { Button } from "../button/button";
import styles from "./empty-state.module.css";

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  /**
   * Acción que NO es un boton: tipicamente un enlace.
   *
   * `action` sirve para «reintentar» o «limpiar el filtro», que ocurren en la
   * misma pantalla. Pero la mayoria de los vacios de este producto se resuelven
   * yendo a OTRA pantalla —«Registrar la primera capacidad»— y eso es un enlace
   * de verdad: se abre en otra pestaña, se copia y se marca como favorito. Un
   * `onClick` que navega pierde las tres cosas.
   *
   * Se pasan como hijos para que el consumidor decida el componente de enlace
   * de su router; `packages/ui` no conoce Next y no debe.
   */
  children?: React.ReactNode;
  size?: "comfortable" | "compact";
}

export const EmptyState = React.forwardRef<HTMLDivElement, EmptyStateProps>(
  (
    {
      icon,
      title,
      description,
      action,
      children,
      size = "comfortable",
    },
    ref
  ) => {
    return (
      <div
        ref={ref}
        className={`${styles["empty-state"]} ${styles[`size-${size}`]}`}
        role="status"
        data-vt-density={size === "compact" ? "compact" : undefined}
      >
        {icon && (
          <div className={styles.icon} aria-hidden="true">
            {icon}
          </div>
        )}
        <div className={styles.content}>
          <h3 className={styles.title}>{title}</h3>
          {description && (
            <p className={styles.description}>{description}</p>
          )}
        </div>
        {/*
          * El Button del sistema, no un `<button>` con su propia hoja.
          *
          * Esto tenia `className={styles["action-button"]}` y su propio bloque
          * de estilos: una copia del boton del producto que habia que mantener
          * aparte y que se desviaba sola. Es el mismo sintoma que ya se corrigio
          * en TopBar y en ContextSwitcher.
          */}
        {(action || children) && (
          <div className={styles.acciones}>
            {action && (
              <Button variant="secondary" size={size} onClick={action.onClick}>
                {action.label}
              </Button>
            )}
            {children}
          </div>
        )}
      </div>
    );
  }
);

EmptyState.displayName = "EmptyState";
