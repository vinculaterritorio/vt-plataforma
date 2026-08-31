/**
 * Side navigation — responsive to density and viewport
 * Shows on desktop, hidden on mobile (bottom nav instead)
 */

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './SideNav.module.css';

export function SideNav() {
  const pathname = usePathname();

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav className={styles.nav} aria-label="Principal">
      <Link
        href="/"
        className={`${styles.link} ${isActive('/') && !isActive('/needs') ? styles.active : ''}`}
      >
        <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          <polyline points="9 22 9 12 15 12 15 22" />
        </svg>
        <span>Mi trabajo</span>
      </Link>

      <Link
        href="/needs"
        className={`${styles.link} ${isActive('/needs') ? styles.active : ''}`}
      >
        <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
        </svg>
        <span>Necesidades</span>
      </Link>

      <Link
        href="/challenges"
        className={`${styles.link} ${isActive('/challenges') ? styles.active : ''}`}
      >
        <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <path d="M12 8v8M8 12h8" />
        </svg>
        <span>Desafíos</span>
      </Link>
    </nav>
  );
}
