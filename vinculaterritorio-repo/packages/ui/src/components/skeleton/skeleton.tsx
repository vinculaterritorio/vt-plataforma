"use client";

import React from "react";
import styles from "./skeleton.module.css";

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  width?: string | number;
  height?: string | number;
  variant?: "text" | "circular" | "rectangular";
}

export const Skeleton = React.forwardRef<HTMLDivElement, SkeletonProps>(
  (
    {
      width,
      height,
      variant = "text",
      className,
      style,
      ...props
    },
    ref
  ) => {
    const combinedClass = [
      styles.skeleton,
      styles[`variant-${variant}`],
      className,
    ]
      .filter(Boolean)
      .join(" ");

    const combinedStyle = {
      ...(width && { width }),
      ...(height && { height }),
      ...style,
    };

    return (
      <div
        ref={ref}
        className={combinedClass}
        style={combinedStyle}
        role="status"
        aria-busy="true"
        aria-label="Cargando"
        {...props}
      />
    );
  }
);

Skeleton.displayName = "Skeleton";
