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
import { SIN_REGION } from '@/lib/regionesChile';
import styles from './GrafoVinculos.module.css';

/*
 * A partir de aquí la red NO se anima: se asienta de una y se pinta una sola vez.
 *
 * Medido el 18-09-2026 con 131 organizaciones y 500 vínculos: el bucle de
 * animación repintaba 631 elementos SVG en cada cuadro y la pantalla daba
 * CUATRO cuadros por segundo; pasar el cursor por una región tardaba 4,5
 * SEGUNDOS en responder. La animación de entrada es un lujo que sólo se paga
 * cuando la red es pequeña; con la malla llena, lo que hace es impedir usarla.
 *
 * Es el mismo camino que ya existía para `prefers-reduced-motion`: asentar en
 * 240 pasos síncronos y pintar el resultado. Reusarlo en vez de escribir otro
 * evita que haya dos definiciones de «dónde acaba cada nodo».
 */
const RED_DENSA = 40;

/** Cuántos nombres se escriben como mucho, además del ancla. */
const TOPE_DE_NOMBRES = 5;

const C = 280; // el ancla va SIEMPRE aquí (una prueba lo fija).
const MIN = 88;
const MAX = 472; // caja donde se mueven los nodos, con aire para las etiquetas.

/** El color sólido y saturado de cada kind: el cuerpo del disco. */
const KIND_BASE: Record<string, string> = {
  universidad: 'var(--vt-sem-fb-info-solid)',
  empresa: 'var(--vt-sem-fb-success-solid)',
  estado: 'var(--vt-sem-fb-warning-solid)',
  operador: 'var(--vt-sem-text-secondary)',
};
/** Iniciales sobre relleno sólido: el token que voltea con el tema (blanco en claro). */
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

/*
 * Una arista es una curva suave, no un segmento: es lo que hace legible una malla
 * donde dos nodos pueden estar unidos por un convenio Y un proyecto —dos rectas
 * se superpondrían y parecerían una—. La curvatura es perpendicular al segmento y
 * proporcional a su largo, así que las cortas casi no se curvan.
 */
const curva = (a: { x: number; y: number }, b: { x: number; y: number }): string => {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const cx = mx - (b.y - a.y) * 0.11;
  const cy = my + (b.x - a.x) * 0.11;
  return `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`;
};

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

export function GrafoVinculos({
  nodes,
  edges,
  canonRegion,
  onSelectNode,
  regionExterna,
  onRegionHover,
  realzaCobertura = false,
}: {
  nodes: NodoRed[];
  edges: AristaRed[];
  /**
   * Canoniza el texto libre de región contra el catálogo del Estado. Llega por
   * props y no se construye aquí: el grafo y la coropleta tienen que canonizar
   * contra EL MISMO catálogo o el cruce entre los dos dejaría de casar.
   */
  canonRegion: (texto: string | null | undefined) => string | null;
  onSelectNode?: (id: string) => void;
  /** Región resaltada desde fuera (la coropleta): ilumina los nodos de esa región. */
  regionExterna?: string | null;
  /** Avisa hacia fuera la región del nodo señalado (o null al salir). */
  onRegionHover?: (region: string | null) => void;
  /**
   * Decisión 3 de ADR-075. Con `false` —el default— señalar una región ilumina
   * sólo a quien ESTÁ allí. Con `true` ilumina además a quien declara OPERAR
   * allí, **sin mover su punto**: el mapa sigue diciendo dónde está cada una.
   *
   * La decide el servidor y llega en la carga útil; aquí no se lee ninguna
   * variable de entorno, que sería una segunda copia de la política.
   */
  realzaCobertura?: boolean;
}) {
  const [resaltado, setResaltado] = useState<string | null>(null);
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [, setTick] = useState(0);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const simRef = useRef<Map<string, Cuerpo>>(new Map());
  const claveRef = useRef<string>('');
  const alphaRef = useRef(1);
  const rafRef = useRef(0);
  const arrastreRef = useRef<{ id: string; movido: boolean } | null>(null);
  const movidoRef = useRef(false);

  const { adj, incid, nombreDe, kindDe, regionCanonDe, cubreCanonDe, radioDe, centro } = useMemo(() => {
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
    /*
     * El radio CUENTA los vínculos: un punto pequeño para quien tiene uno, un
     * disco grande para el concentrador. Son las proporciones de la referencia
     * —dieciséis veces más área entre la hoja y el hub—, y es lo que hace que la
     * red se lea sin una sola etiqueta.
     */
    const radioDe = new Map<string, number>(
      nodes.map((n) => [n.id, 4.5 + Math.min(incid.get(n.id) ?? 0, 10) * 1.15]),
    );
    return {
      adj,
      incid,
      nombreDe: new Map(nodes.map((n) => [n.id, n.nombre])),
      kindDe: new Map(nodes.map((n) => [n.id, n.kind])),
      regionCanonDe: new Map(nodes.map((n) => [n.id, canonRegion(n.region)])),
      /*
       * Las regiones que cada nodo CUBRE, canonizadas con el mismo catálogo que
       * el domicilio. Si se canonizaran con otro —o no se canonizaran— el cruce
       * con la coropleta dejaría de casar justo en las regiones cuyo nombre
       * corto difiere del oficial, que son las que más se usan.
       *
       * `cubre` ausente es lista vacía: «no declara cobertura», nunca «cubre
       * todo». Un API sin desplegar no puede ensanchar el mapa por omisión.
       */
      cubreCanonDe: new Map(
        nodes.map((n) => [
          n.id,
          new Set((n.cubre ?? []).map((r) => canonRegion(r)).filter((r): r is string => r != null)),
        ]),
      ),
      radioDe,
      centro,
    };
  }, [nodes, edges]);

  // (Re)sembrar durante el render cuando cambian los datos: así hay posiciones ya
  // en el PRIMER render (y en la suite, antes de cualquier rAF).
  const clave = `${nodes.map((n) => n.id).join(',')}|${edges.length}`;
  if (claveRef.current !== clave) {
    simRef.current = sembrar(nodes, centro);
    claveRef.current = clave;
    alphaRef.current = 1;
  }

  // Bucle de animación en el navegador (no corre en jsdom ni sin datos).
  useEffect(() => {
    if (nodes.length === 0) return;
    if (typeof requestAnimationFrame === 'undefined') return;
    const reduce =
      typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ids = nodes.map((n) => n.id);
    // Sin animación: por preferencia de la persona, o porque la red es densa y
    // animarla la vuelve inusable (ver `RED_DENSA`).
    if (reduce || nodes.length > RED_DENSA) {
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
    // Depende de `clave` (los datos): reinicia el bucle cuando cambian.
  }, [clave]);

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
  const P = (id: string): { x: number; y: number } => sim.get(id) ?? { x: C, y: C };
  /*
   * El marco es fijo y la simulación siembra DENTRO de él: el anillo inicial cae
   * a 150-178 del centro (280,280), así que con cualquier número de nodos todos
   * entran. Hay prueba que lo fija para 4, 11 y 20 —antes el marco se escribía a
   * mano y con once nodos cortaba los de los extremos—.
   */
  const viewBox = '0 0 560 560';

  const resumen = `Red de ${nodes.length} ${
    nodes.length === 1 ? 'organización' : 'organizaciones'
  } y ${edges.length} ${edges.length === 1 ? 'vínculo' : 'vínculos'}.`;

  /*
   * Quién lleva NOMBRE escrito. En la referencia se nombra a un puñado de
   * concentradores y el resto son puntos: con cuarenta nombres el dibujo es una
   * mancha. Aquí: el ancla, y los de MAYOR grado hasta un tope —más lo que se
   * esté señalando, que se añade abajo—. El tope es lo que impide que en una red
   * densa, donde casi todos pasan de dos vínculos, vuelvan a salir todos.
   */
  const conNombre = useMemo(() => {
    const orden = [...nodes]
      .map((n) => ({ id: n.id, g: incid.get(n.id) ?? 0 }))
      .filter((x) => x.g >= 2)
      .sort((a, b) => b.g - a.g || (a.id < b.id ? -1 : 1))
      .slice(0, TOPE_DE_NOMBRES)
      .map((x) => x.id);
    return new Set([centro, ...orden]);
  }, [nodes, incid, centro]);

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
    /*
     * Al soltar, el nodo SE QUEDA DONDE LO DEJARON.
     *
     * Medido en el navegador el 18-09-2026: se arrastraba 120 px, el nodo seguía
     * al cursor mientras se arrastraba (95 px) y a los 1,2 s los resortes lo
     * devolvían a 53. O sea, la pista que dice «arrastra los nodos» prometía algo
     * que no pasaba: al soltar, el dibujo se deshacía solo. jsdom no puede verlo
     * —no hay `getScreenCTM` ni puntero—, así que esto se comprueba en el guion
     * de navegador, no en la suite.
     *
     * Fijarlo es también lo que hace útil el arrastre: sirve para ORDENAR la red a
     * mano. El botón «Reordenar» suelta todos y vuelve a repartir.
     */
    if (arr?.movido) {
      const cuerpo = sim.get(arr.id);
      if (cuerpo) cuerpo.fija = true;
    }
    svgRef.current?.releasePointerCapture?.(e.pointerId);
    arrastreRef.current = null;
    recalienta();
  };

  /** Suelta los nodos fijados a mano y vuelve a repartir desde la semilla. */
  const reordenar = () => {
    simRef.current = sembrar(nodes, centro);
    alphaRef.current = 1;
    setTick((t) => t + 1);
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
      : 'Pasa el cursor, arrastra o elige una organización.';

  const nConv = edges.filter((e) => e.tipo === 'convenio').length;
  const nProy = edges.length - nConv;

  return (
    <figure className={styles.figura}>
      <div className={styles.acciones}>
        <button type="button" className={styles.reordenar} onClick={reordenar}>
          ↻ Reordenar
        </button>
      </div>
      <svg
        ref={svgRef}
        role="img"
        aria-label={resumen}
        viewBox={viewBox}
        data-denso={nodes.length > RED_DENSA ? 'true' : undefined}
        className={styles.lienzo}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
      >
        <title>{resumen}</title>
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
                d={curva(a, b)}
                fill="none"
                className={`${styles.arista} ${
                  e.tipo === 'convenio' ? styles.aristaConvenio : styles.aristaProyecto
                }`}
              />
            </g>
          );
        })}

        {nodes.map((nodo) => {
          const p = P(nodo.id);
          const esCentro = nodo.id === centro;
          const r = radioDe.get(nodo.id) ?? 20;
          const esFoco = focoNodo === nodo.id;
          const esSel = seleccionado === nodo.id;
          /*
           * DOMICILIO Y COBERTURA — decisión 3 de ADR-075.
           *
           * `enDomicilio` es lo de siempre: el punto está en esa región.
           * `porCobertura` sólo cuenta con la política encendida, y NO mueve el
           * punto: una organización de Santiago que opera en Ñuble se ilumina al
           * señalar Ñuble, pero sigue dibujada en Santiago. Pintarla allí
           * convertiría el mapa de «quién hay aquí» en «quién dice llegar aquí»,
           * que es otra pregunta.
           *
           * «Sin ubicar» se queda fuera a propósito: cubrir una región no ubica
           * a nadie, y contarla ahí haría que la cifra de sin ubicar bajara sin
           * que nadie hubiera declarado su comuna.
           */
          const enDomicilio = cruceSinUbicar
            ? regionCanonDe.get(nodo.id) == null
            : regionCruce != null && regionCanonDe.get(nodo.id) === regionCruce;
          const porCobertura =
            realzaCobertura &&
            !cruceSinUbicar &&
            regionCruce != null &&
            (cubreCanonDe.get(nodo.id)?.has(regionCruce) ?? false);
          const enRegion = enDomicilio || porCobertura;
          let activo: boolean;
          if (focoNodo != null) activo = esFoco || (adj.get(focoNodo)?.has(nodo.id) ?? false);
          else if (hayCruce) activo = enRegion;
          else activo = true;
          const atenuado = (focoNodo != null || hayCruce) && !activo;
          return (
            <g
              key={nodo.id}
              data-id={nodo.id}
              data-focus={esFoco ? 'true' : undefined}
              data-selected={esSel ? 'true' : undefined}
              data-dim={atenuado ? 'true' : undefined}
              /*
               * POR QUÉ el nodo se ilumina, no sólo QUE se ilumina.
               *
               * Sin esto, «realza por cobertura» sería una afirmación sobre
               * píxeles que ninguna prueba puede comprobar, y quien mire el mapa
               * no sabría si una organización está aquí o sólo trabaja aquí. Que
               * son cosas distintas, y ésa es toda la decisión 3.
               */
              data-alcance={
                hayCruce && enRegion
                  ? enDomicilio && porCobertura
                    ? 'ambas'
                    : enDomicilio
                      ? 'domicilio'
                      : 'cobertura'
                  : undefined
              }
              className={styles.nodo}
              onPointerDown={onPointerDown(nodo.id)}
              onClick={alClic(nodo.id)}
              onMouseEnter={() => entra(nodo.id)}
              onMouseLeave={() => sale(nodo.id)}
            >
              {(esFoco || esSel || enRegion) && (
                <circle cx={p.x} cy={p.y} r={r + 5} className={styles.anillo} aria-hidden="true" />
              )}
              {/* Disco del fondo: las aristas se meten por debajo del punto. */}
              <circle cx={p.x} cy={p.y} r={r + 1.6} className={styles.discoFondo} aria-hidden="true" />
              <circle
                data-kind={nodo.kind}
                cx={p.x}
                cy={p.y}
                r={r}
                fill={KIND_BASE[nodo.kind] ?? 'var(--vt-sem-text-secondary)'}
                stroke="none"
                className={styles.cuerpo}
              >
                <title>{`${nodo.nombre} · ${KIND_LABEL[nodo.kind] ?? nodo.kind}`}</title>
              </circle>
              {/*
               * El nombre NO va en cada punto: cuarenta nombres son una mancha,
               * no un mapa, y por eso la referencia sólo nombra a sus
               * concentradores. Aquí se nombra a quien tiene dos vínculos o más,
               * al ancla, y a lo que se esté señalando —el resto lo dice el
               * `<title>` y el aviso de abajo, así que nada se pierde para quien
               * no ve el dibujo—.
               */}
              {(conNombre.has(nodo.id) || esFoco || esSel) && (
                <text
                  data-etiqueta={nodo.id}
                  x={p.x}
                  y={p.y - r - 7}
                  textAnchor="middle"
                  className={esCentro ? styles.etiquetaCentro : styles.etiqueta}
                >
                  {nodo.nombre}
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
