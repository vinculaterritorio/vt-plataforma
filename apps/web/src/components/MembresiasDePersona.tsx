/**
 * Las membresías de una persona, en UNA línea de la tabla (#230, VT-16).
 *
 * ──────────────────────────────────────────────── QUÉ ARREGLA
 *
 * `/admin/users` apilaba un `<div>` de texto por membresía en TRES columnas
 * (organización, tipo, rol). Con cuatro membresías la fila medía cuatro líneas
 * y la de al lado una; la tabla dejaba de leerse por filas y encontrar a una
 * persona costaba recorrerla entera. El «arreglo» 189e943 tocó
 * `/admin/organizations` y esta pantalla siguió igual.
 *
 * Aquí se ve como mucho `max` membresías (una, por defecto), cada una como una
 * pastilla con la organización y el rol, recortadas con puntos suspensivos si no
 * caben; el resto se resume en «+N más», que es un BOTÓN de verdad (disclosure
 * con `aria-expanded`) y despliega la lista entera con organización, tipo y rol
 * sin recortar. La fila plegada mide siempre una línea, tenga una membresía o
 * diez.
 *
 * ──────────────────────────────────────────────── LO QUE CORRIGIÓ QA (29-09)
 *
 * La primera versión desbordaba la tabla a 1440 y 1024: `white-space: nowrap`
 * en una tabla `auto` fija el ANCHO MÍNIMO de la celda al texto entero, y
 * `min-width: 0` no lo baja. La tabla medía 1775 px y «Estado» y «Acciones»
 * quedaban fuera de la vista en todas las filas. Ahora:
 *
 *   · `.celda { width: 0; min-width: 100% }`: la celda no aporta ancho mínimo
 *     propio y ocupa lo que la columna le da; la columna lleva su ancho
 *     (`COLUMNA_MEMBRESIAS`, 45 %).
 *   · Una sola pastilla plegada, no dos: con dos, a 1440 los nombres quedaban
 *     en 59–124 px.
 *   · Bajo 768 px (la tabla ya es una tarjeta por persona) las pastillas se
 *     apilan y el texto parte línea: a 390 el nombre quedaba en 0–33 px porque
 *     cedía antes que el rol.
 *   · Si algo quedó recortado, el botón aparece aunque no sobre ninguna
 *     membresía («Ver completa»): con una sola y el nombre cortado, el nombre
 *     entero sólo existía para el lector de pantalla.
 *   · La pastilla ya no es el `Badge` de estado: aquel pone MAYÚSCULAS a 10,5 px
 *     y un glifo «◌» que se lee como un estado. Un nombre propio no es un estado.
 *   · Entre organización y rol, el lector de pantalla oye «, »: el «·» visible
 *     es decorativo y, oculto, juntaba los dos nombres en uno.
 *
 * ──────────────────────────────────────────────── LO QUE NO HACE
 *
 * - No inventa abreviaturas. El directorio no trae sigla de la organización
 *   (`PlatformPersonMembership` sólo lleva `organizationName`); recortar el
 *   nombre legal con CSS es honesto, fabricar «GORE LA» no.
 * - No usa tooltip: un tooltip no se alcanza por teclado ni en pantalla táctil.
 * - No anima el despliegue: es contenido de datos (CLAUDE.md §Movimiento).
 */
'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@vt/ui';
import { getRoleLabel } from '@/services/roles';
import { organizationKindLabel } from '@/services/labels';
import type { PlatformPersonMembership } from '@/services/platform';
import styles from './MembresiasDePersona.module.css';

/** Para el `<th>` y el `<td>` de la columna: le da su ancho (45 %) en escritorio. */
export const COLUMNA_MEMBRESIAS = styles.columna;

export interface MembresiasDePersonaProps {
  membresias: PlatformPersonMembership[];
  /** De quién son: da contexto al botón para quien usa lector de pantalla. */
  persona: string;
  /** Cuántas se ven plegadas. Una: con dos, a 1440 px los nombres no se leían. */
  max?: number;
}

/** ¿Algún texto de las pastillas está cortado con puntos suspensivos? */
function hayRecorte(lista: HTMLElement | null): boolean {
  if (!lista) return false;
  return [...lista.querySelectorAll<HTMLElement>('[data-recortable]')].some(
    (el) => el.scrollWidth > el.clientWidth,
  );
}

export function MembresiasDePersona({ membresias, persona, max = 1 }: MembresiasDePersonaProps) {
  const [abierta, setAbierta] = useState(false);
  const [recortada, setRecortada] = useState(false);
  const panelId = useId();
  const listaRef = useRef<HTMLUListElement>(null);

  const visibles = membresias.slice(0, max);
  const ocultas = membresias.length - visibles.length;

  // Se mide tras pintar y cada vez que cambia el ancho: al redimensionar la
  // ventana, un nombre que cabía puede dejar de caber, y al revés.
  useLayoutEffect(() => {
    const lista = listaRef.current;
    const medir = () => setRecortada(hayRecorte(lista));
    medir();
    if (!lista || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(medir);
    obs.observe(lista);
    return () => obs.disconnect();
  }, [membresias, max]);

  /*
   * #289: el botón no se desmonta mientras su panel esté abierto ni mientras
   * tenga el foco. Con «Ver completa» abierto, estrechar la ventana de 1024 a
   * 390 px quita el recorte (bajo 768 el texto parte línea) y el botón y el
   * panel desaparecían con el foco dentro: el foco caía en <body>. Lo mismo al
   * plegar ya sin recorte. Cuando el foco sale por su pie y nada lo justifica,
   * se retira: un botón que no despliega nada nuevo es un control inútil.
   */
  const [conFoco, setConFoco] = useState(false);
  const conBoton = ocultas > 0 || recortada || abierta || conFoco;

  return (
    <div className={styles.celda}>
      <div className={styles.linea}>
        <ul ref={listaRef} className={styles.pastillas} aria-label={`Membresías de ${persona}`}>
          {visibles.map((m) => (
            <li key={m.membershipId} className={styles.item}>
              <span className={styles.pastilla}>
                <span className={styles.org} data-recortable>
                  {m.organizationName}
                </span>
                <span className={styles.separador} aria-hidden="true">
                  ·
                </span>
                <span className={styles.soloLectores}>, </span>
                <span className={styles.rol} data-recortable>
                  {getRoleLabel(m.role)}
                </span>
              </span>
            </li>
          ))}
        </ul>
        {conBoton && (
          <Button
            type="button"
            variant="tertiary"
            size="compact"
            className={`${styles.mas} vt-focus-inset`}
            aria-expanded={abierta}
            aria-controls={panelId}
            onClick={() => setAbierta((v) => !v)}
            onFocus={() => setConFoco(true)}
            onBlur={() => setConFoco(false)}
          >
            {abierta ? 'Ver menos' : ocultas > 0 ? `+${ocultas} más` : 'Ver completa'}
            <span className={styles.soloLectores}>
              {abierta || ocultas === 0
                ? ` ${membresias.length === 1 ? 'membresía' : 'membresías'} de ${persona}`
                : ` ${ocultas === 1 ? 'membresía' : 'membresías'} de ${persona}`}
            </span>
          </Button>
        )}
      </div>
      {conBoton && (
        <ul id={panelId} className={styles.detalle} hidden={!abierta}>
          {membresias.map((m) => (
            <li key={m.membershipId}>
              <span className={styles.detalleOrg}>{m.organizationName}</span>
              {' — '}
              {organizationKindLabel(m.organizationKind)}
              {' · '}
              {getRoleLabel(m.role)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
