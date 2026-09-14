/**
 * Lo que se ve cuando algo falla — dirección 40, sección 08.
 *
 * ────────────────────────────────────────────────────── QUÉ HABÍA ANTES: NADA
 *
 * Inventario del 14-09-2026 sobre `apps/web/src/app`: **cero `error.tsx`, cero
 * `not-found.tsx`, cero `loading.tsx`** en las 32 rutas. Es decir, cualquier
 * excepción no capturada la pintaba la pantalla por defecto de Next: en
 * desarrollo, el mensaje crudo y la traza; en producción, una página en inglés
 * que no dice qué hacer. CLAUDE.md lo prohíbe sin matices —«nunca stack traces,
 * identificadores internos, nombres de servicio ni códigos sin traducción»— y no
 * había nada que lo impidiera porque no había archivo donde ponerlo.
 *
 * ───────────────────────────────────────────── LA FORMA, Y POR QUÉ ES ASÍ
 *
 * El mockup no lo dibuja como modal: es una región de la página. Para un error
 * de segmento es lo correcto —Next lo renderiza EN el sitio del segmento roto—,
 * y un modal sobre una pantalla que no cargó taparía una pantalla vacía.
 *
 * Tres bloques, y el orden importa:
 *
 *   1. Titular + tranquilizador. Lo primero que necesita saber quien lee es si
 *      perdió algo. «Nada de lo que hiciste se perdió» va arriba, no al final.
 *   2. `<dl>` con **Qué pasó** y **Qué hacer**. Es una lista de definición de
 *      verdad y no dos párrafos: son pares pregunta-respuesta y así los lee un
 *      lector de pantalla.
 *   3. Acciones, y la HORA. Lo último no es decoración: si hay que escribir a
 *      soporte, la hora local es el único dato que permite encontrar el suceso
 *      en los registros sin enseñar un identificador interno en pantalla.
 *
 * NUNCA recibe `error.message`. El tipo no lo admite a propósito: si lo
 * admitiera, alguien lo pasaría «sólo para depurar» y se quedaría.
 */
'use client';

import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';
import styles from './ErrorAccionable.module.css';

export interface ErrorAccionableProps {
  /** Qué falló, en lenguaje de producto. Sin códigos, sin nombres de servicio. */
  titulo: string;
  /** Qué NO se perdió. Va antes que la explicación porque es lo que más preocupa. */
  tranquilizador?: string;
  quePaso: string;
  queHacer: string;
  /** Botones. El primero es el que resuelve; el segundo, la salida. */
  acciones?: ReactNode;
}

export function ErrorAccionable({
  titulo,
  tranquilizador,
  quePaso,
  queHacer,
  acciones,
}: ErrorAccionableProps) {
  /*
   * La hora se toma AL PINTAR y no se pasa por props: es la hora en que la
   * persona vio el fallo, que es la que va a decir por teléfono. Formato local
   * de Chile y sin segundos —nadie los recuerda—.
   */
  const hora = new Date().toLocaleTimeString('es-CL', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className={styles.caja} role="alert">
      <div className={styles.cabecera}>
        <span className={styles.icono} aria-hidden="true">
          <TriangleAlert />
        </span>
        <div className={styles.texto}>
          <h1 className={styles.titulo}>{titulo}</h1>
          {tranquilizador && <p className={styles.tranquilizador}>{tranquilizador}</p>}
        </div>
      </div>

      <dl className={styles.detalle}>
        <dt>Qué pasó</dt>
        <dd>{quePaso}</dd>
        <dt>Qué hacer</dt>
        <dd>{queHacer}</dd>
      </dl>

      <div className={styles.pie}>
        {acciones}
        <span className={styles.hora}>
          Si se repite, escribe a soporte con la hora: <span className={styles.reloj}>{hora}</span>
        </span>
      </div>
    </div>
  );
}
