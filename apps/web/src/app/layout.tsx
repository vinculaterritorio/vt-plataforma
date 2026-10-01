/**
 * Root layout — sets up session provider and global styles
 */

import type { Metadata, Viewport } from 'next';
import { AppearanceProvider, APPEARANCE_BOOT_SCRIPT } from '@vt/ui';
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
  title: 'Vincula Territorio',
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
  /*
   * EL TEMA Y LA DENSIDAD NO SE FIJAN AQUÍ A MANO — CORREGIDO EL 14-09-2026.
   *
   * Esta etiqueta decía `data-vt-theme="light"`, literal, y no había nada más:
   * ni `AppearanceProvider` ni el script de arranque. Medido en navegador con
   * `vt-appearance-theme=dark` puesto en localStorage antes de cargar, el
   * atributo seguía valiendo «light» y `--vt-sem-bg-canvas` resolvía a #eff0f3.
   *
   * O sea: EL TEMA OSCURO NO EXISTÍA EN EL PRODUCTO. No es que se repintara mal
   * al conmutarlo —que es como lo describe la issue #103—: es que no había forma
   * de llegar a él. Y `data-vt-density` no se escribía en ninguna parte, así que
   * la densidad compacta tampoco. `packages/ui` exportaba `AppearanceProvider`,
   * `APPEARANCE_BOOT_SCRIPT`, `useAppearance`, `applyAppearance` y las dos claves
   * de almacenamiento, y NADIE las consumía: la máquina entera estaba construida
   * y desconectada.
   *
   * Lo que costaba: los puntos 2 y 3 de la definición de terminado —«las dos
   * densidades» y «los dos temas, verificados con check:contrast»— no los podía
   * cumplir NINGÚN componente, porque el producto sólo sabía renderizar uno de
   * los cuatro cruces. `check:contrast` seguía en verde midiendo el archivo de
   * tokens, que sí trae los valores oscuros; lo que faltaba era el interruptor.
   *
   * El script va en `<head>` y antes del cuerpo a propósito: si la clase se
   * aplicara al hidratar, la primera pintura saldría en claro y quien tiene el
   * tema oscuro vería un fogonazo blanco en cada carga.
   */
  /*
   * `suppressHydrationWarning` va aquí y sólo aquí, y no es un silenciador.
   *
   * El script de arranque de arriba escribe `data-vt-theme` y `data-vt-density`
   * en `<html>` ANTES de que React hidrate. El servidor no puede rendirlos —no
   * sabe qué guardó esta persona en su navegador— así que React encuentra dos
   * atributos que él no puso y avisa: «A tree hydrated but some attributes of
   * the server rendered HTML didn't match the client properties».
   *
   * MEDIDO el 14-09-2026 en navegador, cuatro casos:
   *
   *   visita nueva, sin preferencia guardada .......... 0 avisos
   *   con tema oscuro guardado ........................ 1 aviso por carga
   *   con tema CLARO guardado explícitamente .......... 1 aviso por carga
   *   con densidad compacta guardada .................. 1 aviso por carga
   *
   * O sea: no le pasa a quien llega por primera vez, y sí le pasa en CADA carga
   * a quien alguna vez tocó el tema o la densidad —justo las personas para las
   * que se construyó el interruptor—. Y ocurre también con el tema claro
   * explícito, porque lo que descuadra es la PRESENCIA del atributo, no su
   * valor.
   *
   * La discrepancia es deliberada y es la única forma de evitar el fogonazo
   * blanco. El atributo se limita a `<html>`: puesto más abajo taparía
   * diferencias reales de contenido, que es lo que este aviso existe para
   * cazar.
   */
  return (
    <html lang="es" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        {/*
          Apuntaba a `/favicon.ico`, que NO existía en el repositorio: cada carga
          de cada página pedía un recurso inexistente y el navegador escribía un
          404 en la consola. Lo cazó `red.spec.ts` al exigir la consola limpia —el
          ruido constante enseña a no mirarla, y entonces el error que sí importa
          pasa desapercibido—. Después vino `/icono.svg`, el cuadro provisional.

          Desde el 01-10-2026 son los iconos de la landing (vt-landing/public),
          los mismos archivos, con el isotipo que entregó el dueño: la pestaña de
          la plataforma y la de vinculaterritorio.cl tienen que verse iguales.
          Los tres EXISTEN en `public/`; si se quita uno, vuelve el 404.
        */}
        <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />
        <link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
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
