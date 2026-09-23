"use client";

import React from "react";
import { ButtonLink } from "../button-link/button-link";
import type { ButtonLinkProps } from "../button-link/button-link";
import styles from "./nav-item.module.css";

export interface NavItemProps extends Omit<ButtonLinkProps, "variant" | "size"> {
  current?: boolean;
  density?: "comfortable" | "compact";
}

export const NavItem = React.forwardRef<HTMLAnchorElement, NavItemProps>(
  ({ current = false, density = "comfortable", className, children, ...props }, ref) => {
    return (
      <ButtonLink
        ref={ref}
        variant="secondary"
        size={density === "compact" ? "compact" : "comfortable"}
        className={`${styles.navItem} ${current ? styles.current : ""} ${
          density === "compact" ? styles.densityCompact : styles.densityComfortable
        } ${className || ""}`}
        aria-current={current ? "page" : undefined}
        {...props}
      >
        {children}
      </ButtonLink>
    );
  }
);

NavItem.displayName = "NavItem";
