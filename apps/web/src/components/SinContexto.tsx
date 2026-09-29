/**
 * Lo que ve una pantalla de módulo cuando todavía no hay contexto activo.
 *
 * ─────────────────────────────────────────────── POR QUÉ EXISTE ESTE COMPONENTE
 *
 * Estaba escrito OCHO veces, copiado literal, en `agreements`, `capabilities`,
 * `capabilities/new`, `challenges`, `internships`, `knowledge`, `projects` y
 * `training`. Y las ocho copias eran la misma forma pobre: un `<h1>` suelto y un
 * párrafo gris de una línea. Medido en producción por el dueño, que lo describió
 * como «shell viejo y empties pobres», y tenía razón: es el aspecto clínico que
 * la dirección 40 existe para retirar.
 *
 * Ocho copias también significan ocho sitios donde arreglar el texto, y por eso
 * ninguno se arreglaba nunca.
 *
 * ───────────────────────────────────────────────────── QUÉ CAMBIA, Y POR QUÉ
 *
 * `PageHeader` en vez del `<h1>` a mano: el mismo encabezado que la pantalla
 * tendrá cuando sí haya contexto, así que elegir uno no cambia la página de
 * sitio — cambia lo que hay debajo. Sin línea de organización, que es
 * precisamente lo que falta.
 *
 * `EmptyState` de `@vt/ui` en vez del párrafo: estructura, icono y **una acción
 * de verdad**. La acción es honesta y no depende del rol —elegir contexto puede
 * hacerlo cualquiera con una membresía activa—, así que aquí no hay riesgo de
 * ofrecer un botón que el servidor rechace. Es la diferencia entre «te falta
 * algo, averigua qué» y «te falta esto, aquí se arregla».
 *
 * El icono es decorativo y va con `aria-hidden`: el nombre accesible sale del
 * título, que sigue visible.
 *
 * ÚSALO CUANDO una pantalla de módulo necesite el contexto para poder decir
 * algo. NO LO USES PARA falta de permiso —eso es `AccesoRequerido`, y decir
 * «elige contexto» a quien ya tiene uno y le falta el rol manda a la persona a
 * dar una vuelta que no lleva a ninguna parte.
 */

'use client';

import { Building2 } from 'lucide-react';
import { EmptyState } from '@vt/ui';
import { PageHeader } from './PageHeader';
import { EnlaceAccion } from './EnlaceAccion';
import styles from '@/app/(protected)/capabilities/page.module.css';

export interface SinContextoProps {
  /** El mismo título que llevará la pantalla cuando haya contexto. */
  titulo: string;
  /**
   * Qué se podrá hacer aquí una vez elegido. Concreto y de esta pantalla: si
   * dice lo mismo en las ocho, no valía la pena escribirlo.
   */
  descripcion: string;
}

export function SinContexto({ titulo, descripcion }: SinContextoProps) {
  return (
    <div className={styles.page}>
      <PageHeader titulo={titulo} />
      <EmptyState
        headingLevel={2}
        icon={<Building2 aria-hidden="true" focusable="false" />}
        title="Elige en qué organización estás trabajando"
        description={descripcion}
      >
        <EnlaceAccion href="/contexto" variante="primario">
          Elegir contexto
        </EnlaceAccion>
      </EmptyState>
    </div>
  );
}
