"use client";

import React from "react";
import { AppShell, TopBar, SideNav } from "@vt/ui";
import styles from "./Shell.module.css";

export interface ShellProps {
  children: React.ReactNode;
  degradationBanner?: React.ReactNode;
}

export const Shell: React.FC<ShellProps> = ({ children, degradationBanner }) => {
  return (
    <AppShell
      topbar={<TopBar />}
      sidebar={<SideNav />}
      degradationBanner={degradationBanner}
      bottomNav={undefined}
    >
      <div className={styles.container}>{children}</div>
    </AppShell>
  );
};
