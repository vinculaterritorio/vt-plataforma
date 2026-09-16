/**
 * GrafoVínculos — la red de organizaciones como grafo radial, en SVG inline.
 *
 * La organización que registra los vínculos va al CENTRO y las demás en un
 * anillo alrededor: es la forma honesta de un dato que es una estrella —«esta
 * organización comparte tal convenio con tal otra»— y de un vistazo se lee de
 * quién es la red. El centro se deriva, no se pide: es el nodo del que sale
 * cada arista.
 *
 * Determinista y sin dependencias —el proyecto es self-contained y el candado
 * va con `--frozen-lockfile`—: nada de fuerza-dirigida, que necesitaría una
 * librería de simulación y daría una imagen distinta cada vez. Un anillo se
 * prueba y se lee.
 *
 * Todo el color sale de los tokens; `data-kind`, `data-tipo` y `data-arista`
 * son lo que la prueba mira y lo que un lector puede inspeccionar.
 */
import { useMemo, useState } from 'react';
import type { NodoRed, AristaRed } from '@/services/network';
import { canonRegion } from '@/lib/regionesChile';
import styles from './GrafoVinculos.module.css';

const TAM = 560;
const C = TAM / 2;
const RADIO = TAM * 0.34;
const R_CENTRO = 15;
const R_ANILLO = 11;

const KIND_FILL: Record<string, string> = {
  universidad: 'var(--vt-sem-fb-info-surface)',
  empresa: 'var(--vt-sem-fb-success-surface)',
  estado: 'var(--vt-sem-fb-warning-surface)',
  operador: 'var(--vt-sem-bg-sunken)',
};
const KIND_STROKE: Record<string, string> = {
  universidad: 'var(--vt-sem-fb-info-solid)',
  empresa: 'var(--vt-sem-fb-success-solid)',
  estado: 'var(--vt-sem-fb-warning-solid)',
  operador: 'var(--vt-sem-border-strong)',
};
const KIND_LABEL: Record<string, string> = {
  universidad: 'Universidad',
  empresa: 'Empresa',
  estado: 'Estado',
  operador: 'Operador',
};

/** La organización propia: la que es origen de más vínculos (la que registra). */
function centroDe(nodes: NodoRed[], edges: AristaRed[]): string {
  const grado = new Map<string, number>();
  for (const e of edges) grado.set(e.desde, (grado.get(e.desde) ?? 0) + 1);
  let mejor = nodes[0]?.id ?? '';
  let max = -1;
  for (const n of nodes) {
    const g = grado.get(n.id) ?? 0;
    if (g > max) {
      max = g;
      mejor = n.id;
    }
  }
  return mejor;
}

function posiciones(nodes: NodoRed[], centro: string): Map<string, { x: number; y: number }> {
  const pos = new Map<string, { x: number; y: number }>();
  const anillo = nodes.filter((n) => n.id !== centro);
  pos.set(centro, { x: C, y: C });
  anillo.forEach((n, i) => {
    const ang = (i / anillo.length) * 2 * Math.PI - Math.PI / 2;
    pos.set(n.id, { x: C + RADIO * Math.cos(ang), y: C + RADIO * Math.sin(ang) });
  });
  return pos;
}

/** Curva suave del centro a la periferia: se comba hacia el centro del lienzo. */
function curva(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const cx = mx + (C - mx) * 0.28;
  const cy = my + (C - my) * 0.28;
  return `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`;
}

function iniciales(nombre: string): string {
  return nombre
    .replace(/^(U\.|Universidad)\s*/i, '')
    .split(/\s+/)
    .filter((p) => /[A-Za-zÁÉÍÓÚÑ]/.test(p))
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

export function GrafoVinculos({
  nodes,
  edges,
  onSelectNode,
  regionExterna,
  onRegionHover,
}: {
  nodes: NodoRed[];
  edges: AristaRed[];
  onSelectNode?: (id: string) => void;
  /** Región resaltada desde fuera (la coropleta): ilumina los nodos de esa región. */
  regionExterna?: string | null;
  /** Avisa hacia fuera la región del nodo señalado (o null al salir). */
  onRegionHover?: (region: string | null) => void;
}) {
  const [resaltado, setResaltado] = useState<string | null>(null);
  const [seleccionado, setSeleccionado] = useState<string | null>(null);

  // Vecindad y grado, para el mismo gesto que la coropleta: enfocar y atenuar.
  // `regionCanonDe` mapea cada nodo a su región canónica: el puente con el mapa.
  const { adj, grado, nombreDe, kindDe, regionCanonDe } = useMemo(() => {
    const adj = new Map<string, Set<string>>();
    for (const n of nodes) adj.set(n.id, new Set());
    for (const e of edges) {
      adj.get(e.desde)?.add(e.hasta);
      adj.get(e.hasta)?.add(e.desde);
    }
    return {
      adj,
      grado: new Map([...adj].map(([id, s]) => [id, s.size])),
      nombreDe: new Map(nodes.map((n) => [n.id, n.nombre])),
      kindDe: new Map(nodes.map((n) => [n.id, n.kind])),
      regionCanonDe: new Map(nodes.map((n) => [n.id, canonRegion(n.region)])),
    };
  }, [nodes, edges]);

  if (nodes.length === 0) {
    return (
      <p className={styles.vacio}>
        Todavía no hay vínculos que dibujar. Aparecerán aquí cuando esta
        organización comparta un convenio o un proyecto con otra.
      </p>
    );
  }

  const centro = centroDe(nodes, edges);
  const pos = posiciones(nodes, centro);
  const resumen = `Red de ${nodes.length} ${
    nodes.length === 1 ? 'organización' : 'organizaciones'
  } y ${edges.length} ${edges.length === 1 ? 'vínculo' : 'vínculos'}.`;

  // Dos fuentes de foco: un NODO (hover/clic propio) o una REGIÓN (la que llega
  // del mapa). El nodo manda; si no hay nodo, se ilumina la región cruzada.
  const focoNodo = resaltado ?? seleccionado;
  const regionCruce = canonRegion(regionExterna ?? null);
  const elegir = (id: string) => {
    setSeleccionado((s) => (s === id ? null : id));
    onSelectNode?.(id);
  };
  const entra = (id: string) => {
    setResaltado(id);
    onRegionHover?.(regionCanonDe.get(id) ?? null);
  };
  // onRegionHover va FUERA del updater: un setState de otro componente dentro de
  // un updater corre en fase de render y React lo prohíbe («setState in render»).
  const sale = (id: string) => {
    setResaltado((cur) => (cur === id ? null : cur));
    onRegionHover?.(null);
  };

  const gFoco = focoNodo ? (grado.get(focoNodo) ?? 0) : 0;
  const nEnRegion = regionCruce
    ? nodes.filter((n) => regionCanonDe.get(n.id) === regionCruce).length
    : 0;
  const aviso = focoNodo
    ? `${nombreDe.get(focoNodo) ?? focoNodo} · ${
        KIND_LABEL[kindDe.get(focoNodo) ?? ''] ?? kindDe.get(focoNodo) ?? ''
      } · ${gFoco} ${gFoco === 1 ? 'vínculo' : 'vínculos'}.`
    : regionCruce
      ? `${regionCruce}: ${nEnRegion} ${
          nEnRegion === 1 ? 'organización' : 'organizaciones'
        } en la red.`
      : 'Pasa el cursor o elige una organización.';

  return (
    <figure className={styles.figura}>
      <svg
        role="img"
        aria-label={resumen}
        viewBox={`0 0 ${TAM} ${TAM}`}
        className={styles.lienzo}
      >
        <title>{resumen}</title>
        {edges.map((e, i) => {
          const a = pos.get(e.desde);
          const b = pos.get(e.hasta);
          if (!a || !b) return null;
          let incidente: boolean;
          if (focoNodo != null) incidente = e.desde === focoNodo || e.hasta === focoNodo;
          else if (regionCruce != null)
            incidente =
              regionCanonDe.get(e.desde) === regionCruce ||
              regionCanonDe.get(e.hasta) === regionCruce;
          else incidente = true;
          const atenuada = (focoNodo != null || regionCruce != null) && !incidente;
          return (
            <path
              key={`e${i}`}
              data-arista
              data-tipo={e.tipo}
              data-dim={atenuada ? 'true' : undefined}
              d={curva(a, b)}
              fill="none"
              className={`${styles.arista} ${
                e.tipo === 'convenio' ? styles.aristaConvenio : styles.aristaProyecto
              }`}
              style={{ animationDelay: `${i * 60}ms` }}
            />
          );
        })}
        {nodes.map((nodo, i) => {
          const p = pos.get(nodo.id)!;
          const esCentro = nodo.id === centro;
          const r = esCentro ? R_CENTRO : R_ANILLO;
          const esFoco = focoNodo === nodo.id;
          const esSel = seleccionado === nodo.id;
          const enRegion = regionCruce != null && regionCanonDe.get(nodo.id) === regionCruce;
          let activo: boolean;
          if (focoNodo != null) activo = esFoco || (adj.get(focoNodo)?.has(nodo.id) ?? false);
          else if (regionCruce != null) activo = enRegion;
          else activo = true;
          const atenuado = (focoNodo != null || regionCruce != null) && !activo;
          return (
            <g
              key={nodo.id}
              data-id={nodo.id}
              data-focus={esFoco ? 'true' : undefined}
              data-selected={esSel ? 'true' : undefined}
              data-dim={atenuado ? 'true' : undefined}
              className={styles.nodo}
              style={{ animationDelay: `${100 + i * 70}ms` }}
              onClick={() => elegir(nodo.id)}
              onMouseEnter={() => entra(nodo.id)}
              onMouseLeave={() => sale(nodo.id)}
            >
              {(esFoco || esSel || enRegion) && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={r + 5}
                  className={styles.anillo}
                  aria-hidden="true"
                />
              )}
              <circle
                data-kind={nodo.kind}
                cx={p.x}
                cy={p.y}
                r={r}
                fill={KIND_FILL[nodo.kind] ?? 'var(--vt-sem-bg-sunken)'}
                stroke={KIND_STROKE[nodo.kind] ?? 'var(--vt-sem-border-strong)'}
                strokeWidth={esCentro ? 2.5 : 1.5}
              >
                <title>{`${nodo.nombre} · ${KIND_LABEL[nodo.kind] ?? nodo.kind}`}</title>
              </circle>
              <text x={p.x} y={p.y + 4} textAnchor="middle" className={styles.inicial}>
                {iniciales(nodo.nombre)}
              </text>
              <text
                x={p.x}
                y={p.y - r - 7}
                textAnchor="middle"
                className={esCentro ? styles.etiquetaCentro : styles.etiqueta}
              >
                {nodo.nombre}
              </text>
            </g>
          );
        })}
      </svg>
      <p role="status" aria-live="polite" className={styles.aviso}>
        {aviso}
      </p>
      <figcaption className={styles.leyenda}>
        {Object.entries(KIND_LABEL).map(([kind, label]) => (
          <span key={kind} className={styles.leyendaItem}>
            <span
              className={styles.leyendaColor}
              style={{ background: KIND_FILL[kind], borderColor: KIND_STROKE[kind] }}
              aria-hidden="true"
            />
            {label}
          </span>
        ))}
        <span className={styles.leyendaItem}>
          <span className={styles.trazoConvenio} aria-hidden="true" /> Convenio
        </span>
        <span className={styles.leyendaItem}>
          <span className={styles.trazoProyecto} aria-hidden="true" /> Proyecto
        </span>
      </figcaption>
    </figure>
  );
}
