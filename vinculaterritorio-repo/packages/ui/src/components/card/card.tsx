"use client";

import React from "react";
import styles from "./card.module.css";

type Variant = "default" | "elevated" | "outlined";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: Variant;
  children: React.ReactNode;
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  (
    {
      variant = "default",
      children,
      className,
      ...props
    },
    ref
  ) => {
    const combinedClass = [
      styles.card,
      styles[`variant-${variant}`],
      className,
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <div ref={ref} className={combinedClass} {...props}>
        {children}
      </div>
    );
  }
);

Card.displayName = "Card";
