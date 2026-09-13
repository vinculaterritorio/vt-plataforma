/**
 * Badge component — status indicators
 * Color + text always distinguishable; no color-only meaning
 */

import { ReactNode } from 'react';
import styles from './Badge.module.css';

interface BadgeProps {
  // 'archived' existe en NeedStatus desde el principio; faltaba aquí, y por eso
  // cualquier necesidad archivada rompía el tipado de las tres pantallas que la pintan.
  status?: 'draft' | 'structured' | 'converted' | 'archived' | 'success' | 'warning' | 'danger';
  children: ReactNode;
}

export function Badge({ status = 'draft', children }: BadgeProps) {
  return (
    <span className={`${styles.badge} ${styles[`status_${status}`]}`}>
      {children}
    </span>
  );
}
