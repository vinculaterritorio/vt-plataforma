/**
 * Protected layout — private routes that require authentication
 * Wraps with SessionGuard and provides Shell
 */

import type { Metadata } from 'next';
import { SessionGuard } from '@/components/SessionGuard';
import { Shell } from '@/components/Shell';

export const metadata: Metadata = {
  title: 'VinculaTerritorio',
  description: 'Plataforma de vinculación universidad-territorio',
};

export default function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SessionGuard>
      <Shell>{children}</Shell>
    </SessionGuard>
  );
}
