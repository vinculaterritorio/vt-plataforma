"use client";

import React from "react";
import styles from "./page-header.module.css";

export interface PageHeaderProps {
  title: string;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  visibility?: "private" | "organization" | "public";
  actions?: React.ReactNode;
  children?: React.ReactNode;
}

export const PageHeader = React.forwardRef<HTMLDivElement, PageHeaderProps>(
  ({ title, breadcrumbs, visibility, actions, children }, ref) => {
    const visibilityText = {
      private: "Solo vos",
      organization: "Tu organización",
      public: "Público",
    }[visibility || "private"];

    return (
      <header ref={ref} className={styles.header}>
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav className={styles.breadcrumbs} aria-label="Navegación de migas">
            <ol>
              {breadcrumbs.map((crumb, idx) => (
                <li key={idx}>
                  {crumb.href ? (
                    <a href={crumb.href}>{crumb.label}</a>
                  ) : (
                    <span>{crumb.label}</span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        )}

        <div className={styles.titleRow}>
          <div className={styles.titleContainer}>
            <h1 className={styles.title}>{title}</h1>
            {visibility && (
              <span className={styles.visibilityBadge} title={`Visibilidad: ${visibilityText}`}>
                {visibilityText}
              </span>
            )}
          </div>
          {actions && <div className={styles.actions}>{actions}</div>}
        </div>

        {children && <div className={styles.content}>{children}</div>}
      </header>
    );
  }
);

PageHeader.displayName = "PageHeader";
