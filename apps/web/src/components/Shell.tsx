/**
 * Shell — main layout container (TopBar + SideNav + main)
 */

'use client';

import { ReactNode, useState } from 'react';
import { TopBar } from './TopBar';
import { SideNav } from './SideNav';
import { ContextSwitcher } from './ContextSwitcher';
import styles from './Shell.module.css';

interface ShellProps {
  children: ReactNode;
}

export function Shell({ children }: ShellProps) {
  const [showContextSwitcher, setShowContextSwitcher] = useState(false);

  return (
    <div className={styles.shell}>
      <div className={styles.top}>
        <TopBar onContextClick={() => setShowContextSwitcher(true)} />
      </div>
      <SideNav />
      <main className={styles.main}>{children}</main>
      <SideNav placement="bottom" />
      {showContextSwitcher ? (
        <div className={styles.modalHost}>
          <ContextSwitcher onClose={() => setShowContextSwitcher(false)} />
        </div>
      ) : null}
    </div>
  );
}
