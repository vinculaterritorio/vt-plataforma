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
 *
 * SMALL-N (P-16, k = 5, #245): el API manda `total: null` para una región con
 * menos de k organizaciones. Esa región NO es cero —hay alguna— ni tiene número:
 * se escribe «menos de k», se pinta con el tono mínimo y un borde discontinuo
 * (forma, no sólo color), y no lleva puntos, que contarían lo que se calla.
 */
import { useMemo, useState } from 'react';
import { SIN_REGION, crearCanon } from '@/lib/regionesChile';
import type { RegionDelCatalogo } from '@/services/territorio';
import styles from './CoropletaRegiones.module.css';

/**
 * Metadatos por región: sigla para la celda y el perfil de la silueta —`wf` el
 * ancho relativo (Chile se estrecha en el centro y se ensancha en el sur), `hw`
 * el alto relativo de su franja de latitud—.
 */
type MetaRegion = { ab: string; wf: number; hw: number };
/*
 * La silueta va por CÓDIGO oficial, no por nombre.
 *
 * Esto es lo único del territorio que se queda en el frontend, y se queda porque
 * NO es dato del Estado: es un dibujo. El ancho y el alto de cada franja son
 * decisiones de cartograma, no cifras que SUBDERE publique.
 *
 * Indexarlo por el código y no por el nombre es lo que impide que un renombre
 * —«Aysén» pasa a llamarse de otra forma— deje una región sin forma sin que
 * nadie se entere. Y si el catálogo trae una región que esto no conoce, NO
 * desaparece: la lista de abajo la sigue enseñando y se dice que al mapa le
 * falta su forma. La ausencia no se disfraza de cero.
 */
const META: Record<string, MetaRegion> = {
  '15': { ab: 'AP', wf: 0.58, hw: 0.8 },
  '01': { ab: 'TA', wf: 0.66, hw: 0.9 },
  '02': { ab: 'AN', wf: 0.8, hw: 1.15 },
  '03': { ab: 'AT', wf: 0.7, hw: 1.05 },
  '04': { ab: 'CO', wf: 0.56, hw: 0.95 },
  '05': { ab: 'VA', wf: 0.5, hw: 0.72 },
  '13': { ab: 'RM', wf: 0.4, hw: 0.56 },
  '06': { ab: 'LI', wf: 0.46, hw: 0.7 },
  '07': { ab: 'ML', wf: 0.52, hw: 0.86 },
  '16': { ab: 'NB', wf: 0.42, hw: 0.56 },
  '08': { ab: 'BI', wf: 0.54, hw: 0.82 },
  '09': { ab: 'AR', wf: 0.56, hw: 0.86 },
  '14': { ab: 'LR', wf: 0.52, hw: 0.7 },
  '10': { ab: 'LL', wf: 0.78, hw: 1.05 },
  '11': { ab: 'AI', wf: 0.86, hw: 1.15 },
  '12': { ab: 'MA', wf: 0.98, hw: 1.3 },
};

/*
 * Los puntos de la celda CUENTAN, así que tienen tope: en una celda de 40 px de
 * alto no caben cuarenta, y dibujar doce diría «doce». Pasado el tope, la celda
 * pone el número. Un dibujo que parece contar y no cuenta es la misma mentira
 * que un listado cortado en silencio.
 */
const MAX_PUNTOS = 12;
const R_PUNTO = 1.7;

const MAPW = 120;
const MAPH = 560;
const PAD_T = 10;
const PAD_B = 12;
const USABLE = MAPH - PAD_T - PAD_B;
/**
 * La geometría de la silueta, CALCULADA del catálogo que llega.
 *
 * Antes era una constante de módulo, porque las dieciséis regiones también lo
 * eran. Ahora las regiones vienen del API y su orden lo decide el catálogo
 * (`orden`, de norte a sur), así que la silueta se arma cuando se sabe qué país
 * hay que dibujar. Se devuelve todo junto —bandas, celdas y contorno— para que
 * nadie pueda dibujar el contorno de un país y las celdas de otro.
 *
 * Las regiones del catálogo SIN forma conocida se quedan fuera del dibujo y se
 * devuelven aparte: la lista las sigue enseñando y la pantalla lo dice. Una
 * región que existe y no se ve sería exactamente el defecto que esta pantalla
 * vino a arreglar.
 */
export type Banda = {
  codigo: string;
  nombre: string;
  yTop: number;
  yBot: number;
  yMid: number;
  ct: number;
};

export function crearGeometria(regiones: readonly RegionDelCatalogo[]) {
  const dibujables = regiones.filter((r) => META[r.codigo]);
  const sinForma = regiones.filter((r) => !META[r.codigo]);
  const totalHw = dibujables.reduce((acc, r) => acc + META[r.codigo]!.hw, 0) || 1;

  let y = PAD_T;
  const bandas: Banda[] = dibujables.map((r) => {
    const h = USABLE * (META[r.codigo]!.hw / totalHw);
    const banda: Banda = {
      codigo: r.codigo,
      nombre: r.nombreCorto,
      yTop: y,
      yBot: y + h,
      yMid: y + h / 2,
      ct: 0,
    };
    y += h;
    return banda;
  });
  for (const b of bandas) b.ct = (b.yMid - PAD_T) / USABLE;

  /** Ancho de la silueta a la altura `t` (0 norte, 1 sur), interpolando por región. */
  function widthAt(t: number): number {
    if (bandas.length === 0) return 12;
    const tt = Math.max(0, Math.min(1, t));
    let lo = bandas[0]!;
    let hi = bandas[bandas.length - 1]!;
    for (let j = 0; j < bandas.length - 1; j++) {
      if (tt >= bandas[j]!.ct && tt <= bandas[j + 1]!.ct) {
        lo = bandas[j]!;
        hi = bandas[j + 1]!;
        break;
      }
    }
    if (tt <= bandas[0]!.ct) lo = hi = bandas[0]!;
    if (tt >= bandas[bandas.length - 1]!.ct) lo = hi = bandas[bandas.length - 1]!;
    const span = hi.ct - lo.ct || 1;
    const lin = lo === hi ? 0 : (tt - lo.ct) / span;
    const f = lin * lin * (3 - 2 * lin); // smoothstep: pendiente 0 en cada centro → sin quiebres
    const wf = META[lo.codigo]!.wf + (META[hi.codigo]!.wf - META[lo.codigo]!.wf) * f;
    return wf * (MAPW - 22) + 12;
  }
  const tOf = (yy: number): number => (yy - PAD_T) / USABLE;
  const cxAt = (t: number): number =>
    MAPW / 2 + MAPW * 0.055 * (t - 0.5) + MAPW * 0.03 * Math.sin(t * Math.PI);
  /** Costa del Pacífico: ondulada. */
  const leftAt = (t: number): number =>
    cxAt(t) - widthAt(t) / 2 + MAPW * 0.03 * Math.sin(t * 23 + 1.3);
  /** Borde andino: casi recto. */
  const rightAt = (t: number): number =>
    cxAt(t) + widthAt(t) / 2 + MAPW * 0.012 * Math.sin(t * 9 + 0.4);

  /** Contorno de una región: baja por la costa y sube por el borde andino. */
  function cellPath(b: Banda): string {
    const K = 8;
    const pts: string[] = [];
    for (let k = 0; k <= K; k++) {
      const yy = b.yTop + ((b.yBot - b.yTop) * k) / K;
      pts.push(`${leftAt(tOf(yy)).toFixed(2)} ${yy.toFixed(2)}`);
    }
    for (let k = K; k >= 0; k--) {
      const yy = b.yTop + ((b.yBot - b.yTop) * k) / K;
      pts.push(`${rightAt(tOf(yy)).toFixed(2)} ${yy.toFixed(2)}`);
    }
    return `M${pts.join(' L')} Z`;
  }

  /** Contorno único del país: unifica las celdas con un borde limpio y continuo. */
  const outline = (() => {
    if (bandas.length === 0) return '';
    const K = 130;
    const izq: string[] = [];
    const der: string[] = [];
    for (let k = 0; k <= K; k++) {
      const yy = PAD_T + (USABLE * k) / K;
      const t = tOf(yy);
      izq.push(`${leftAt(t).toFixed(2)} ${yy.toFixed(2)}`);
      der.push(`${rightAt(t).toFixed(2)} ${yy.toFixed(2)}`);
    }
    der.reverse();
    return `M${izq.join(' L')} L${der.join(' L')} Z`;
  })();

  /**
   * Puntos dentro de una celda: reparto determinista en dos filas fijas, por el
   * ancho de la celda a esa altura. Determinista para que la suite vea siempre
   * lo mismo y para que la imagen no baile entre renders.
   */
  function puntosDe(b: Banda, n: number): { x: number; y: number }[] {
    if (n <= 0 || n > MAX_PUNTOS) return [];
    const alto = b.yBot - b.yTop;
    // Filas a 0.26 y 0.76 del alto: la sigla vive en el centro y no se pisan.
    const filas = n <= 6 ? [0.74] : [0.26, 0.76];
    const porFila = Math.ceil(n / filas.length);
    const pts: { x: number; y: number }[] = [];
    let k = 0;
    for (const fr of filas) {
      if (k >= n) break;
      const yy = b.yTop + alto * fr;
      const t = tOf(yy);
      const x0 = leftAt(t);
      const x1 = rightAt(t);
      const margen = Math.min(5, (x1 - x0) * 0.18);
      const enEsta = Math.min(porFila, n - k);
      for (let i = 0; i < enEsta; i++, k++) {
        pts.push({ x: x0 + margen + ((x1 - x0 - 2 * margen) * (i + 1)) / (enEsta + 1), y: yy });
      }
    }
    return pts;
  }

  return { bandas, sinForma, cellPath, cxAt, outline, puntosDe };
}

/** Contorno único del país: unifica las celdas con un borde limpio y continuo. *//** Dónde va el número cuando hay demasiadas para puntos: justo bajo la sigla. */
function alturaConteo(b: Banda): number {
  return Math.min(11, (b.yBot - b.yTop) * 0.33) + 2;
}



export function CoropletaRegiones({
  byRegion,
  regiones,
  onSelectRegion,
  regionExterna,
  onRegionHover,
  umbral,
}: {
  /** `total: null` = región bajo el umbral small-N: existe, sin número (P-16). */
  byRegion: { region: string | null; total: number | null }[];
  /** El k con el que el API suprimió (`umbralSmallN` de /network). */
  umbral?: number;
  /**
   * El catálogo del Estado, tal como lo sirve el API. Llega por props y no se
   * pide aquí: quien pinta el mapa y quien pinta el grafo tienen que canonizar
   * contra EL MISMO catálogo, y dos peticiones distintas pueden traer dos.
   */
  regiones: readonly RegionDelCatalogo[];
  onSelectRegion?: (region: string) => void;
  /** Región resaltada desde fuera (el grafo): se ilumina como si pasaran el cursor. */
  regionExterna?: string | null;
  /** Avisa hacia fuera qué región se está señalando (o null al salir). */
  onRegionHover?: (region: string | null) => void;
}) {
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [resaltada, setResaltada] = useState<string | null>(null);

  const geo = useMemo(() => crearGeometria(regiones), [regiones]);
  const canonRegion = useMemo(() => crearCanon(regiones), [regiones]);

  const { totales, protegidas, sinUbicar, sinUbicarProtegida } = useMemo(() => {
    const totales = new Map<string, number>(regiones.map((r) => [r.nombreCorto, 0]));
    // Regiones con al menos una celda bajo el umbral: su número NO se conoce.
    const protegidas = new Set<string>();
    let sinUbicar = 0;
    let sinUbicarProtegida = false;
    for (const { region, total } of byRegion) {
      const canon = canonRegion(region);
      if (canon) {
        if (total === null) protegidas.add(canon);
        else totales.set(canon, (totales.get(canon) ?? 0) + total);
      } else if (total === null) {
        sinUbicarProtegida = true; // null o un nombre que no casa ninguna del catálogo
      } else {
        sinUbicar += total;
      }
    }
    return { totales, protegidas, sinUbicar, sinUbicarProtegida };
  }, [byRegion, regiones, canonRegion]);

  const menosDe = umbral != null ? `menos de ${umbral}` : 'menos del mínimo publicable';
  /**
   * La cifra en texto. Protegida y sin parte exacta: «menos de k». Protegida
   * CON parte exacta (una región que llega por dos nombres, uno bajo k): «más
   * de N», que es cierto sin decir cuánto más.
   */
  const cifra = (exacto: number, protegida: boolean): string =>
    !protegida ? String(exacto) : exacto > 0 ? `más de ${exacto}` : menosDe;
  /**
   * La forma CORTA de la misma cifra, para la columna estrecha de la lista:
   * «menos de 5» no cabe en 1440 sin cortar «Metropolitana» (QA, 29-09). Lo
   * que se ve es «< 5»; lo que se lee con lector de pantalla es la frase entera
   * (`cifra`), y el aviso de debajo explica el signo.
   */
  const cifraCorta = (exacto: number, protegida: boolean): string =>
    !protegida ? String(exacto) : exacto > 0 ? `> ${exacto}` : umbral != null ? `< ${umbral}` : '< k';

  const max = Math.max(1, ...totales.values());

  // Intensidad por total, con tokens: 0 = fondo hundido; >0 interpola el acento
  // sobre la superficie. Arranca en 30% para que un solo vínculo ya se vea. No
  // hay literales de color.
  const relleno = (total: number, protegida = false) =>
    total === 0 && !protegida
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
  const focoProtegida = focoEsSinUbicar ? sinUbicarProtegida : foco ? protegidas.has(foco) : false;
  const hayProtegidas = protegidas.size > 0 || sinUbicarProtegida;

  return (
    <figure className={styles.figura}>
      <div className={styles.panel}>
        <svg
          role="img"
          aria-label={`Organizaciones por región de Chile, de norte a sur, en ${geo.bandas.length} regiones.`}
          viewBox={`0 0 ${MAPW} ${MAPH}`}
          className={styles.silueta}
        >
          {geo.bandas.map((b) => {
            const total = totales.get(b.nombre) ?? 0;
            const protegida = protegidas.has(b.nombre);
            const sel = seleccion === b.nombre;
            const hov = resaltadaEfectiva === b.nombre;
            const atenuada = resaltadaEfectiva != null && !hov;
            return (
              <path
                key={b.nombre}
                data-region={b.nombre}
                data-total={String(total)}
                data-protegida={protegida ? 'true' : undefined}
                data-selected={sel ? 'true' : undefined}
                data-hover={hov ? 'true' : undefined}
                d={geo.cellPath(b)}
                fill={relleno(total, protegida)}
                /*
                 * La celda protegida lleva borde DISCONTINUO de 1 unidad con
                 * `border-control`, el token que check:contrast garantiza a
                 * 3:1 sobre la superficie en los dos temas. Con `border-subtle`
                 * a 0.6 la raya no se veía en oscuro, y entonces sólo el tono
                 * decía que la cifra falta.
                 */
                stroke={
                  sel
                    ? 'var(--vt-sem-int-rest)'
                    : protegida
                      ? 'var(--vt-sem-border-control)'
                      : 'var(--vt-sem-border-subtle)'
                }
                strokeWidth={sel ? 1.8 : protegida ? 1 : 0.6}
                strokeDasharray={protegida ? '2.5 1.5' : undefined}
                className={atenuada ? `${styles.celda} ${styles.atenuada}` : styles.celda}
                onClick={() => elegir(b.nombre)}
                onMouseEnter={() => entra(b.nombre)}
                onMouseLeave={() => sale(b.nombre)}
              />
            );
          })}
          {/*
           * La sigla y los puntos van DESPUÉS de las celdas y ANTES del contorno:
           * encima del relleno, debajo del borde del país. `pointer-events:none`
           * en el CSS para que el clic siga siendo de la celda y no de su letra.
           */}
          {geo.bandas.map((b) => {
            const total = totales.get(b.nombre) ?? 0;
            const pts = geo.puntosDe(b, total);
            const atenuada = resaltadaEfectiva != null && resaltadaEfectiva !== b.nombre;
            return (
              <g
                key={`m${b.nombre}`}
                aria-hidden="true"
                data-dim={atenuada ? 'true' : undefined}
                className={styles.marcas}
              >
                <text
                  data-sigla={META[b.codigo]!.ab}
                  data-region={b.nombre}
                  x={geo.cxAt(b.ct)}
                  y={b.yMid + 2.2}
                  textAnchor="middle"
                  className={styles.sigla}
                >
                  {META[b.codigo]!.ab}
                </text>
                {pts.map((p: { x: number; y: number }, i: number) => (
                  <circle
                    key={`p${i}`}
                    data-punto=""
                    data-region={b.nombre}
                    cx={p.x}
                    cy={p.y}
                    r={R_PUNTO}
                    className={styles.punto}
                  />
                ))}
                {total > MAX_PUNTOS && (
                  <text
                    data-conteo=""
                    data-region={b.nombre}
                    x={geo.cxAt(b.ct)}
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
          <path d={geo.outline} className={styles.contorno} aria-hidden="true" />
        </svg>

        <ol className={styles.barras}>
          {geo.bandas.map((b) => {
            const total = totales.get(b.nombre) ?? 0;
            const protegida = protegidas.has(b.nombre);
            const sel = seleccion === b.nombre;
            const hov = resaltadaEfectiva === b.nombre;
            const pct = Math.round((total / max) * 100);
            const clase = [styles.fila, sel ? styles.filaSel : '', hov ? styles.filaHover : '']
              .filter(Boolean)
              .join(' ');
            return (
              <li key={b.nombre}>
                <button
                  type="button"
                  className={clase}
                  aria-pressed={sel}
                  data-hover={hov ? 'true' : undefined}
                  onClick={() => elegir(b.nombre)}
                  onMouseEnter={() => entra(b.nombre)}
                  onMouseLeave={() => sale(b.nombre)}
                  onFocus={() => entra(b.nombre)}
                  onBlur={() => sale(b.nombre)}
                >
                  <span className={styles.filaNombre}>{b.nombre}</span>
                  <span className={styles.track} aria-hidden="true">
                    <span
                      className={styles.barra}
                      style={{ width: `${pct}%`, background: relleno(total, protegida) }}
                    />
                  </span>
                  <span className={styles.filaTotal} data-protegida={protegida ? 'true' : undefined}>
                    {protegida ? (
                      <>
                        <span aria-hidden="true">{cifraCorta(total, protegida)}</span>
                        <span className={styles.oculto}>{cifra(total, protegida)}</span>
                      </>
                    ) : (
                      total
                    )}
                  </span>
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
            ? `Sin ubicar: ${cifra(sinUbicar, focoProtegida)} ${focoProtegida ? 'organizaciones' : plural(sinUbicar)}.`
            : `${foco}: ${cifra(focoTotal, focoProtegida)} ${focoProtegida ? 'organizaciones' : plural(focoTotal)}.`
          : 'Pasa el cursor o elige una región.'}
      </figcaption>

      {hayProtegidas && (
        /*
         * Por qué falta un número, dicho en la pantalla. Sin esto «menos de 5»
         * parece un dato impreciso en vez de una protección deliberada.
         */
        <p className={styles.aviso} data-small-n="">
          «{umbral != null ? `< ${umbral}` : '< k'}»: por privacidad, una región con {menosDe}{' '}
          organizaciones no muestra su número exacto.
        </p>
      )}

      {(sinUbicar > 0 || sinUbicarProtegida) && (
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
          {cifra(sinUbicar, sinUbicarProtegida)}{' '}
          {!sinUbicarProtegida && sinUbicar === 1 ? 'organización' : 'organizaciones'} sin ubicar: su
          región no coincide con ninguna de las dieciséis (o está sin declarar).
        </button>
      )}
    </figure>
  );
}
