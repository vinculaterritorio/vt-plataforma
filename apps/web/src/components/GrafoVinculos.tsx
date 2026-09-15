/**
 * GrafoVínculos — la red de organizaciones como grafo, en SVG inline.
 *
 * Layout CIRCULAR y determinista: los nodos se reparten en un círculo por su
 * orden de llegada, y las aristas son líneas entre ellos. No es fuerza-dirigida
 * —eso necesitaría una librería de simulación y daría una imagen distinta cada
 * vez—; un círculo es estable, se prueba, y para una red del tamaño del
 * ecosistema de una organización (decenas de nodos, no miles) se lee bien.
 *
 * Sin dependencias: el proyecto es self-contained y el candado va con
 * `--frozen-lockfile`. Un `<svg>` a mano hace el trabajo.
 *
 * El color es por `kind` y viene de los tokens del sistema, no de literales.
 * `data-kind` y `data-tipo`/`data-arista` no son decoración: son lo que la
 * prueba mira, y de paso lo que un lector de la red puede inspeccionar.
 */
import type { NodoRed, AristaRed } from '@/services/network';
import styles from './GrafoVinculos.module.css';

const TAM = 520; // lado del lienzo
const C = TAM / 2; // centro
const RADIO = TAM * 0.36; // radio del anillo de nodos
const R_NODO = 9;

/** El color de relleno de cada tipo de organización, por token semántico. */
const KIND_FILL: Record<string, string> = {
  universidad: 'var(--vt-sem-fb-info-surface)',
  empresa: 'var(--vt-sem-fb-success-surface)',
  estado: 'var(--vt-sem-fb-warning-surface)',
  operador: 'var(--vt-sem-bg-sunken)',
};

const KIND_LABEL: Record<string, string> = {
  universidad: 'Universidad',
  empresa: 'Empresa',
  estado: 'Estado',
  operador: 'Operador',
};

function posiciones(nodes: NodoRed[]): Map<string, { x: number; y: number }> {
  const pos = new Map<string, { x: number; y: number }>();
  const n = nodes.length;
  nodes.forEach((nodo, i) => {
    // Empieza arriba (-90°) y gira. Con un solo nodo, va al centro.
    const ang = n === 1 ? 0 : (i / n) * 2 * Math.PI - Math.PI / 2;
    const r = n === 1 ? 0 : RADIO;
    pos.set(nodo.id, { x: C + r * Math.cos(ang), y: C + r * Math.sin(ang) });
  });
  return pos;
}

export function GrafoVinculos({ nodes, edges }: { nodes: NodoRed[]; edges: AristaRed[] }) {
  if (nodes.length === 0) {
    return (
      <p className={styles.vacio}>
        Todavía no hay vínculos que dibujar. Aparecerán aquí cuando esta
        organización comparta un convenio o un proyecto con otra.
      </p>
    );
  }

  const pos = posiciones(nodes);
  const resumen = `Red de ${nodes.length} ${
    nodes.length === 1 ? 'organización' : 'organizaciones'
  } y ${edges.length} ${edges.length === 1 ? 'vínculo' : 'vínculos'}.`;

  return (
    <figure className={styles.figura}>
      <svg
        role="img"
        aria-label={resumen}
        viewBox={`0 0 ${TAM} ${TAM}`}
        className={styles.lienzo}
      >
        <title>{resumen}</title>
        {/* Las aristas primero, para que los nodos queden encima. */}
        {edges.map((e, i) => {
          const a = pos.get(e.desde);
          const b = pos.get(e.hasta);
          if (!a || !b) return null;
          return (
            <line
              key={`e${i}`}
              data-arista
              data-tipo={e.tipo}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              className={e.tipo === 'convenio' ? styles.aristaConvenio : styles.aristaProyecto}
            />
          );
        })}
        {nodes.map((nodo) => {
          const p = pos.get(nodo.id)!;
          return (
            <g key={nodo.id}>
              <circle
                data-kind={nodo.kind}
                cx={p.x}
                cy={p.y}
                r={R_NODO}
                fill={KIND_FILL[nodo.kind] ?? 'var(--vt-sem-bg-sunken)'}
                stroke="var(--vt-sem-border-strong)"
                strokeWidth={1}
              >
                <title>{`${nodo.nombre} · ${KIND_LABEL[nodo.kind] ?? nodo.kind}`}</title>
              </circle>
              <text
                x={p.x}
                y={p.y - R_NODO - 4}
                textAnchor="middle"
                className={styles.etiqueta}
              >
                {nodo.nombre}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className={styles.leyenda}>
        {Object.entries(KIND_LABEL).map(([kind, label]) => (
          <span key={kind} className={styles.leyendaItem}>
            <span
              className={styles.leyendaColor}
              style={{ background: KIND_FILL[kind] }}
              aria-hidden="true"
            />
            {label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
