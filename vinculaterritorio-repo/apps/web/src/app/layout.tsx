/**
 * Root layout — sets up session provider and global styles
 */

import type { Metadata, Viewport } from 'next';
import { SessionProvider } from '@/contexts/SessionContext';
import '@vt/ui/styles/tokens.css';
import '@/styles/fonts.css';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: 'VinculaTerritorio — Gestión de necesidades y desafíos',
  description: 'Plataforma de vinculación universidad-territorio',
};

// Next 15 saca viewport de `metadata` a su propio export. Dejarlo dentro era un
// aviso en cada ruta de la aplicación, no sólo aquí.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" data-vt-theme="light">
      <head>
        <meta charSet="utf-8" />
        <link rel="icon" href="/favicon.ico" />
      </head>
      <body>
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
