/**
 * Badge component — status indicators
 * Color + text always distinguishable; no color-only meaning
 */

import { ReactNode } from 'react';
import styles from './Badge.module.css';

interface BadgeProps {
  status?: 'draft' | 'structured' | 'converted' | 'success' | 'warning' | 'danger';
  children: ReactNode;
}

export function Badge({ status = 'draft', children }: BadgeProps) {
  return (
    <span className={`${styles.badge} ${styles[`status_${status}`]}`}>
      {children}
    </span>
  );
}
