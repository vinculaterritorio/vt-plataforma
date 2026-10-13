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
 *
 * ───────────────────────── CAMBIAR DE CONTEXTO REVALIDA LA VISTA, Y ES AQUÍ (#321)
 *
 * «Tras conmutar contexto, la vista se revalida contra el servidor; nunca se
 * asume continuidad de permisos» (CLAUDE.md). El contenido de la pantalla
 * lleva como `key` la clave del contexto activo —la MEMBRESÍA, no la
 * organización: ver `clave-de-contexto.ts`—, así que al activar otro contexto
 * React lo desmonta y lo monta de nuevo: el estado de la pantalla anterior se
 * tira y todos sus efectos de carga vuelven a pedir. Es lo mismo que hace
 * `template.js` de Next con la ruta, con el contexto en su lugar.
 *
 * Por qué en UN punto y no una dependencia en cada efecto de carga: la
 * dependencia por fichero es la que se olvida. #311 quitó de 22 pantallas el
 * `if (loading) return …` que las desmontaba al cambiar de contexto, y con él
 * se fue —sin que nadie lo hubiera escrito— lo único que las hacía volver a
 * pedir: la lista de necesidades de la universidad seguía en pantalla rotulada
 * como de la Secretaría Técnica. Aquí lo cubre cualquier pantalla de
 * `(protected)`, también la que todavía no existe.
 *
 * Lo que #311 buscaba se conserva: la clave sólo cambia cuando el contexto YA
 * es otro, no mientras el cambio está en vuelo (`loading`), y sólo se remonta
 * lo que hay dentro de `<main>`. La barra, la navegación, el selector de
 * contexto y los avisos del ingreso quedan fuera de la `key` y no se tocan.
 * Refrescar la sesión con el mismo contexto no remonta nada.
 *
 * El foco: el selector de contexto lo devuelve al chip de la barra, que no se
 * remonta. Pero el contexto también se cambia DESDE el contenido
 * (`OtroContextoLoPermite`), y entonces el botón pulsado desaparece con la
 * pantalla: el foco caería a `<body>`. En ese caso se lleva a `<main>`, que es
 * enfocable, para que el siguiente Tab empiece en la pantalla nueva.
 *
 * EL ARRANQUE SIN CONTEXTO. Cuando la sesión llega sin contexto y la aplicación
 * activa sola el último (B-04), la clave pasa de «sin contexto» a la membresía.
 * Montar el contenido en ese intervalo era montarlo DOS veces: la primera, sin
 * contexto, pintaba «Elige un contexto con el botón…» —falso: se estaba
 * eligiendo solo— y la segunda tiraba lo que la persona hubiera empezado a
 * hacer en la primera. Mientras dura ese intento el contenido no se monta: se
 * dice que se está abriendo el último contexto. No se deja de revalidar nada:
 * el contenido se monta con el contexto ya activo y pide entonces.
 *
 * Y ESA FRASE TIENE QUE SER VERDAD (#337). Sólo se dice cuando el servidor
 * afirmó que el último contexto sigue disponible. Si no se abre —la membresía
 * ya no está vigente, o abrirla falló— el contenido se monta sin contexto y,
 * encima, `AvisoDeUltimoContexto` dice qué pasó y qué hacer. Va fuera de la
 * `key`, como el aviso del ingreso: no es dato de ningún contexto.
 */

'use client';

import { Fragment, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { TopBar } from './TopBar';
import { SideNav } from './SideNav';
import { ContextSwitcher } from './ContextSwitcher';
import { AvisoDeIngreso } from './AvisoDeIngreso';
import { AvisoDeUltimoContexto } from './AvisoDeUltimoContexto';
import { Cargando } from './Cargando';
import { useSession } from '@/contexts/SessionContext';
import { useClaveDeContexto } from '@/contexts/clave-de-contexto';
import styles from './Shell.module.css';

interface ShellProps {
  children: ReactNode;
}

export function Shell({ children }: ShellProps) {
  const [showContextSwitcher, setShowContextSwitcher] = useState(false);
  // Estables: el `Shell` se repinta en cada cambio de sesión (lee la clave de
  // contexto), y con una función nueva cada vez los efectos del selector de
  // contexto que dependen de `onClose` se repetían con el modal abierto.
  const abrirSelector = useCallback(() => setShowContextSwitcher(true), []);
  const cerrarSelector = useCallback(() => setShowContextSwitcher(false), []);
  const claveDeContexto = useClaveDeContexto();
  const { eligiendoContexto } = useSession();
  const principal = useRef<HTMLElement>(null);
  /** ¿Estaba el foco dentro del contenido? Lo último que se supo. */
  const focoEnContenido = useRef(false);
  const claveAnterior = useRef(claveDeContexto);

  useEffect(() => {
    if (claveAnterior.current === claveDeContexto) return;
    claveAnterior.current = claveDeContexto;
    const region = principal.current;
    if (!region) return;
    // Otra pantalla, en la práctica: empieza arriba.
    region.scrollTop = 0;
    // Sólo si el foco se quedó sin dueño al desmontarse el contenido. Si está
    // en la barra o en el selector de contexto, no se le quita a nadie.
    const activo = document.activeElement;
    if (focoEnContenido.current && (!activo || activo === document.body)) {
      region.focus({ preventScroll: true });
    }
  }, [claveDeContexto]);

  /*
   * Al cerrarse el selector de contexto el foco vuelve a quien lo abrió —el
   * chip de la barra—, y de eso se ocupa el propio selector. Esto es la red: si
   * quien abrió ya no está o no admite foco, va a <main>. Nunca a <body>, que
   * deja a quien navega con teclado al principio de la página y sin aviso.
   *
   * Corre DESPUÉS de la limpieza del selector: React ejecuta las limpiezas de
   * lo desmontado antes que los efectos de quien sigue montado.
   */
  const selectorEstabaAbierto = useRef(false);
  useEffect(() => {
    const seCerro = selectorEstabaAbierto.current && !showContextSwitcher;
    selectorEstabaAbierto.current = showContextSwitcher;
    if (!seCerro) return;
    const activo = document.activeElement;
    if (!activo || activo === document.body) principal.current?.focus({ preventScroll: true });
  }, [showContextSwitcher]);

  return (
    <div className={styles.shell}>
      <a href="#contenido" className={styles.saltarAlContenido}>
        Saltar al contenido
      </a>
      <TopBar onContextClick={abrirSelector} />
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
        <main
          id="contenido"
          ref={principal}
          tabIndex={0}
          className={styles.main}
          onFocus={() => {
            focoEnContenido.current = true;
          }}
          onBlur={(e) => {
            // Un nodo que se desmonta con el foco puesto no avisa de adónde
            // va (`relatedTarget` nulo): eso NO es «salió del contenido».
            const destino = e.relatedTarget as Node | null;
            if (destino && !e.currentTarget.contains(destino)) focoEnContenido.current = false;
          }}
        >
          {/* #253: lo que el ingreso no pudo hacer, antes de la página. Fuera
              de la `key`: un aviso del ingreso no es dato de ningún contexto. */}
          <AvisoDeIngreso />
          {/* #337: el último contexto no se abrió. Qué pasó y qué hacer. */}
          <AvisoDeUltimoContexto onElegir={abrirSelector} />
          {/* #321: ver la cabecera. Un Fragment: ni un nodo más en el DOM. */}
          {eligiendoContexto ? (
            <Cargando>Abriendo tu último contexto…</Cargando>
          ) : (
            <Fragment key={claveDeContexto}>{children}</Fragment>
          )}
        </main>
      </div>
      <SideNav placement="bottom" />
      {showContextSwitcher && (
        <ContextSwitcher onClose={cerrarSelector} />
      )}
    </div>
  );
}
