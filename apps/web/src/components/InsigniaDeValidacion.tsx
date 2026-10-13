/**
 * InsigniaDeValidacion — en qué estado de validación está una capacidad (M02).
 *
 * ────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * El listado pintaba los cuatro estados con DOS aspectos: «validada» en verde
 * y las otras tres —«declarada», «en revisión» y «rechazada»— con la insignia
 * de borrador. Una capacidad que alguien rechazó se veía igual que una que
 * nadie ha mirado (concilio del 09-10-2026, P4). Desde que «pedir revisión»
 * tiene control en pantalla, los cuatro estados son alcanzables y hay que
 * poder distinguirlos de un vistazo.
 *
 * Cada estado lleva TRES portadores, y el color es sólo uno:
 *
 *   estado        texto          forma (Lucide)             tono
 *   declarada     «Declarada»    círculo de trazos          neutro, borde de trazos
 *   en_revision   «En revisión»  reloj de arena             informativo
 *   validada      «Validada»     círculo con visto          éxito
 *   rechazada     «Rechazada»    círculo con aspa           peligro
 *
 * Un solo tono por estado: superficie, borde y texto salen de la misma
 * familia `--vt-sem-fb-*` (o de la neutra), que son los pares que mide
 * `check:contrast`.
 *
 * «Declarada» es neutra y no de advertencia: dice quién lo afirmó, no que
 * falte un trámite ni que algo vaya mal (`labels.ts`). El borde de trazos la
 * separa de las otras tres también sin color: es la única sin revisar.
 *
 * ÚSALO CUANDO muestres el estado de validación de una capacidad.
 * NO LO USES PARA la visibilidad (institucional o compartida): eso es texto
 * junto a la insignia, no otro estado de la misma escala. Ni para el estado de
 * una necesidad o de un desafío: tienen la suya (`Badge`). Ni como control: no
 * es interactiva —sin `tabindex`, sin hover—; lo que se puede hacer con una
 * capacidad son los botones de su fila.
 *
 * Densidades: una sola medida. Vive dentro de una celda, y lo que cambia con
 * la densidad es el aire de la celda (`--vt-density-cell-*`), no la insignia.
 * Temas: claro y oscuro por tokens semánticos. 1440 / 1024 / 390: sin cambios;
 * no es un objetivo táctil. No se anima nunca (CLAUDE.md § Movimiento).
 */

import { CircleCheck, CircleDashed, CircleHelp, CircleX, Hourglass } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { capabilityValidationLabel } from '@/services/labels';
import styles from './InsigniaDeValidacion.module.css';

type Tono = 'neutro' | 'informativo' | 'exito' | 'peligro';

interface Aspecto {
  tono: Tono;
  Icono: LucideIcon;
}

/** Los cuatro estados del CHECK de `capability.validation_status` (0013). */
const ASPECTO: Record<string, Aspecto> = {
  declarada: { tono: 'neutro', Icono: CircleDashed },
  en_revision: { tono: 'informativo', Icono: Hourglass },
  validada: { tono: 'exito', Icono: CircleCheck },
  rechazada: { tono: 'peligro', Icono: CircleX },
};

/**
 * Un estado que esta pantalla no conoce —uno que el servidor añada antes que
 * la web— no se disfraza de ninguno de los cuatro: neutro y con su propia
 * forma, para que no se lea como «declarada».
 */
const DESCONOCIDO: Aspecto = { tono: 'neutro', Icono: CircleHelp };

export interface InsigniaDeValidacionProps {
  /** `validationStatus` tal como llega del API. */
  estado: string;
}

export function InsigniaDeValidacion({ estado }: InsigniaDeValidacionProps) {
  const conocido = Object.prototype.hasOwnProperty.call(ASPECTO, estado);
  // Tras comprobar que la clave existe, no antes: `ASPECTO[estado]` a secas
  // devolvería `Object.prototype.toString` para un estado «toString».
  const { tono, Icono } = conocido ? (ASPECTO[estado] as Aspecto) : DESCONOCIDO;
  // Por lo mismo el texto de un estado desconocido es el valor tal cual, sin
  // pasar por el mapa de etiquetas: `capabilityValidationLabel('toString')`
  // devuelve una función, y React no pinta nada (medido en la prueba).
  const texto = conocido ? capabilityValidationLabel(estado) : estado;
  const clases = [
    styles.insignia,
    styles[`tono-${tono}`],
    // Sólo «declarada»: es la única que nadie ha revisado todavía.
    estado === 'declarada' ? styles.sinRevisar : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={clases} data-estado={estado}>
      {/* Decorativo: el nombre del estado es el texto, siempre visible. */}
      <Icono className={styles.icono} aria-hidden="true" focusable="false" />
      {texto}
    </span>
  );
}
