/**
 * La cabecera de una pantalla de trabajo — dirección 40.
 *
 * ────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Cuatro pantallas —capacidades, organizaciones, proyectos y convenios— repetían
 * la misma estructura escrita a mano: un `<p>` de migas, un `<h1>` y un `<p>` de
 * bajada, cada una con sus propias reglas en su propio módulo CSS. Cuatro copias
 * de la misma decisión es cuatro sitios donde puede derivar, y derivaron: los
 * tamaños y el aire no coincidían entre ellas.
 *
 * Esto no es «un componente por si acaso»: sale de cuatro copias que ya existían.
 *
 * ────────────────────────────────────────────── QUÉ APORTA SOBRE LA COPIA
 *
 * La línea superior lleva la ORGANIZACIÓN y, cuando lo hay, el TERRITORIO —es
 * como lo escribe la dirección 40: «UnACh · Ñuble»—. Antes decía «UnACh ·
 * Capacidades», que repite el `<h1>` de debajo y gasta la única línea disponible
 * en información que ya está a la vista. El territorio, en cambio, no está en
 * ningún otro sitio de la pantalla.
 *
 * `accion` va a la derecha del título y no dentro de la bajada. En tres de las
 * cuatro pantallas el enlace de «registrar» estaba metido en mitad de un párrafo
 * explicativo, donde no se ve y no se alcanza: quien navega con teclado lo
 * encuentra después de leer la explicación entera.
 *
 * ÚSALO CUANDO una pantalla de trabajo necesite decir dónde está y qué es.
 * NO LO USES PARA cabeceras de sección dentro de una pantalla —eso es un `<h2>`
 * y no lleva migas— ni para la portada pública, que tiene su propio lenguaje.
 */
'use client';

import type { ReactNode } from 'react';
import styles from './PageHeader.module.css';

export interface PageHeaderProps {
  /**
   * Nombre de la organización del contexto activo. Del servidor, nunca del
   * cliente (ADR-026).
   *
   * Es opcional porque no toda pantalla de trabajo pertenece a UNA organización:
   * el directorio de organizaciones es cruzado a propósito. Ahí la línea de
   * sitio no se pinta, en vez de escribir un nombre que sugeriría un alcance que
   * la pantalla no tiene.
   */
  organizacion?: string;
  /** Territorio del contexto, si se conoce. Se omite cuando no hay dato: no se inventa. */
  territorio?: string | null;
  titulo: string;
  /** Qué es esta pantalla y, cuando toca, quién puede ver lo que hay en ella. */
  bajada?: ReactNode;
  /** La acción principal, a la derecha del título. Suele ser un enlace. */
  accion?: ReactNode;
}

export function PageHeader({
  organizacion,
  territorio,
  titulo,
  bajada,
  accion,
}: PageHeaderProps) {
  return (
    <header className={styles.cabecera}>
      <div className={styles.fila}>
        <div className={styles.texto}>
          {/*
            * Las migas NO son un `<nav>` ni una lista de enlaces: no llevan a
            * ninguna parte. Son una etiqueta de sitio —dónde estás trabajando—
            * y marcarlas como navegación le prometería a un lector de pantalla
            * enlaces que no existen.
            */}
          {organizacion && (
            <p className={styles.sitio}>
              {territorio ? `${organizacion} · ${territorio}` : organizacion}
            </p>
          )}
          <h1 className={styles.titulo}>{titulo}</h1>
        </div>
        {accion && <div className={styles.accion}>{accion}</div>}
      </div>
      {bajada && <p className={styles.bajada}>{bajada}</p>}
    </header>
  );
}
