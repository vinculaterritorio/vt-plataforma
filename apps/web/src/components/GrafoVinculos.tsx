/**
 * GrafoVínculos — la red de una organización como un grafo VIVO, en SVG.
 *
 * La organización que registra los vínculos es el ANCLA (fija en el centro) y sus
 * contrapartes flotan a su alrededor con una simulación de fuerzas escrita a mano
 * —repulsión entre nodos, resortes en las aristas, gravedad al centro—: se
 * asientan solas al entrar y se pueden ARRASTRAR. Sin librerías de simulación: es
 * un integrador de tres fuerzas sobre ~pocos nodos, self-contained.
 *
 * DETERMINISTA en el primer render: las posiciones iniciales salen de un PRNG
 * SEMBRADO (semilla fija) y el ancla va en (280,280), así la suite —que lee el DOM
 * antes de que corra ningún `requestAnimationFrame`— ve siempre lo mismo. El
 * movimiento vive sólo en el navegador (rAF), no en jsdom.
 *
 * Todo el color sale de tokens; `data-kind`, `data-tipo`, `data-arista`,
 * `data-id`, `data-focus`, `data-selected` y `data-dim` son lo que la prueba mira.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { NodoRed, AristaRed } from '@/services/network';
import { canonRegion, SIN_REGION } from '@/lib/regionesChile';
import styles from './GrafoVinculos.module.css';

const C = 280; // el ancla va SIEMPRE aquí (una prueba lo fija).
const MIN = 88;
const MAX = 472; // caja donde se mueven los nodos, con aire para las etiquetas.

const KIND_GRAD: Record<string, string> = {
  universidad: 'url(#esfera-info)',
  empresa: 'url(#esfera-success)',
  estado: 'url(#esfera-warning)',
  operador: 'url(#esfera-operador)',
};
/** El color sólido y saturado de cada kind: el cuerpo del disco. */
const KIND_BASE: Record<string, string> = {
  universidad: 'var(--vt-sem-fb-info-solid)',
  empresa: 'var(--vt-sem-fb-success-solid)',
  estado: 'var(--vt-sem-fb-warning-solid)',
  operador: 'var(--vt-sem-text-secondary)',
};
/** Iniciales sobre relleno sólido: el token que voltea con el tema (blanco en claro). */
const KIND_TEXT: Record<string, string> = {
  universidad: 'var(--vt-sem-text-on-fill)',
  empresa: 'var(--vt-sem-text-on-fill)',
  estado: 'var(--vt-sem-text-on-fill)',
  operador: 'var(--vt-sem-text-on-fill)',
};
const KIND_LABEL: Record<string, string> = {
  universidad: 'Universidad',
  empresa: 'Empresa',
  estado: 'Estado',
  operador: 'Operador',
};

/** PRNG sembrado: el mismo estado inicial en cada montaje (determinismo). */
function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

function iniciales(nombre: string): string {
  return nombre
    .replace(/^(U\.|Universidad)\s*/i, '')
    .split(/\s+/)
    .filter((p) => /[A-Za-zÁÉÍÓÚÑ]/.test(p))
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

interface Cuerpo {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fija: boolean;
}

/** Posiciones iniciales: ancla al centro, contrapartes en anillo sembrado. */
function sembrar(nodes: NodoRed[], centro: string): Map<string, Cuerpo> {
  const rnd = mulberry32(0x51ed270b);
  const sim = new Map<string, Cuerpo>();
  const anillo = nodes.filter((n) => n.id !== centro);
  sim.set(centro, { x: C, y: C, vx: 0, vy: 0, fija: true });
  anillo.forEach((n, i) => {
    const ang = (i / Math.max(1, anillo.length)) * 2 * Math.PI - Math.PI / 2 + (rnd() - 0.5) * 0.4;
    const rad = 150 + rnd() * 28;
    sim.set(n.id, {
      x: C + rad * Math.cos(ang),
      y: C + rad * Math.sin(ang),
      vx: 0,
      vy: 0,
      fija: false,
    });
  });
  return sim;
}

/** Un paso del integrador: repulsión + resortes + gravedad. Devuelve el nuevo alpha. */
function paso(
  sim: Map<string, Cuerpo>,
  ids: string[],
  edges: AristaRed[],
  alpha: number,
  arrastrando: string | null,
): number {
  // El ancla fija en el centro + los resortes ya sujetan a las contrapartes; la
  // gravedad es mínima (sólo evita la deriva). Repulsión fuerte + resortes largos
  // = la estrella se ABRE y llena el lienzo en vez de apelotonarse.
  const kRep = 9500;
  const kSpr = 0.055;
  const largo = 162;
  const grav = 0.003;
  const damp = 0.86;
  const cuerpos = ids.map((id) => sim.get(id)!).filter(Boolean);

  for (let i = 0; i < cuerpos.length; i++) {
    const a = cuerpos[i]!;
    for (let j = i + 1; j < cuerpos.length; j++) {
      const b = cuerpos[j]!;
      let dx = a.x - b.x;
      let dy = a.y - b.y;
      let d2 = dx * dx + dy * dy;
      if (d2 < 1) {
        dx = (i - j) * 0.5 + 0.1;
        dy = 0.7;
        d2 = dx * dx + dy * dy;
      }
      const f = (kRep * alpha) / d2;
      const d = Math.sqrt(d2);
      const fx = (dx / d) * f;
      const fy = (dy / d) * f;
      a.vx += fx;
      a.vy += fy;
      b.vx -= fx;
      b.vy -= fy;
    }
  }

  for (const e of edges) {
    const a = sim.get(e.desde);
    const b = sim.get(e.hasta);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    const f = kSpr * (d - largo) * alpha;
    const fx = (dx / d) * f;
    const fy = (dy / d) * f;
    a.vx += fx;
    a.vy += fy;
    b.vx -= fx;
    b.vy -= fy;
  }

  for (let k = 0; k < cuerpos.length; k++) {
    const n = cuerpos[k]!;
    if (n.fija || ids[k] === arrastrando) {
      n.vx = 0;
      n.vy = 0;
      continue;
    }
    // La gravedad TAMBIÉN se enfría con alpha: si no, al asentarse los resortes y
    // la repulsión se apagan pero la gravedad no, y colapsa todo al centro.
    n.vx += (C - n.x) * grav * alpha;
    n.vy += (C - n.y) * grav * alpha;
    n.vx *= damp;
    n.vy *= damp;
    n.x = clamp(n.x + n.vx, MIN, MAX);
    n.y = clamp(n.y + n.vy, MIN, MAX);
  }
  return alpha * 0.965;
}

/** Perla sólida y con brillo: reflejo claro arriba-izquierda que baja al color pleno. */
function EsferaGrad({ id, base }: { id: string; base: string }) {
  return (
    <radialGradient id={id} cx="50%" cy="50%" r="64%" fx="33%" fy="25%">
      <stop offset="0%" style={{ stopColor: `color-mix(in srgb, var(--vt-sem-bg-surface) 52%, ${base})` }} />
      <stop offset="46%" style={{ stopColor: `color-mix(in srgb, var(--vt-sem-bg-surface) 12%, ${base})` }} />
      <stop offset="100%" style={{ stopColor: base }} />
    </radialGradient>
  );
}

/** Aire entre el nodo más extremo y el borde del marco: cabe su etiqueta. */
const MARGEN_MARCO = 50;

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
  const [vista, setVista] = useState<'tipo' | 'fuerza'>('tipo');
  const [, setTick] = useState(0);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const simRef = useRef<Map<string, Cuerpo>>(new Map());
  const claveRef = useRef<string>('');
  const alphaRef = useRef(1);
  const rafRef = useRef(0);
  const arrastreRef = useRef<{ id: string; movido: boolean } | null>(null);
  const movidoRef = useRef(false);

  const { adj, incid, nombreDe, kindDe, regionCanonDe, radioDe, centro } = useMemo(() => {
    const adj = new Map<string, Set<string>>();
    const incid = new Map<string, number>(nodes.map((n) => [n.id, 0]));
    for (const n of nodes) adj.set(n.id, new Set());
    for (const e of edges) {
      adj.get(e.desde)?.add(e.hasta);
      adj.get(e.hasta)?.add(e.desde);
      incid.set(e.desde, (incid.get(e.desde) ?? 0) + 1);
      incid.set(e.hasta, (incid.get(e.hasta) ?? 0) + 1);
    }
    const centro = centroDe(nodes, edges);
    const radioDe = new Map<string, number>(
      nodes.map((n) => [
        n.id,
        n.id === centro ? 32 : 22 + Math.min((incid.get(n.id) ?? 1) - 1, 3) * 2,
      ]),
    );
    return {
      adj,
      incid,
      nombreDe: new Map(nodes.map((n) => [n.id, n.nombre])),
      kindDe: new Map(nodes.map((n) => [n.id, n.kind])),
      regionCanonDe: new Map(nodes.map((n) => [n.id, canonRegion(n.region)])),
      radioDe,
      centro,
    };
  }, [nodes, edges]);

  // Vista POR TIPO: la dueña al centro, sus convenios en la columna izquierda y sus
  // proyectos en la derecha. Determinista (sin física), útil para leer «con quién
  // tengo qué». Una contraparte con convenio Y proyecto va a la izquierda (convenio
  // manda) y conserva sus dos aristas.
  const tipo = useMemo(() => {
    const pos = new Map<string, { x: number; y: number }>();
    pos.set(centro, { x: C, y: C });
    const conConvenio = new Set<string>();
    for (const e of edges) {
      if (e.tipo === 'convenio') conConvenio.add(e.desde === centro ? e.hasta : e.desde);
    }
    const partes = nodes.filter((n) => n.id !== centro);
    const izq = partes.filter((n) => conConvenio.has(n.id));
    const der = partes.filter((n) => !conConvenio.has(n.id));
    const gap = 96;
    const columna = (lista: NodoRed[], x: number) => {
      const alto = (lista.length - 1) * gap;
      lista.forEach((n, i) => pos.set(n.id, { x, y: C - alto / 2 + i * gap }));
    };
    columna(izq, C - 172);
    columna(der, C + 172);
    const maxCol = Math.max(izq.length, der.length, 1);
    const headY = C - ((maxCol - 1) * gap) / 2 - 56;
    return { pos, nIzq: izq.length, nDer: der.length, headY };
  }, [nodes, edges, centro]);

  // (Re)sembrar durante el render cuando cambian los datos: así hay posiciones ya
  // en el PRIMER render (y en la suite, antes de cualquier rAF).
  const clave = `${nodes.map((n) => n.id).join(',')}|${edges.length}`;
  if (claveRef.current !== clave) {
    simRef.current = sembrar(nodes, centro);
    claveRef.current = clave;
    alphaRef.current = 1;
  }

  // Bucle de animación en el navegador (sólo en vista 'fuerza'; no en jsdom / sin datos).
  useEffect(() => {
    if (vista !== 'fuerza') return;
    if (nodes.length === 0) return;
    if (typeof requestAnimationFrame === 'undefined') return;
    const reduce =
      typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ids = nodes.map((n) => n.id);
    if (reduce) {
      for (let i = 0; i < 240; i++) {
        alphaRef.current = paso(simRef.current, ids, edges, alphaRef.current, null);
      }
      setTick((t) => t + 1);
      return;
    }
    const loop = () => {
      alphaRef.current = paso(
        simRef.current,
        ids,
        edges,
        alphaRef.current,
        arrastreRef.current?.id ?? null,
      );
      setTick((t) => t + 1);
      if (alphaRef.current > 0.01 || arrastreRef.current) {
        rafRef.current = requestAnimationFrame(loop);
      } else {
        rafRef.current = 0;
      }
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
    // Depende de `clave` (los datos) y de la vista: reinicia el bucle al cambiar.
  }, [clave, vista]);

  const recalienta = () => {
    alphaRef.current = Math.max(alphaRef.current, 0.5);
    if (!rafRef.current && typeof requestAnimationFrame !== 'undefined') {
      const ids = nodes.map((n) => n.id);
      const loop = () => {
        alphaRef.current = paso(simRef.current, ids, edges, alphaRef.current, arrastreRef.current?.id ?? null);
        setTick((t) => t + 1);
        if (alphaRef.current > 0.01 || arrastreRef.current) rafRef.current = requestAnimationFrame(loop);
        else rafRef.current = 0;
      };
      rafRef.current = requestAnimationFrame(loop);
    }
  };

  if (nodes.length === 0) {
    return (
      <p className={styles.vacio}>
        Todavía no hay vínculos que dibujar. Aparecerán aquí cuando esta
        organización comparta un convenio o un proyecto con otra.
      </p>
    );
  }

  const sim = simRef.current;
  const P = (id: string): { x: number; y: number } =>
    vista === 'tipo' ? (tipo.pos.get(id) ?? { x: C, y: C }) : (sim.get(id) ?? { x: C, y: C });
  /*
   * El marco de la vista «por tipo» SE CALCULA del contenido; la de fuerza deja
   * sitio fijo para que los nodos deambulen.
   *
   * Estaba escrito a mano (`8 132 544 316`) y con once nodos los de los extremos
   * quedaban cortados por el borde de la tarjeta: las columnas crecen con el
   * número de contrapartes y el marco no crecía con ellas. Se vio en el
   * NAVEGADOR, no en la suite —con tres o cuatro nodos el recorte no llega—, y
   * ahora hay una prueba que lo fija para 4, 11 y 20.
   *
   * El margen superior deja sitio al título de la columna (`headY`) y el
   * inferior a la etiqueta del último nodo.
   */
  const ys = [...tipo.pos.values()].map((p) => p.y);
  const yArriba = Math.min(...ys, tipo.headY) - MARGEN_MARCO;
  const yAbajo = Math.max(...ys) + MARGEN_MARCO;
  const viewBox =
    vista === 'tipo'
      ? `8 ${yArriba.toFixed(0)} 544 ${(yAbajo - yArriba).toFixed(0)}`
      : '0 0 560 560';

  const resumen = `Red de ${nodes.length} ${
    nodes.length === 1 ? 'organización' : 'organizaciones'
  } y ${edges.length} ${edges.length === 1 ? 'vínculo' : 'vínculos'}.`;

  const focoNodo = resaltado ?? seleccionado;
  // `SIN_REGION` cruza los nodos SIN región —los que la coropleta cuenta como
  // «sin ubicar»—; se compara ANTES de canonizar porque no casa ninguna región.
  const cruceSinUbicar = regionExterna === SIN_REGION;
  const regionCruce = cruceSinUbicar ? null : canonRegion(regionExterna ?? null);
  const hayCruce = cruceSinUbicar || regionCruce != null;

  const clienteASvg = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg || !svg.getScreenCTM) return null;
    const m = svg.getScreenCTM();
    if (!m) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const p = pt.matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };

  const onPointerDown = (id: string) => (e: React.PointerEvent) => {
    if (vista !== 'fuerza') return; // en 'tipo' no se arrastra; clic/hover bastan
    arrastreRef.current = { id, movido: false };
    setResaltado(id);
    onRegionHover?.(regionCanonDe.get(id) ?? SIN_REGION);
    svgRef.current?.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const arr = arrastreRef.current;
    if (!arr) return;
    const p = clienteASvg(e.clientX, e.clientY);
    if (!p) return;
    arr.movido = true;
    const cuerpo = sim.get(arr.id);
    if (cuerpo) {
      cuerpo.x = clamp(p.x, MIN, MAX);
      cuerpo.y = clamp(p.y, MIN, MAX);
      cuerpo.vx = 0;
      cuerpo.vy = 0;
    }
    recalienta();
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const arr = arrastreRef.current;
    movidoRef.current = arr?.movido ?? false;
    svgRef.current?.releasePointerCapture?.(e.pointerId);
    arrastreRef.current = null;
    recalienta();
  };
  const elegir = (id: string) => {
    setSeleccionado((s) => (s === id ? null : id));
    onSelectNode?.(id);
  };
  // El clic selecciona; si venía de un arrastre, se ignora (no se selecciona al
  // soltar). `fireEvent.click` de la suite entra por aquí.
  const alClic = (id: string) => () => {
    if (movidoRef.current) {
      movidoRef.current = false;
      return;
    }
    elegir(id);
  };

  const entra = (id: string) => {
    if (arrastreRef.current) return;
    setResaltado(id);
    onRegionHover?.(regionCanonDe.get(id) ?? SIN_REGION);
  };
  const sale = (id: string) => {
    if (arrastreRef.current) return;
    setResaltado((cur) => (cur === id ? null : cur));
    onRegionHover?.(null);
  };

  const gFoco = focoNodo ? (incid.get(focoNodo) ?? 0) : 0;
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
      : vista === 'fuerza'
        ? 'Pasa el cursor, arrastra o elige una organización.'
        : 'Pasa el cursor o elige una organización.';

  const nConv = edges.filter((e) => e.tipo === 'convenio').length;
  const nProy = edges.length - nConv;

  return (
    <figure className={styles.figura}>
      <div className={styles.vistas} role="group" aria-label="Vista del grafo">
        <button
          type="button"
          className={vista === 'tipo' ? `${styles.vistaBtn} ${styles.vistaOn}` : styles.vistaBtn}
          aria-pressed={vista === 'tipo'}
          onClick={() => setVista('tipo')}
        >
          Por tipo
        </button>
        <button
          type="button"
          className={vista === 'fuerza' ? `${styles.vistaBtn} ${styles.vistaOn}` : styles.vistaBtn}
          aria-pressed={vista === 'fuerza'}
          onClick={() => setVista('fuerza')}
        >
          Fuerza
        </button>
      </div>
      <svg
        ref={svgRef}
        role="img"
        aria-label={resumen}
        viewBox={viewBox}
        className={styles.lienzo}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
      >
        <title>{resumen}</title>
        <defs>
          <EsferaGrad id="esfera-info" base="var(--vt-sem-fb-info-solid)" />
          <EsferaGrad id="esfera-success" base="var(--vt-sem-fb-success-solid)" />
          <EsferaGrad id="esfera-warning" base="var(--vt-sem-fb-warning-solid)" />
          <EsferaGrad id="esfera-operador" base="var(--vt-sem-text-secondary)" />
        </defs>

        {vista === 'tipo' && (
          <g aria-hidden="true">
            {tipo.nIzq > 0 && (
              <text
                x={C - 172}
                y={tipo.headY}
                textAnchor="middle"
                className={styles.columnaTitulo}
              >
                CONVENIOS
              </text>
            )}
            {tipo.nDer > 0 && (
              <text
                x={C + 172}
                y={tipo.headY}
                textAnchor="middle"
                className={styles.columnaTitulo}
              >
                PROYECTOS
              </text>
            )}
          </g>
        )}

        {edges.map((e, i) => {
          const a = P(e.desde);
          const b = P(e.hasta);
          const tocaFoco = focoNodo != null && (e.desde === focoNodo || e.hasta === focoNodo);
          let incidente: boolean;
          if (focoNodo != null) incidente = tocaFoco;
          else if (cruceSinUbicar)
            incidente =
              regionCanonDe.get(e.desde) == null || regionCanonDe.get(e.hasta) == null;
          else if (regionCruce != null)
            incidente =
              regionCanonDe.get(e.desde) === regionCruce ||
              regionCanonDe.get(e.hasta) === regionCruce;
          else incidente = true;
          const atenuada = (focoNodo != null || hayCruce) && !incidente;
          return (
            <g key={`e${i}`}>
              <path
                data-arista
                data-tipo={e.tipo}
                data-dim={atenuada ? 'true' : undefined}
                data-focus={tocaFoco ? 'true' : undefined}
                d={`M ${a.x} ${a.y} L ${b.x} ${b.y}`}
                fill="none"
                className={`${styles.arista} ${
                  e.tipo === 'convenio' ? styles.aristaConvenio : styles.aristaProyecto
                }`}
              />
              <text
                x={(a.x + b.x) / 2}
                y={(a.y + b.y) / 2 + 3}
                textAnchor="middle"
                data-focus={tocaFoco ? 'true' : undefined}
                className={styles.etqTipo}
                aria-hidden="true"
              >
                {e.tipo === 'convenio' ? 'Convenio' : 'Proyecto'}
              </text>
            </g>
          );
        })}

        {nodes.map((nodo) => {
          const p = P(nodo.id);
          const esCentro = nodo.id === centro;
          const r = radioDe.get(nodo.id) ?? 20;
          const esFoco = focoNodo === nodo.id;
          const esSel = seleccionado === nodo.id;
          const enRegion = cruceSinUbicar
            ? regionCanonDe.get(nodo.id) == null
            : regionCruce != null && regionCanonDe.get(nodo.id) === regionCruce;
          let activo: boolean;
          if (focoNodo != null) activo = esFoco || (adj.get(focoNodo)?.has(nodo.id) ?? false);
          else if (hayCruce) activo = enRegion;
          else activo = true;
          const atenuado = (focoNodo != null || hayCruce) && !activo;
          const v = incid.get(nodo.id) ?? 0;
          const reg = regionCanonDe.get(nodo.id);
          const bx = p.x + r * 0.72;
          const by = p.y - r * 0.72;
          return (
            <g
              key={nodo.id}
              data-id={nodo.id}
              data-focus={esFoco ? 'true' : undefined}
              data-selected={esSel ? 'true' : undefined}
              data-dim={atenuado ? 'true' : undefined}
              className={styles.nodo}
              onPointerDown={onPointerDown(nodo.id)}
              onClick={alClic(nodo.id)}
              onMouseEnter={() => entra(nodo.id)}
              onMouseLeave={() => sale(nodo.id)}
            >
              {esCentro && (
                <circle cx={p.x} cy={p.y} r={r + 6} className={styles.anilloHub} aria-hidden="true" />
              )}
              {(esFoco || esSel || enRegion) && (
                <circle cx={p.x} cy={p.y} r={r + 7} className={styles.anillo} aria-hidden="true" />
              )}
              <circle cx={p.x} cy={p.y} r={r + 3} className={styles.discoFondo} aria-hidden="true" />
              <circle
                data-kind={nodo.kind}
                cx={p.x}
                cy={p.y}
                r={r}
                fill={KIND_GRAD[nodo.kind] ?? 'var(--vt-sem-bg-sunken)'}
                stroke="none"
                className={styles.cuerpo}
              >
                <title>{`${nodo.nombre} · ${KIND_LABEL[nodo.kind] ?? nodo.kind}`}</title>
              </circle>
              <text
                x={p.x}
                y={p.y + (esCentro ? 6 : 5)}
                textAnchor="middle"
                className={esCentro ? `${styles.inicial} ${styles.inicialCentro}` : styles.inicial}
                style={{ fill: KIND_TEXT[nodo.kind] ?? 'var(--vt-sem-text-primary)' }}
              >
                {iniciales(nodo.nombre)}
              </text>
              {v >= 2 && (
                <g className={styles.badge} aria-hidden="true">
                  <circle cx={bx} cy={by} r={9} className={styles.badgeFondo} />
                  <text x={bx} y={by + 3.5} textAnchor="middle" className={styles.badgeTexto}>
                    {v}
                  </text>
                </g>
              )}
              <text
                x={p.x}
                y={p.y - r - (reg ? 25 : 12)}
                textAnchor="middle"
                className={esCentro ? styles.etiquetaCentro : styles.etiqueta}
              >
                {nodo.nombre}
              </text>
              {reg && (
                <text x={p.x} y={p.y - r - 12} textAnchor="middle" className={styles.subregion}>
                  {reg}
                </text>
              )}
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
              style={{ background: KIND_BASE[kind], borderColor: KIND_BASE[kind] }}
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
        <span className={styles.resumen}>
          {nConv} {nConv === 1 ? 'convenio' : 'convenios'} · {nProy}{' '}
          {nProy === 1 ? 'proyecto' : 'proyectos'}
        </span>
      </figcaption>
    </figure>
  );
}
