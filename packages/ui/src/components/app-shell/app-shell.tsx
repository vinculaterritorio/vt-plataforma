"use client";

import React from "react";
import styles from "./app-shell.module.css";

export interface AppShellProps {
  topbar: React.ReactNode;
  sidebar?: React.ReactNode;
  children: React.ReactNode;
  degradationBanner?: React.ReactNode;
  bottomNav?: React.ReactNode;
}

export const AppShell = React.forwardRef<HTMLDivElement, AppShellProps>(
  ({ topbar, sidebar, children, degradationBanner, bottomNav }, ref) => {
    return (
      <div ref={ref} className={styles.shell}>
        {degradationBanner && (
          <div className={styles.degradationBanner}>{degradationBanner}</div>
        )}
        <header className={styles.topbar}>{topbar}</header>
        <div className={styles.main}>
          {sidebar && <aside className={styles.sidebar}>{sidebar}</aside>}
          <main className={styles.content}>{children}</main>
        </div>
        {bottomNav && <nav className={styles.bottomNav}>{bottomNav}</nav>}
      </div>
    );
  }
);

AppShell.displayName = "AppShell";
