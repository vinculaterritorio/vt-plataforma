/**
 * CoropletaRegiones — organizaciones por región de Chile, como mapa de celdas.
 *
 * NO es un mapa geográfico: el esquema no guarda latitud ni longitud, sólo el
 * nombre de la región (`organization.region`, texto). Inventar polígonos sería
 * inventar dato. Un tile-grid —las 16 regiones como celdas ordenadas de norte a
 * sur, que es como Chile se lee— muestra la distribución sin fingir geografía.
 * Un mapa de pines exigiría georreferenciar, que es dato nuevo y decisión del
 * dueño.
 *
 * Las 16 se pintan SIEMPRE, tengan datos o no: una región en cero es
 * información («aquí no hay»), no una ausencia que esconder.
 */
import { useMemo } from 'react';
import styles from './CoropletaRegiones.module.css';

/** Las 16 regiones, de norte a sur — el orden en que Chile se recorre. */
const REGIONES = [
  'Arica y Parinacota',
  'Tarapacá',
  'Antofagasta',
  'Atacama',
  'Coquimbo',
  'Valparaíso',
  'Metropolitana',
  "O'Higgins",
  'Maule',
  'Ñuble',
  'Biobío',
  'La Araucanía',
  'Los Ríos',
  'Los Lagos',
  'Aysén',
  'Magallanes',
] as const;

/** Normaliza para casar texto libre: sin tildes, minúsculas, sin «región de». */
function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // marcas diacríticas combinantes (tildes, la ñ)
    .replace(/\b(?:region(?:es)?|del?)\b/g, '') // «región», «de», «del»: sin backtracking anidado (ReDoS)
    .replace(/[^a-z0-9]/g, '');
}

const CANON = new Map(REGIONES.map((r) => [norm(r), r]));

export function CoropletaRegiones({
  byRegion,
}: {
  byRegion: { region: string | null; total: number }[];
}) {
  const { totales, sinUbicar } = useMemo(() => {
    const totales = new Map<string, number>(REGIONES.map((r) => [r, 0]));
    let sinUbicar = 0;
    for (const { region, total } of byRegion) {
      const canon = region ? CANON.get(norm(region)) : undefined;
      if (canon) totales.set(canon, (totales.get(canon) ?? 0) + total);
      else sinUbicar += total; // null o un nombre que no casa ninguna de las 16
    }
    return { totales, sinUbicar };
  }, [byRegion]);

  const max = Math.max(1, ...totales.values());

  // Intensidad por total, con tokens: 0 = fondo hundido; >0 interpola opacidad
  // sobre el color de acento. No hay literales de color.
  const relleno = (total: number) =>
    total === 0
      ? 'var(--vt-sem-bg-sunken)'
      : `color-mix(in srgb, var(--vt-sem-int-primary) ${20 + (total / max) * 70}%, var(--vt-sem-bg-surface))`;

  const CELDA_H = 34;
  const ANCHO = 220;

  return (
    <figure className={styles.figura}>
      <svg
        role="img"
        aria-label={`Organizaciones por región de Chile, de norte a sur, en ${REGIONES.length} regiones.`}
        viewBox={`0 0 ${ANCHO} ${REGIONES.length * CELDA_H}`}
        className={styles.lienzo}
      >
        {REGIONES.map((region, i) => {
          const total = totales.get(region) ?? 0;
          const y = i * CELDA_H;
          return (
            <g key={region} data-region={region} data-total={String(total)}>
              <rect
                x={0}
                y={y + 1}
                width={ANCHO}
                height={CELDA_H - 2}
                fill={relleno(total)}
                stroke="var(--vt-sem-border-subtle)"
                strokeWidth={1}
                rx={3}
              />
              <text x={10} y={y + CELDA_H / 2 + 4} className={styles.nombre}>
                {region}
              </text>
              <text
                x={ANCHO - 12}
                y={y + CELDA_H / 2 + 4}
                textAnchor="end"
                className={styles.total}
              >
                {total}
              </text>
            </g>
          );
        })}
      </svg>
      {sinUbicar > 0 && (
        <p className={styles.sinUbicar}>
          {sinUbicar}{' '}
          {sinUbicar === 1 ? 'organización' : 'organizaciones'} sin ubicar: su
          región no coincide con ninguna de las dieciséis (o está sin declarar).
        </p>
      )}
    </figure>
  );
}
