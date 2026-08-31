/**
 * Auth layout — public routes (login, etc.)
 * No SessionProvider wrapping; no authentication required
 * This layout is used for routes like /login, /signup, etc.
 */

import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Acceso — VinculaTerritorio',
  description: 'Plataforma de vinculación universidad-territorio',
};

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
