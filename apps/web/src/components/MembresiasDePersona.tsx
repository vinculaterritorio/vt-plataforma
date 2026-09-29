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
 * Aquí se ven como mucho `max` membresías, cada una como un Badge de `@vt/ui`
 * con la organización y el rol, recortadas con puntos suspensivos si no caben;
 * el resto se resume en «+N más», que es un BOTÓN de verdad (disclosure con
 * `aria-expanded`) y despliega la lista entera con organización, tipo y rol sin
 * recortar. La fila plegada mide siempre una línea, tenga una membresía o diez.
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

import { useId, useState } from 'react';
import { Badge, Button } from '@vt/ui';
import { getRoleLabel } from '@/services/roles';
import { organizationKindLabel } from '@/services/labels';
import type { PlatformPersonMembership } from '@/services/platform';
import styles from './MembresiasDePersona.module.css';

export interface MembresiasDePersonaProps {
  membresias: PlatformPersonMembership[];
  /** De quién son: da contexto al botón para quien usa lector de pantalla. */
  persona: string;
  /** Cuántas se ven plegadas. Dos caben en una línea a 1024 px. */
  max?: number;
}

export function MembresiasDePersona({ membresias, persona, max = 2 }: MembresiasDePersonaProps) {
  const [abierta, setAbierta] = useState(false);
  const panelId = useId();

  const visibles = membresias.slice(0, max);
  const ocultas = membresias.length - visibles.length;

  return (
    <div className={styles.celda}>
      <div className={styles.linea}>
        <ul className={styles.pastillas} aria-label={`Membresías de ${persona}`}>
          {visibles.map((m) => (
            <li key={m.membershipId} className={styles.item}>
              <Badge tone="neutral" size="compact" className={styles.pastilla}>
                <span className={styles.org}>{m.organizationName}</span>
                <span className={styles.separador} aria-hidden="true">
                  ·
                </span>
                <span className={styles.rol}>{getRoleLabel(m.role)}</span>
              </Badge>
            </li>
          ))}
        </ul>
        {ocultas > 0 && (
          <Button
            type="button"
            variant="tertiary"
            size="compact"
            className={`${styles.mas} vt-focus-inset`}
            aria-expanded={abierta}
            aria-controls={panelId}
            onClick={() => setAbierta((v) => !v)}
          >
            {abierta ? 'Ver menos' : `+${ocultas} más`}
            <span className={styles.soloLectores}>
              {abierta
                ? ` membresías de ${persona}`
                : ` ${ocultas === 1 ? 'membresía' : 'membresías'} de ${persona}`}
            </span>
          </Button>
        )}
      </div>
      {ocultas > 0 && (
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
