/**
 * CoropletaRegiones — organizaciones por región de Chile, sobre una silueta.
 *
 * El dato SIGUE siendo el nombre de la región (`organization.region`, texto): no
 * hay latitud ni longitud por organización y no se inventa ninguna. Lo que la
 * silueta añade no es dato nuevo, es la FORMA conocida de cada región —geografía
 * pública, no coordenadas fabricadas—, para que la distribución se lea de un
 * vistazo como el país que es. Es un cartograma ESTILIZADO: las 16 celdas
 * teselan de norte a sur con un perfil de ancho por región, no cartografía
 * oficial. La lista al lado lleva el nombre completo y el conteo, y es el
 * control accesible por teclado; la silueta es la lectura de un golpe y el clic
 * de ratón.
 *
 * Las 16 se pintan SIEMPRE, tengan datos o no: una región en cero es
 * información («aquí no hay»), no una ausencia que esconder.
 */
import { useMemo, useState } from 'react';
import { REGIONES, canonRegion, SIN_REGION } from '@/lib/regionesChile';
import styles from './CoropletaRegiones.module.css';

/**
 * Metadatos por región: sigla para la celda y el perfil de la silueta —`wf` el
 * ancho relativo (Chile se estrecha en el centro y se ensancha en el sur), `hw`
 * el alto relativo de su franja de latitud—.
 */
type MetaRegion = { ab: string; wf: number; hw: number };
const META: Record<(typeof REGIONES)[number], MetaRegion> = {
  'Arica y Parinacota': { ab: 'AP', wf: 0.58, hw: 0.8 },
  Tarapacá: { ab: 'TA', wf: 0.66, hw: 0.9 },
  Antofagasta: { ab: 'AN', wf: 0.8, hw: 1.15 },
  Atacama: { ab: 'AT', wf: 0.7, hw: 1.05 },
  Coquimbo: { ab: 'CO', wf: 0.56, hw: 0.95 },
  Valparaíso: { ab: 'VA', wf: 0.5, hw: 0.72 },
  Metropolitana: { ab: 'RM', wf: 0.4, hw: 0.56 },
  "O'Higgins": { ab: 'LI', wf: 0.46, hw: 0.7 },
  Maule: { ab: 'ML', wf: 0.52, hw: 0.86 },
  Ñuble: { ab: 'NB', wf: 0.42, hw: 0.56 },
  Biobío: { ab: 'BI', wf: 0.54, hw: 0.82 },
  'La Araucanía': { ab: 'AR', wf: 0.56, hw: 0.86 },
  'Los Ríos': { ab: 'LR', wf: 0.52, hw: 0.7 },
  'Los Lagos': { ab: 'LL', wf: 0.78, hw: 1.05 },
  Aysén: { ab: 'AI', wf: 0.86, hw: 1.15 },
  Magallanes: { ab: 'MA', wf: 0.98, hw: 1.3 },
};

const MAPW = 120;
const MAPH = 560;
const PAD_T = 10;
const PAD_B = 12;
const USABLE = MAPH - PAD_T - PAD_B;
const TOTAL_HW = REGIONES.reduce((s, r) => s + META[r].hw, 0);

/** Franjas de latitud: cada región ocupa una banda proporcional a su `hw`. */
type Banda = {
  region: (typeof REGIONES)[number];
  yTop: number;
  yBot: number;
  yMid: number;
  ct: number;
};
const GEO: Banda[] = (() => {
  let y = PAD_T;
  const arr: Banda[] = REGIONES.map((region) => {
    const h = USABLE * (META[region].hw / TOTAL_HW);
    const banda: Banda = { region, yTop: y, yBot: y + h, yMid: y + h / 2, ct: 0 };
    y += h;
    return banda;
  });
  for (const b of arr) b.ct = (b.yMid - PAD_T) / USABLE;
  return arr;
})();

/** Ancho de la silueta a la altura `t` (0 norte, 1 sur), interpolando por región. */
function widthAt(t: number): number {
  const tt = Math.max(0, Math.min(1, t));
  let lo = GEO[0]!;
  let hi = GEO[GEO.length - 1]!;
  for (let j = 0; j < GEO.length - 1; j++) {
    if (tt >= GEO[j]!.ct && tt <= GEO[j + 1]!.ct) {
      lo = GEO[j]!;
      hi = GEO[j + 1]!;
      break;
    }
  }
  if (tt <= GEO[0]!.ct) lo = hi = GEO[0]!;
  if (tt >= GEO[GEO.length - 1]!.ct) lo = hi = GEO[GEO.length - 1]!;
  const span = hi.ct - lo.ct || 1;
  const lin = lo === hi ? 0 : (tt - lo.ct) / span;
  const f = lin * lin * (3 - 2 * lin); // smoothstep: pendiente 0 en cada centro → sin quiebres
  const wf = META[lo.region].wf + (META[hi.region].wf - META[lo.region].wf) * f;
  return wf * (MAPW - 22) + 12;
}
const tOf = (y: number): number => (y - PAD_T) / USABLE;
const cxAt = (t: number): number =>
  MAPW / 2 + MAPW * 0.055 * (t - 0.5) + MAPW * 0.03 * Math.sin(t * Math.PI);
/** Costa del Pacífico: ondulada. */
const leftAt = (t: number): number => cxAt(t) - widthAt(t) / 2 + MAPW * 0.03 * Math.sin(t * 23 + 1.3);
/** Borde andino: casi recto. */
const rightAt = (t: number): number => cxAt(t) + widthAt(t) / 2 + MAPW * 0.012 * Math.sin(t * 9 + 0.4);

/** Contorno de una región: baja por la costa y sube por el borde andino. */
function cellPath(b: Banda): string {
  const K = 8;
  const pts: string[] = [];
  for (let s = 0; s <= K; s++) {
    const y = b.yTop + ((b.yBot - b.yTop) * s) / K;
    pts.push(`${leftAt(tOf(y)).toFixed(2)} ${y.toFixed(2)}`);
  }
  for (let s = K; s >= 0; s--) {
    const y = b.yTop + ((b.yBot - b.yTop) * s) / K;
    pts.push(`${rightAt(tOf(y)).toFixed(2)} ${y.toFixed(2)}`);
  }
  return `M${pts.join(' L')} Z`;
}

/*
 * ───────────────────────────── LOS PUNTOS DE LA CELDA, Y POR QUÉ TIENEN TOPE
 *
 * Cada organización de la región es un punto dentro de su celda: es lo que hace
 * que la silueta se lea de un golpe («aquí hay tres») sin recorrer la lista, y
 * es el gesto que la demo «Chile Vinculado» usaba.
 *
 * Los puntos CUENTAN, así que tienen tope: en una celda de 40 px de alto no
 * caben cuarenta, y dibujar doce diría «doce». Pasado `MAX_PUNTOS` la celda pone
 * el NÚMERO en vez de los puntos. Un dibujo que parece contar y no cuenta es la
 * misma mentira que un listado cortado en silencio.
 *
 * El reparto es determinista —dos filas fijas, repartidas por el ancho de la
 * celda a esa altura— para que la suite vea siempre lo mismo y para que la
 * imagen no baile entre renders.
 */
const MAX_PUNTOS = 12;
const R_PUNTO = 1.7;

function puntosDe(b: Banda, n: number): { x: number; y: number }[] {
  if (n <= 0 || n > MAX_PUNTOS) return [];
  const alto = b.yBot - b.yTop;
  // Filas a 0.28 y 0.76 del alto: la sigla vive en el centro y no se pisan.
  const filas = n <= 6 ? [0.74] : [0.26, 0.76];
  const porFila = Math.ceil(n / filas.length);
  const pts: { x: number; y: number }[] = [];
  let k = 0;
  for (const fr of filas) {
    if (k >= n) break;
    const y = b.yTop + alto * fr;
    const t = tOf(y);
    const x0 = leftAt(t);
    const x1 = rightAt(t);
    const margen = Math.min(5, (x1 - x0) * 0.18);
    const enEsta = Math.min(porFila, n - k);
    for (let i = 0; i < enEsta; i++, k++) {
      pts.push({ x: x0 + margen + ((x1 - x0 - 2 * margen) * (i + 1)) / (enEsta + 1), y });
    }
  }
  return pts;
}

/** Contorno único del país: unifica las celdas con un borde limpio y continuo. *//** Dónde va el número cuando hay demasiadas para puntos: justo bajo la sigla. */
function alturaConteo(b: Banda): number {
  return Math.min(11, (b.yBot - b.yTop) * 0.33) + 2;
}


const OUTLINE: string = (() => {
  const K = 130;
  const izq: string[] = [];
  const der: string[] = [];
  for (let s = 0; s <= K; s++) {
    const y = PAD_T + (USABLE * s) / K;
    const t = tOf(y);
    izq.push(`${leftAt(t).toFixed(2)} ${y.toFixed(2)}`);
    der.push(`${rightAt(t).toFixed(2)} ${y.toFixed(2)}`);
  }
  der.reverse();
  return `M${izq.join(' L')} L${der.join(' L')} Z`;
})();

export function CoropletaRegiones({
  byRegion,
  onSelectRegion,
  regionExterna,
  onRegionHover,
}: {
  byRegion: { region: string | null; total: number }[];
  onSelectRegion?: (region: string) => void;
  /** Región resaltada desde fuera (el grafo): se ilumina como si pasaran el cursor. */
  regionExterna?: string | null;
  /** Avisa hacia fuera qué región se está señalando (o null al salir). */
  onRegionHover?: (region: string | null) => void;
}) {
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [resaltada, setResaltada] = useState<string | null>(null);

  const { totales, sinUbicar } = useMemo(() => {
    const totales = new Map<string, number>(REGIONES.map((r) => [r, 0]));
    let sinUbicar = 0;
    for (const { region, total } of byRegion) {
      const canon = canonRegion(region);
      if (canon) totales.set(canon, (totales.get(canon) ?? 0) + total);
      else sinUbicar += total; // null o un nombre que no casa ninguna de las 16
    }
    return { totales, sinUbicar };
  }, [byRegion]);

  const max = Math.max(1, ...totales.values());

  // Intensidad por total, con tokens: 0 = fondo hundido; >0 interpola el acento
  // sobre la superficie. Arranca en 30% para que un solo vínculo ya se vea. No
  // hay literales de color.
  const relleno = (total: number) =>
    total === 0
      ? 'var(--vt-sem-bg-sunken)'
      : `color-mix(in srgb, var(--vt-sem-int-rest) ${30 + (total / max) * 60}%, var(--vt-sem-bg-surface))`;

  const elegir = (region: string) => {
    setSeleccion((s) => (s === region ? null : region));
    onSelectRegion?.(region);
  };
  const entra = (region: string) => {
    setResaltada(region);
    onRegionHover?.(region);
  };
  const sale = (region: string) => {
    setResaltada((r) => (r === region ? null : r));
    onRegionHover?.(null);
  };

  // El hover propio manda; si no hay, el que llegue del grafo. `SIN_REGION` viaja
  // por el mismo canal que las regiones —es la ausencia de región hecha foco—, y
  // se compara ANTES de canonizar porque no casa ninguna de las 16.
  const externaEsSinUbicar = regionExterna === SIN_REGION;
  const externaCanon = externaEsSinUbicar ? null : canonRegion(regionExterna ?? null);
  const resaltadaEfectiva = resaltada ?? (externaEsSinUbicar ? SIN_REGION : externaCanon);

  const plural = (n: number) => (n === 1 ? 'organización' : 'organizaciones');
  // El foco (lo que se nombra y resalta) es el resaltado efectivo, si no la selección.
  const foco = resaltadaEfectiva ?? seleccion;
  const focoEsSinUbicar = foco === SIN_REGION;
  const focoTotal = focoEsSinUbicar ? sinUbicar : foco ? (totales.get(foco) ?? 0) : 0;

  return (
    <figure className={styles.figura}>
      <div className={styles.panel}>
        <svg
          role="img"
          aria-label={`Organizaciones por región de Chile, de norte a sur, en ${REGIONES.length} regiones.`}
          viewBox={`0 0 ${MAPW} ${MAPH}`}
          className={styles.silueta}
        >
          {GEO.map((b) => {
            const total = totales.get(b.region) ?? 0;
            const sel = seleccion === b.region;
            const hov = resaltadaEfectiva === b.region;
            const atenuada = resaltadaEfectiva != null && !hov;
            return (
              <path
                key={b.region}
                data-region={b.region}
                data-total={String(total)}
                data-selected={sel ? 'true' : undefined}
                data-hover={hov ? 'true' : undefined}
                d={cellPath(b)}
                fill={relleno(total)}
                stroke={sel ? 'var(--vt-sem-int-rest)' : 'var(--vt-sem-border-subtle)'}
                strokeWidth={sel ? 1.8 : 0.6}
                className={atenuada ? `${styles.celda} ${styles.atenuada}` : styles.celda}
                onClick={() => elegir(b.region)}
                onMouseEnter={() => entra(b.region)}
                onMouseLeave={() => sale(b.region)}
              />
            );
          })}
          {/*
           * La sigla y los puntos van DESPUÉS de las celdas y ANTES del contorno:
           * encima del relleno, debajo del borde del país. `pointer-events:none`
           * en el CSS para que el clic siga siendo de la celda y no de su letra.
           */}
          {GEO.map((b) => {
            const total = totales.get(b.region) ?? 0;
            const pts = puntosDe(b, total);
            const atenuada = resaltadaEfectiva != null && resaltadaEfectiva !== b.region;
            return (
              <g
                key={`m${b.region}`}
                aria-hidden="true"
                data-dim={atenuada ? 'true' : undefined}
                className={styles.marcas}
              >
                <text
                  data-sigla={META[b.region].ab}
                  data-region={b.region}
                  x={cxAt(b.ct)}
                  y={b.yMid + 2.2}
                  textAnchor="middle"
                  className={styles.sigla}
                >
                  {META[b.region].ab}
                </text>
                {pts.map((p, i) => (
                  <circle
                    key={`p${i}`}
                    data-punto=""
                    data-region={b.region}
                    cx={p.x}
                    cy={p.y}
                    r={R_PUNTO}
                    className={styles.punto}
                  />
                ))}
                {total > MAX_PUNTOS && (
                  <text
                    data-conteo=""
                    data-region={b.region}
                    x={cxAt(b.ct)}
                    y={b.yMid + alturaConteo(b)}
                    textAnchor="middle"
                    className={styles.conteo}
                  >
                    {total}
                  </text>
                )}
              </g>
            );
          })}
          {/* Borde único del país por encima de las celdas: da una forma limpia. */}
          <path d={OUTLINE} className={styles.contorno} aria-hidden="true" />
        </svg>

        <ol className={styles.barras}>
          {GEO.map((b) => {
            const total = totales.get(b.region) ?? 0;
            const sel = seleccion === b.region;
            const hov = resaltadaEfectiva === b.region;
            const pct = Math.round((total / max) * 100);
            const clase = [styles.fila, sel ? styles.filaSel : '', hov ? styles.filaHover : '']
              .filter(Boolean)
              .join(' ');
            return (
              <li key={b.region}>
                <button
                  type="button"
                  className={clase}
                  aria-pressed={sel}
                  data-hover={hov ? 'true' : undefined}
                  onClick={() => elegir(b.region)}
                  onMouseEnter={() => entra(b.region)}
                  onMouseLeave={() => sale(b.region)}
                  onFocus={() => entra(b.region)}
                  onBlur={() => sale(b.region)}
                >
                  <span className={styles.filaNombre}>{b.region}</span>
                  <span className={styles.track} aria-hidden="true">
                    <span
                      className={styles.barra}
                      style={{ width: `${pct}%`, background: relleno(total) }}
                    />
                  </span>
                  <span className={styles.filaTotal}>{total}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div className={styles.escala} aria-hidden="true">
        <span>0</span>
        <span
          className={styles.escalaBar}
          style={{ background: `linear-gradient(90deg, var(--vt-sem-bg-sunken), ${relleno(max)})` }}
        />
        <span>{max}</span>
      </div>

      <figcaption role="status" aria-live="polite" className={styles.aviso}>
        {foco
          ? focoEsSinUbicar
            ? `Sin ubicar: ${sinUbicar} ${plural(sinUbicar)}.`
            : `${foco}: ${focoTotal} ${plural(focoTotal)}.`
          : 'Pasa el cursor o elige una región.'}
      </figcaption>

      {sinUbicar > 0 && (
        /*
         * «Sin ubicar» es un vínculo vivo, no un pie de página: se puede enfocar
         * con teclado y al señalarlo cruza con el grafo —ilumina allí los nodos
         * cuya región no se conoce— por el mismo canal que las regiones. La
         * ausencia de región deja de ser una nota al pie para ser algo que se
         * puede mirar.
         */
        <button
          type="button"
          className={
            resaltadaEfectiva === SIN_REGION
              ? `${styles.sinUbicar} ${styles.sinUbicarActiva}`
              : styles.sinUbicar
          }
          aria-pressed={seleccion === SIN_REGION}
          data-hover={resaltadaEfectiva === SIN_REGION ? 'true' : undefined}
          onClick={() => elegir(SIN_REGION)}
          onMouseEnter={() => entra(SIN_REGION)}
          onMouseLeave={() => sale(SIN_REGION)}
          onFocus={() => entra(SIN_REGION)}
          onBlur={() => sale(SIN_REGION)}
        >
          {sinUbicar}{' '}
          {sinUbicar === 1 ? 'organización' : 'organizaciones'} sin ubicar: su
          región no coincide con ninguna de las dieciséis (o está sin declarar).
        </button>
      )}
    </figure>
  );
}
