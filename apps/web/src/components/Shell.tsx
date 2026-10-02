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

import { Fragment, ReactNode, useState } from 'react';
import { useSession } from '@/contexts/SessionContext';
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
  const { session } = useSession();
  /*
   * La pantalla es de UN contexto. Desde #311 cambiar de contexto ya no la
   * desmonta mientras la sesión se recarga (`loading && !session`), y eso dejó
   * sin dueño la otra mitad de la regla: «tras conmutar contexto, la vista se
   * revalida contra el servidor; nunca se asume continuidad de permisos». Las
   * listas cargan al montarse, así que seguían pintando las filas de la
   * organización anterior bajo el nombre de la nueva hasta recargar la página
   * (medido en e2e el 02-10-2026: la Secretaría Técnica veía la necesidad de la
   * universidad).
   *
   * La clave es la membresía activa: mientras la sesión sólo se recarga, no
   * cambia y nada se desmonta; cuando el contexto cambia DE VERDAD, el
   * contenido se monta de nuevo y vuelve a pedir sus datos. La barra y la
   * navegación quedan fuera de la clave: conservan su estado y el foco.
   */
  const claveDeContexto = session?.activeContext?.membershipId ?? 'sin-contexto';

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
          <Fragment key={claveDeContexto}>{children}</Fragment>
        </main>
      </div>
      <SideNav placement="bottom" />
      {showContextSwitcher && (
        <ContextSwitcher onClose={() => setShowContextSwitcher(false)} />
      )}
    </div>
  );
}
