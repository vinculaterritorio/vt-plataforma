/**
 * Root layout — sets up session provider and global styles
 */

import type { Metadata, Viewport } from 'next';
import { SessionProvider } from '@/contexts/SessionContext';
// Los tokens ANTES de globals.css, que es lo que su propio comentario de
// cabecera decia que pasaba: «tokens.css se importa en layout.tsx, una sola vez,
// antes de este archivo». No se importaba en ninguna parte. Como cada regla de
// cada modulo CSS es `var(--vt-...)`, sin este archivo TODAS resolvian a nada y
// la aplicacion entera se renderizaba sin estilos: fondo transparente, tipografia
// serif por defecto, la navegacion en una columna suelta. Medido el 05-09-2026 en
// navegador real, en /needs y en /projects por igual.
import '@vt/ui/styles/tokens.css';
// Las fuentes van despues de los tokens y antes de globals: el remoto las trajo
// autoalojadas en /public/fonts (fonts.css existe en las dos ramas). Sin esta linea
// los @font-face no se cargan nunca y el navegador cae al stack del sistema.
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
  // data-scroll-behavior="smooth": la landing declara `scroll-behavior: smooth` en
  // <html> para sus anclas de sección. Sin este atributo Next lo aplica también al
  // cambio de ruta, que es justo lo que las reglas de movimiento prohíben animar.
  // Con él, el scroll suave queda sólo para las anclas.
  return (
    <html lang="es" data-vt-theme="light" data-scroll-behavior="smooth">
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
