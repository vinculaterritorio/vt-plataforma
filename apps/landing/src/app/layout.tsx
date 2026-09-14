/**
 * Layout raíz de la portada pública.
 *
 * Es la copia deliberada del de `@vt/web` MENOS `SessionProvider`: aquí no hay
 * sesión que proveer, y arrastrarlo traería el contexto de la plataforma a una
 * página que no lo usa.
 *
 * Lo que NO se puede quitar, y por qué:
 *
 * · `AppearanceProvider` + `APPEARANCE_BOOT_SCRIPT`. Sin ellos la portada sólo
 *   sabe pintar uno de los cuatro cruces tema×densidad, y se ve perfectamente
 *   bien mientras está rota. Es el defecto #103, que ya costó una vez. Lo
 *   custodia `layout.apariencia.test.tsx`, que lo prueba por el efecto —una
 *   sonda que llama a `useAppearance()`— y no leyendo este archivo.
 *
 * · El script va en el `<head>`, antes del cuerpo. Aplicado al hidratar, la
 *   primera pintura saldría en claro y quien tiene el tema oscuro vería un
 *   fogonazo blanco en cada carga.
 *
 * · `suppressHydrationWarning` en `<html>` y sólo ahí. El script de arranque
 *   cambia atributos del documento antes de que React hidrate, así que servidor
 *   y cliente difieren a propósito. Puesto más abajo taparía diferencias reales
 *   de contenido, que es lo que el aviso existe para cazar. Lo introdujo #130 en
 *   la plataforma tras medir un aviso por carga, en los dos temas.
 *
 * · El orden de importación: tokens ANTES que el resto. Cada regla de cada
 *   módulo CSS es `var(--vt-...)`; sin `tokens.css` primero, todas resuelven a
 *   nada y la página se renderiza sin estilos.
 */
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { AppearanceProvider, APPEARANCE_BOOT_SCRIPT } from '@vt/ui';
import '@vt/ui/styles/tokens.css';

export const metadata: Metadata = {
  title: 'VinculaTerritorio — Gestión de necesidades y desafíos',
  description: 'Plataforma de vinculación universidad-territorio',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <link rel="icon" href="/favicon.ico" />
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_BOOT_SCRIPT }} />
      </head>
      <body>
        <AppearanceProvider>{children}</AppearanceProvider>
      </body>
    </html>
  );
}
