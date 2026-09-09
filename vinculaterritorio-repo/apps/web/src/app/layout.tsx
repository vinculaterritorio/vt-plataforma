/**
 * Root layout — sets up session provider and global styles
 */

import type { Metadata, Viewport } from 'next';
import { SessionProvider } from '@/contexts/SessionContext';
import { UnregisterStaleWorkers } from '@/components/UnregisterStaleWorkers';
import { APPEARANCE_BOOT_SCRIPT, AppearanceProvider } from '@vt/ui';
import '@vt/ui/styles/tokens.css';
import '@/styles/fonts.css';
import '@/styles/globals.css';
import '@/styles/platform-admin.css';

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
  // data-scroll-behavior="smooth": la landing declara `scroll-behavior: smooth` en
  // <html> para sus anclas de sección. Sin este atributo Next lo aplica también al
  // cambio de ruta, que es justo lo que las reglas de movimiento prohíben animar.
  // Con él, el scroll suave queda sólo para las anclas.
  return (
    <html lang="es" data-vt-theme="light" data-scroll-behavior="smooth">
      <head>
        <meta charSet="utf-8" />
        <link rel="icon" href="/favicon.ico" />
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_BOOT_SCRIPT }} />
        {process.env.NODE_ENV === 'development' ? (
          <script
            dangerouslySetInnerHTML={{
              __html:
                "(function(){try{if(!('serviceWorker' in navigator))return;navigator.serviceWorker.getRegistrations().then(function(rs){for(var i=0;i<rs.length;i++)void rs[i].unregister();});}catch(e){}})();",
            }}
          />
        ) : null}
      </head>
      <body>
        <AppearanceProvider>
          <UnregisterStaleWorkers />
          <SessionProvider>{children}</SessionProvider>
        </AppearanceProvider>
      </body>
    </html>
  );
}
