/**
 * Root layout — Tanda 0: tokens → fuentes → reset; tema y densidad en <html>.
 */

import type { Metadata, Viewport } from 'next';
import { APPEARANCE_BOOT_SCRIPT, AppearanceProvider } from '@vt/ui';
import { SessionProvider } from '@/contexts/SessionContext';
import '@vt/ui/styles/tokens.css';
import '@/styles/fonts.css';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: 'VinculaTerritorio — Gestión de necesidades y desafíos',
  description: 'Plataforma de vinculación universidad-territorio',
};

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
    <html
      lang="es"
      data-vt-theme="light"
      data-vt-density="comfortable"
      suppressHydrationWarning
    >
      <head>
        <meta charSet="utf-8" />
        <link rel="icon" href="/favicon.ico" />
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_BOOT_SCRIPT }} />
      </head>
      <body>
        <AppearanceProvider>
          <SessionProvider>{children}</SessionProvider>
        </AppearanceProvider>
      </body>
    </html>
  );
}
