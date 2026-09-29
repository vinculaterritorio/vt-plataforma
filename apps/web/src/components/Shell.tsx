/**
 * Shell — la cáscara autenticada: barra superior, navegación y contenido.
 *
 * El enlace de salto al contenido no es decoración. WCAG 2.4.1 pide un
 * mecanismo para omitir bloques que se repiten, y aquí el bloque que se repite
 * son ONCE enlaces de navegación en CADA pantalla: sin este salto, quien navega
 * con teclado los recorre todos antes de llegar a lo que venía a hacer, once
 * veces por cada pantalla que visita. Medido con axe el 06-09-2026: no existía.
 *
 * Va el PRIMERO del árbol para que sea el primer foco, y sólo se ve al
 * enfocarlo: quien usa el ratón no lo necesita y quien usa el teclado lo
 * encuentra en la primera tabulación.
 */

'use client';

import { ReactNode, useState } from 'react';
import { TopBar } from './TopBar';
import { SideNav } from './SideNav';
import { ContextSwitcher } from './ContextSwitcher';
import { AvisoDeIngreso } from './AvisoDeIngreso';
import styles from './Shell.module.css';

interface ShellProps {
  children: ReactNode;
}

export function Shell({ children }: ShellProps) {
  const [showContextSwitcher, setShowContextSwitcher] = useState(false);

  return (
    <div className={styles.shell}>
      <a href="#contenido" className={styles.saltarAlContenido}>
        Saltar al contenido
      </a>
      <TopBar onContextClick={() => setShowContextSwitcher(true)} />
      <div className={styles.container}>
        <SideNav />
        {/*
          * `tabIndex={0}` y no -1, por dos razones que coinciden. La primera es
          * el destino del salto de arriba. La segunda la dijo axe: `.main`
          * lleva `overflow-y: auto`, así que ES la región que desplaza toda la
          * aplicación, y una región que desplaza tiene que poder recibir foco o
          * con teclado no hay forma de moverla. En /indicators se veía: la
          * pantalla no tiene ni un control dentro, así que sin esto no se podía
          * bajar la página sin ratón.
          */}
        <main id="contenido" tabIndex={0} className={styles.main}>
          {/* #253: lo que el ingreso no pudo hacer, antes de la página. */}
          <AvisoDeIngreso />
          {children}
        </main>
      </div>
      <SideNav placement="bottom" />
      {showContextSwitcher && (
        <ContextSwitcher onClose={() => setShowContextSwitcher(false)} />
      )}
    </div>
  );
}
