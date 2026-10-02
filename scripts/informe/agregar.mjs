/**
 * De las tres fuentes medidas al informe. Todo aquí es puro: recibe lo leído y
 * devuelve los agregados; no toca disco, red ni reloj (salvo `generado`, que se
 * le pasa).
 *
 * Reglas que no se negocian (gobernanza: evidencia o silencio):
 * - Una sesión se atribuye a un frente por los issues que cita en sus órdenes y
 *   en los commits que produjo. Con varios frentes, su gasto se reparte EN
 *   PROPORCIÓN A LAS MENCIONES. Sin ninguna mención válida va a «sin atribuir»:
 *   nunca se reparte a ojo.
 * - El dinero sólo sale de `precios.json`. Sin precio para un modelo que gastó,
 *   el coste de ese agregado es NO MEDIDO entero: una suma parcial parecería un
 *   total.
 */
import { CLASES, CATEGORIAS, CATALOGO, RUTINA, tokensVacios, sumarTokens, totalDe } from './transcritos.mjs';
import { TIPOS } from './git.mjs';
import { resolverEpicas, ETIQUETAS_DUENO, ETIQUETA_EPICA } from './github.mjs';

export const NO_MEDIDO = 'NO MEDIDO';
export const TOPE_DIAS = 28;
export const DIAS_POR_DEFECTO = 7;
/** Margen entre el reloj del commit y el del transcrito. */
export const HOLGURA_COMMIT_MS = 5 * 60 * 1000;
export const SECCIONES = [
  ['frentes', '1. Frentes de trabajo'],
  ['entregables', '2. Entregables producidos'],
  ['coste-por-salida', '3. Coste por sesión según el tipo de salida'],
  ['tareas', '4. Resultado de cada tarea'],
  ['fricciones', '5. Fricciones más frecuentes'],
  ['ineficiencias', '6. Ineficiencias'],
  ['patrones', '7. Patrones repetidos que conviene empaquetar'],
  ['sesiones-caras', '8. Sesiones más caras'],
  ['autonomo', '9. Trabajo autónomo complejo'],
  ['tablero', '10. Estado del tablero'],
];

// ───────────────────────────────────────────────────────────────── rango

const FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
function dia(texto, nombre) {
  const m = FECHA.exec(String(texto ?? ''));
  if (!m) throw new Error(`${nombre}: se espera AAAA-MM-DD y llegó «${texto}»`);
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) throw new Error(`${nombre}: «${texto}» no es una fecha del calendario`);
  return d;
}
const aTexto = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Rango en la zona horaria del equipo, días completos. Por defecto, los últimos 7; tope 28. */
export function resolverRango({ desde, hasta, hoy = new Date() } = {}) {
  const fin = hasta ? dia(hasta, '--hasta') : new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const ini = desde ? dia(desde, '--desde') : new Date(fin.getFullYear(), fin.getMonth(), fin.getDate() - (DIAS_POR_DEFECTO - 1));
  if (ini > fin) throw new Error(`rango al revés: --desde ${aTexto(ini)} es posterior a --hasta ${aTexto(fin)}`);
  const dias = Math.round((fin - ini) / 86_400_000) + 1;
  if (dias > TOPE_DIAS) throw new Error(`el rango pide ${dias} días y el tope es ${TOPE_DIAS}`);
  const finDia = new Date(fin.getFullYear(), fin.getMonth(), fin.getDate(), 23, 59, 59, 999);
  return { desde: aTexto(ini), hasta: aTexto(fin), dias, desdeMs: ini.getTime(), hastaMs: finDia.getTime() };
}

// ───────────────────────────────────────────────────────────────── coste

/** ¿La tabla trae algún precio? Con todo en `null` es como no tenerla. */
export function tablaConPrecios(precios) {
  return Object.values(precios?.modelos ?? {}).some((m) => CLASES.some((c) => Number.isFinite(m?.[c])));
}

/** Coste de un gasto por modelo, en la moneda de la tabla y por millón de tokens. `{ valor, motivo }`. */
export function costeDe(tokensPorModelo, precios) {
  if (!tablaConPrecios(precios)) return { valor: null, motivo: 'sin tabla de precios' };
  let valor = 0;
  for (const [modelo, t] of Object.entries(tokensPorModelo ?? {})) {
    if (!totalDe(t)) continue;
    const p = precios.modelos[modelo];
    for (const c of CLASES) {
      if (!t[c]) continue;
      if (!Number.isFinite(p?.[c])) return { valor: null, motivo: `falta el precio de ${modelo}` };
      valor += (t[c] / 1_000_000) * p[c];
    }
  }
  return { valor, motivo: null };
}

/** Suma de costes: si falta uno, falta el total. */
function sumarCostes(partes) {
  let valor = 0;
  for (const p of partes) { if (p.coste.valor === null) return { valor: null, motivo: p.coste.motivo }; valor += p.coste.valor * (p.factor ?? 1); }
  return { valor, motivo: null };
}

// ───────────────────────────────────────────────────────────────── informe

const contar = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };
const enRango = (iso, r) => { const t = Date.parse(iso ?? ''); return Number.isFinite(t) && t >= r.desdeMs && t <= r.hastaMs; };
const esperaAlDueno = (i) => i.etiquetas.filter((e) => ETIQUETAS_DUENO.includes(e));

export function construirInforme({ rango, transcritos, git, github, precios, generado = new Date().toISOString() }) {
  const noMedido = [];
  const sesionesMedidas = Boolean(transcritos && !transcritos.error);
  const gitMedido = Boolean(git && !git.error);
  const issuesMedidos = Array.isArray(github?.issues);
  const tableroMedido = Boolean(github?.tablero);
  if (!sesionesMedidas) noMedido.push({ que: 'Sesiones, gasto, fricciones, patrones y trabajo autónomo', motivo: transcritos?.error ?? 'no se leyeron transcritos' });
  if (!gitMedido) noMedido.push({ que: 'Entregables, commits y «sin empujar»', motivo: git?.error ?? 'no se leyó git' });
  if (!issuesMedidos) noMedido.push({ que: 'Issues, épicas y resultado por tarea', motivo: github?.errores?.issues ?? 'no se leyeron los issues' });
  if (!tableroMedido) noMedido.push({ que: 'Estado del Project', motivo: github?.errores?.tablero ?? 'no se leyó el tablero' });

  const issues = issuesMedidos ? github.issues : [];
  const porNumero = new Map(issues.map((i) => [i.numero, i]));
  const { padreDe, epicas, vias } = resolverEpicas(issues);
  const esEpica = new Set(epicas);
  const frenteDe = (n) => {
    let actual = n;
    for (let salto = 0; salto < 6; salto++) { const p = padreDe.get(actual); if (!p) break; actual = p; }
    return esEpica.has(actual) ? `#${actual}` : 'sin-epica';
  };
  const tituloFrente = (clave) => (clave === 'sin-epica' ? 'Sin épica' : clave === 'sin-atribuir' ? 'Sin atribuir'
    : clave === 'epica-no-medida' ? `Épica ${NO_MEDIDO} (sin issues de GitHub)` : `${clave} ${porNumero.get(Number(clave.slice(1)))?.titulo ?? ''}`.trim());

  // ── commits: índice por SHA y por issue
  const commits = gitMedido ? git.commits : [];
  const todosLosCommits = gitMedido ? [...commits, ...(git.pendientesFueraDeRango ?? [])] : [];
  const buscarCommit = (corto) => todosLosCommits.find((c) => c.sha.startsWith(corto));

  // ── sesiones: commits producidos, menciones, frentes, coste
  const sesiones = (sesionesMedidas ? transcritos.sesiones : []).map((s) => {
    const producidos = []; let sinHallar = 0;
    // Un SHA visto en la sesión es un commit SUYO sólo si se hizo mientras la sesión trabajaba: un
    // `git log` enseña también los de otros. La fecha del commit tiene que caer dentro de la sesión.
    const desdeSes = Date.parse(s.inicio) - HOLGURA_COMMIT_MS, hastaSes = Date.parse(s.fin) + HOLGURA_COMMIT_MS;
    for (const [corto, soloMerge] of [...s.shas.map((x) => [x, false]), ...(s.shasDeMerge ?? []).map((x) => [x, true])]) {
      const c = buscarCommit(corto);
      if (!c) { sinHallar += 1; continue; }
      if (soloMerge && !c.merge) continue;
      const cuando = Date.parse(c.fecha);
      if (cuando >= desdeSes && cuando <= hastaSes && !producidos.includes(c)) producidos.push(c);
    }
    const menciones = { ...s.menciones };
    for (const c of producidos) for (const n of c.issues) contar(menciones, n);
    const validas = {}; let descartadas = 0;
    for (const [n, veces] of Object.entries(menciones)) {
      if (!issuesMedidos || porNumero.has(Number(n))) validas[n] = veces; else descartadas += veces; // un #N que no es un issue (un PR, un color, un paso)
    }
    const totalMenciones = Object.values(validas).reduce((a, b) => a + b, 0);
    const pesos = {};
    for (const [n, veces] of Object.entries(validas)) contar(pesos, issuesMedidos ? frenteDe(Number(n)) : 'epica-no-medida', veces);
    const frentes = totalMenciones ? Object.fromEntries(Object.entries(pesos).map(([k, v]) => [k, v / totalMenciones])) : { 'sin-atribuir': 1 };
    const porTipo = {};
    for (const c of producidos) for (const a of c.archivos) contar(porTipo, a.tipo, a.mas + a.menos || 1);
    const escrituras = Object.values(s.escriturasGh).reduce((a, b) => a + b, 0);
    const salida = producidos.length ? (Object.entries(porTipo).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'otros') : escrituras ? 'solo-github' : 'sin-salida';
    return {
      ...s, coste: costeDe(s.tokensPorModelo, precios),
      commits: producidos.map((c) => ({ sha: c.sha.slice(0, 8), asunto: c.asunto, enRama: c.enRama, sinEmpujar: c.sinEmpujar })),
      commitsSinHallar: sinHallar, mencionesValidas: validas, mencionesDescartadas: descartadas, totalMenciones,
      frentes, escrituras, salida, sinResultado: producidos.length === 0 && escrituras === 0,
    };
  });
  const totalTokens = tokensVacios(); for (const s of sesiones) sumarTokens(totalTokens, s.tokens);
  const total = totalDe(totalTokens);
  const costeTotal = sumarCostes(sesiones.map((s) => ({ coste: s.coste })));

  // ── 1. frentes
  const mapaFrentes = new Map();
  for (const s of sesiones) for (const [clave, fraccion] of Object.entries(s.frentes)) {
    const f = mapaFrentes.get(clave) ?? { clave, titulo: tituloFrente(clave), sesiones: 0, sesionesEquivalentes: 0, tokens: tokensVacios(), partes: [], detalle: [] };
    f.sesiones += 1; f.sesionesEquivalentes += fraccion; sumarTokens(f.tokens, s.tokens, fraccion);
    f.partes.push({ coste: s.coste, factor: fraccion });
    f.detalle.push({ idCorto: s.idCorto, inicio: s.inicio, fraccion, total: s.total * fraccion, coste: s.coste.valor === null ? null : s.coste.valor * fraccion, commits: s.commits.length });
    mapaFrentes.set(clave, f);
  }
  const frentes = [...mapaFrentes.values()].map((f) => {
    const { partes, ...resto } = f;
    for (const c of CLASES) resto.tokens[c] = Math.round(resto.tokens[c]);
    resto.detalle.sort((a, b) => b.total - a.total);
    return { ...resto, total: totalDe(resto.tokens), coste: sumarCostes(partes), proporcion: total ? totalDe(resto.tokens) / total : 0 };
  }).sort((a, b) => b.total - a.total);

  // ── 2. entregables (commits de la rama, sin merges)
  const deLaRama = commits.filter((c) => c.enRama);
  const propios = deLaRama.filter((c) => !c.merge);
  const porTipo = Object.fromEntries(Object.keys(TIPOS).map((t) => [t, { tipo: t, titulo: TIPOS[t], commits: 0, archivos: new Set(), toques: 0, mas: 0, menos: 0 }]));
  for (const c of propios) {
    const tocados = new Set();
    for (const a of c.archivos) { const e = porTipo[a.tipo]; e.archivos.add(a.ruta); e.toques += 1; e.mas += a.mas; e.menos += a.menos; tocados.add(a.tipo); }
    for (const t of tocados) porTipo[t].commits += 1;
  }
  const entregables = {
    medido: gitMedido, rama: git?.rama ?? null, remoto: git?.remoto ?? null,
    commits: propios.length, merges: deLaRama.length - propios.length, fueraDeLaRama: commits.filter((c) => !c.enRama).length,
    sinEmpujar: git?.sinEmpujar ?? null,
    porTipo: Object.values(porTipo).map((e) => ({ ...e, archivos: e.archivos.size })).filter((e) => e.toques > 0 || e.tipo !== 'otros'),
  };

  // ── 3. coste por tipo de salida
  const TITULO_SALIDA = { ...TIPOS, 'solo-github': 'Sólo gestión en GitHub (sin commits)', 'sin-salida': 'Sin salida utilizable' };
  const porSalida = new Map();
  for (const s of sesiones) {
    const e = porSalida.get(s.salida) ?? { tipo: s.salida, titulo: TITULO_SALIDA[s.salida], sesiones: 0, tokens: tokensVacios(), partes: [], commits: 0 };
    e.sesiones += 1; sumarTokens(e.tokens, s.tokens); e.partes.push({ coste: s.coste }); e.commits += s.commits.length; porSalida.set(s.salida, e);
  }
  const costePorSalida = [...porSalida.values()].map(({ partes, ...e }) => {
    const coste = sumarCostes(partes); const t = totalDe(e.tokens);
    return { ...e, total: t, mediaPorSesion: Math.round(t / e.sesiones), coste, costePorSesion: coste.valor === null ? { valor: null, motivo: coste.motivo } : { valor: coste.valor / e.sesiones, motivo: null } };
  }).sort((a, b) => b.total - a.total);

  // ── 4. tareas
  const itemsTablero = new Map((github?.tablero?.items ?? []).filter((i) => i.tipo === 'Issue').map((i) => [i.numero, i]));
  const actividad = new Map(); // numero → { sesiones, tokens, partes, commits, sinEmpujar }
  const act = (n) => { if (!actividad.has(n)) actividad.set(n, { sesiones: 0, tokens: 0, partes: [], commits: 0, sinEmpujar: 0 }); return actividad.get(n); };
  for (const s of sesiones) for (const [n, veces] of Object.entries(s.mencionesValidas)) {
    const a = act(Number(n)); const f = veces / s.totalMenciones;
    a.sesiones += 1; a.tokens += s.total * f; a.partes.push({ coste: s.coste, factor: f });
  }
  for (const c of deLaRama) if (!c.merge) for (const n of c.issues) act(n).commits += 1;
  for (const c of todosLosCommits) if (c.sinEmpujar && !c.merge) for (const n of c.issues) act(n).sinEmpujar += 1;
  const tareas = [];
  for (const i of issues) {
    if (esEpica.has(i.numero)) continue;
    const a = actividad.get(i.numero); const cerradaEnRango = !i.abierta && enRango(i.cerrada, rango);
    if (!i.abierta && !cerradaEnRango && !a) continue;
    const item = itemsTablero.get(i.numero);
    let resultado;
    if (!i.abierta) {
      resultado = !cerradaEnRango ? 'cerrado antes del rango' : i.evidencia === true ? 'cerrado con evidencia' : i.evidencia === false ? 'cerrado sin evidencia' : `cerrado (evidencia ${NO_MEDIDO})`;
    } else if (esperaAlDueno(i).length || item?.estado === 'Bloqueada') resultado = 'bloqueado en el dueño';
    else if (a?.sinEmpujar) resultado = 'arreglo en main sin empujar';
    else if (a?.sesiones || a?.commits || item?.status === 'In progress' || item?.estado === 'En curso') resultado = 'en curso';
    else resultado = 'sin actividad';
    tareas.push({
      numero: i.numero, titulo: i.titulo, epica: frenteDe(i.numero), resultado,
      sesiones: a?.sesiones ?? 0, tokens: Math.round(a?.tokens ?? 0), coste: a ? sumarCostes(a.partes) : { valor: 0, motivo: null },
      commits: a?.commits ?? 0, sinEmpujar: a?.sinEmpujar ?? 0, cerrada: cerradaEnRango ? i.cerrada : null, status: item?.status ?? null,
    });
  }
  const ORDEN_RESULTADO = ['cerrado con evidencia', 'cerrado sin evidencia', `cerrado (evidencia ${NO_MEDIDO})`, 'arreglo en main sin empujar', 'en curso', 'bloqueado en el dueño', 'sin actividad', 'cerrado antes del rango'];
  tareas.sort((a, b) => ORDEN_RESULTADO.indexOf(a.resultado) - ORDEN_RESULTADO.indexOf(b.resultado) || b.tokens - a.tokens || a.numero - b.numero);
  const tareasPorResultado = ORDEN_RESULTADO.map((r) => ({ resultado: r, n: tareas.filter((t) => t.resultado === r).length })).filter((r) => r.n);

  // ── 5. fricciones
  const fricciones = Object.entries(CATEGORIAS).map(([categoria, titulo]) => {
    const desglose = {}; let n = 0, enSesiones = 0;
    for (const s of sesiones) { const f = s.fricciones[categoria]; if (!f) continue; n += f.total; enSesiones += 1; for (const [d, v] of Object.entries(f.desglose)) contar(desglose, d, v); }
    return { categoria, titulo, total: n, sesiones: enSesiones, desglose: Object.entries(desglose).map(([detalle, v]) => ({ detalle, n: v })).sort((a, b) => b.n - a.n) };
  }).sort((a, b) => b.total - a.total);
  const retrabajo = {
    archivos: sesiones.flatMap((s) => s.retrabajo.archivos.map((r) => ({ ...r, sesion: s.idCorto }))).sort((a, b) => b.veces - a.veces).slice(0, 15),
    ordenes: sesiones.flatMap((s) => s.retrabajo.ordenes.map((r) => ({ ...r, sesion: s.idCorto }))).sort((a, b) => b.fallos - a.fallos).slice(0, 15),
  };

  // ── 6. ineficiencias (sólo recuento y coste agregado)
  const vacias = sesiones.filter((s) => s.sinResultado);
  const tokensVacias = tokensVacios(); for (const s of vacias) sumarTokens(tokensVacias, s.tokens);
  const ineficiencias = {
    sesiones: vacias.length, deSesiones: sesiones.length, tokens: tokensVacias, total: totalDe(tokensVacias),
    proporcion: total ? totalDe(tokensVacias) / total : 0, coste: sumarCostes(vacias.map((s) => ({ coste: s.coste }))),
  };

  // ── 7. patrones
  const catalogo = CATALOGO.map((p) => {
    let ocurrencias = 0, enSesiones = 0;
    for (const s of sesiones) if (s.patrones[p.id]) { ocurrencias += s.patrones[p.id]; enSesiones += 1; }
    return { id: p.id, titulo: p.titulo, ocurrencias, sesiones: enSesiones, propuesta: p.propuesta };
  }).filter((p) => p.sesiones >= 2).sort((a, b) => b.sesiones - a.sesiones || b.ocurrencias - a.ocurrencias);
  const gramas = new Map();
  for (const s of sesiones) {
    const vistos = new Set();
    for (let i = 0; i + 2 < s.secuencia.length; i++) {
      const pasos = s.secuencia.slice(i, i + 3);
      if (new Set(pasos).size < 3 || pasos.filter((x) => RUTINA.has(x)).length > 1) continue; // la rutina de git no es un patrón
      const k = pasos.join(' → ');
      const g = gramas.get(k) ?? { pasos, ocurrencias: 0, sesiones: 0 };
      g.ocurrencias += 1; if (!vistos.has(k)) { vistos.add(k); g.sesiones += 1; }
      gramas.set(k, g);
    }
  }
  const secuencias = [...gramas.values()].filter((g) => g.sesiones >= 3).sort((a, b) => b.sesiones - a.sesiones || b.ocurrencias - a.ocurrencias).slice(0, 8);
  const porTipoAgente = {}; const porHuella = new Map();
  for (const s of sesiones) {
    for (const [tipo, n] of Object.entries(s.tiposAgente)) { const e = (porTipoAgente[tipo] ??= { tipo, agentes: 0, sesiones: 0 }); e.agentes += n; e.sesiones += 1; }
    const enEsta = new Set();
    for (const e of s.encargos) {
      const k = `${e.tipo}:${e.huella}`; const h = porHuella.get(k) ?? { tipo: e.tipo, huella: e.huella, encargos: 0, sesiones: 0 };
      h.encargos += 1; if (!enEsta.has(k)) { enEsta.add(k); h.sesiones += 1; } porHuella.set(k, h);
    }
  }
  const patrones = {
    catalogo, secuencias,
    agentes: Object.values(porTipoAgente).sort((a, b) => b.agentes - a.agentes),
    encargosRepetidos: [...porHuella.values()].filter((h) => h.encargos >= 3 && h.sesiones >= 2).sort((a, b) => b.encargos - a.encargos).slice(0, 8),
  };

  // ── 8 y 9. sesiones más caras y trabajo autónomo
  const ficha = (s) => ({
    idCorto: s.idCorto, inicio: s.inicio, fin: s.fin, duracionMs: s.duracionMs, activoMs: s.activoMs, tramoAutonomoMs: s.tramoAutonomoMs,
    modelos: s.modelos, turnosHumanos: s.turnosHumanos, mensajesAsistente: s.mensajesAsistente, llamadas: s.llamadas,
    herramientasDistintas: s.herramientasDistintas,
    herramientas: Object.entries(s.herramientas).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([nombre, n]) => ({ nombre, n })),
    agentes: s.agentesConTranscrito, tiposAgente: s.tiposAgente,
    issues: Object.keys(s.mencionesValidas).map(Number).sort((a, b) => a - b),
    frentes: Object.entries(s.frentes).sort((a, b) => b[1] - a[1]).map(([clave, fraccion]) => ({ clave, fraccion })),
    commits: s.commits, escrituras: s.escrituras, tokens: s.tokens, total: s.total, totalAgentes: s.totalAgentes, coste: s.coste,
    salida: s.salida, sinResultado: s.sinResultado, mixta: s.fraccionEnRepo < 1,
  });
  const sesionesCaras = sesiones.slice().sort((a, b) => b.total - a.total).slice(0, 10).map(ficha);
  const autonomas = sesiones.filter((s) => s.tramoAutonomoMs > 0).sort((a, b) => b.tramoAutonomoMs - a.tramoAutonomoMs || b.llamadas - a.llamadas).slice(0, 10).map(ficha);

  // ── 10. tablero
  const hijosDe = new Map();
  for (const [hijo, padre] of padreDe) { if (!hijosDe.has(padre)) hijosDe.set(padre, []); hijosDe.get(padre).push(hijo); }
  const tablero = {
    medido: tableroMedido, issuesMedidos,
    items: github?.tablero?.items?.length ?? null, truncado: github?.tablero?.truncado ?? false,
    porStatus: {}, issuesAbiertas: issues.filter((i) => i.abierta).length, issuesCerradas: issues.filter((i) => !i.abierta).length,
    cerradasEnRango: issues.filter((i) => !i.abierta && enRango(i.cerrada, rango)).map((i) => i.numero),
    creadasEnRango: issues.filter((i) => enRango(i.creada, rango)).map((i) => i.numero),
    relacion: { ...vias, fuente: vias.nativa ? 'sub-issues nativos de GitHub' : vias.casillas ? 'casillas en el cuerpo de la épica' : 'ninguna' },
    epicas: epicas.map((n) => {
      const e = porNumero.get(n); const hijos = (hijosDe.get(n) ?? []).sort((a, b) => a - b).map((h) => porNumero.get(h));
      return {
        numero: n, titulo: e.titulo, abierta: e.abierta, status: itemsTablero.get(n)?.status ?? null, estado: itemsTablero.get(n)?.estado ?? null,
        esperaDueno: esperaAlDueno(e), abiertos: hijos.filter((h) => h.abierta).length, cerrados: hijos.filter((h) => !h.abierta).length,
        hijos: hijos.map((h) => ({ numero: h.numero, titulo: h.titulo, abierta: h.abierta, esperaDueno: esperaAlDueno(h).length > 0 })),
      };
    }).filter((e) => e.abierta || e.hijos.length).sort((a, b) => b.numero - a.numero),
    esperaDueno: issues.filter((i) => i.abierta && (esperaAlDueno(i).length || itemsTablero.get(i.numero)?.estado === 'Bloqueada'))
      .map((i) => ({ numero: i.numero, titulo: i.titulo, etiquetas: esperaAlDueno(i), epica: esEpica.has(i.numero) ? 'es épica' : frenteDe(i.numero).replace('sin-epica', 'sin épica') }))
      .sort((a, b) => a.numero - b.numero),
  };
  for (const i of github?.tablero?.items ?? []) contar(tablero.porStatus, `${i.tipo === 'PullRequest' ? 'PR' : 'Issue'} · ${i.status ?? 'sin Status'}`);

  // ── resumen (5 a 8 líneas)
  const n = (x) => Math.round(x).toLocaleString('es-CL');
  const dinero = costeTotal.valor === null ? `coste ${NO_MEDIDO} (${costeTotal.motivo})` : `coste ${costeTotal.valor.toFixed(2)} ${precios?.moneda ?? ''}`.trim();
  const resumen = [];
  resumen.push(sesionesMedidas
    ? `**Volumen:** ${sesiones.length} sesiones y ${sesiones.reduce((a, s) => a + s.agentesConTranscrito, 0)} agentes, ${n(total)} tokens (${n(totalTokens.entrada)} de entrada, ${n(totalTokens.salida)} de salida, ${n(totalTokens.cache_escritura_5m + totalTokens.cache_escritura_1h)} de escritura y ${n(totalTokens.cache_lectura)} de lectura de caché); ${dinero}.`
    : `**Volumen:** sesiones y gasto ${NO_MEDIDO} (${transcritos?.error ?? 'sin transcritos'}).`);
  if (gitMedido) {
    const partes = entregables.porTipo.filter((e) => e.toques).map((e) => `${e.titulo.toLowerCase()} ${e.archivos}`).join(', ');
    resumen.push(`**Entregado:** ${entregables.commits} commits en \`${git.rama}\` (más ${entregables.merges} merges)${entregables.sinEmpujar === null ? '' : `, ${entregables.sinEmpujar} sin empujar a \`${git.remoto}\``}; archivos por tipo: ${partes || 'ninguno'}.`);
  } else resumen.push(`**Entregado:** ${NO_MEDIDO} (${git?.error ?? 'sin git'}).`);
  if (issuesMedidos) {
    const con = tareas.filter((t) => t.resultado === 'cerrado con evidencia'), sin = tareas.filter((t) => t.resultado === 'cerrado sin evidencia');
    const local = tareas.filter((t) => t.resultado === 'arreglo en main sin empujar');
    const marca = (l) => (l.length ? ` (${l.slice(0, 12).map((t) => `#${t.numero}`).join(', ')}${l.length > 12 ? '…' : ''})` : '');
    resumen.push(`**Tareas:** ${con.length} cerradas con evidencia${marca(con)}, ${sin.length} cerradas sin evidencia${marca(sin)}, ${local.length} con arreglo en \`main\` sin empujar${marca(local)}, ${tareas.filter((t) => t.resultado === 'en curso').length} en curso.`);
  } else resumen.push(`**Tareas:** ${NO_MEDIDO} (${github?.errores?.issues ?? 'sin issues'}).`);
  if (sesionesMedidas && frentes.length) {
    const top = frentes.slice(0, 3).map((f) => `${f.clave.startsWith('#') ? f.clave : f.titulo.toLowerCase()} ${Math.round(f.proporcion * 100)} %`).join(', ');
    resumen.push(`**Frentes por gasto:** ${top}. El gasto de una sesión con varios frentes se reparte en proporción a las menciones de sus issues.`);
  }
  if (sesionesMedidas) {
    const f = fricciones.filter((x) => x.total).slice(0, 3).map((x) => `${x.titulo.toLowerCase()} (${x.total})`).join(', ');
    resumen.push(`**Fricción:** ${f || 'ninguna registrada'}. Sesiones sin commit ni cambio en GitHub: ${ineficiencias.sesiones} de ${sesiones.length} (${Math.round(ineficiencias.proporcion * 100)} % de los tokens).`);
    const p = patrones.catalogo[0];
    if (p) resumen.push(`**Para empaquetar:** ${p.titulo.toLowerCase()}, en ${p.sesiones} sesiones (${p.ocurrencias} veces).`);
  }
  if (issuesMedidos) {
    const e = tablero.esperaDueno;
    resumen.push(`**Espera al dueño:** ${e.length} issues abiertas con etiqueta de decisión o bloqueo${e.length ? ` (${e.slice(0, 14).map((x) => `#${x.numero}`).join(', ')}${e.length > 14 ? '…' : ''})` : ''}.`);
  }
  if (noMedido.length || costeTotal.valor === null) {
    const faltas = [...noMedido.map((x) => x.que.toLowerCase()), ...(sesionesMedidas && costeTotal.valor === null ? [`coste en dinero (${costeTotal.motivo})`] : [])];
    resumen.push(`**${NO_MEDIDO}:** ${faltas.join('; ')}.`);
  }

  // ── cómo se midió
  if (sesionesMedidas && costeTotal.valor === null) noMedido.push({ que: 'Coste en dinero', motivo: `${costeTotal.motivo}: rellenar \`scripts/informe/precios.json\`` });
  if (issuesMedidos && issues.some((i) => !i.abierta && i.evidencia === null)) noMedido.push({ que: 'Evidencia de los cierres', motivo: 'la captura de issues no trae cuerpo ni comentarios' });
  noMedido.push({ que: 'Cambios de columna del tablero dentro del rango', motivo: 'la lista de ítems del Project es una foto: no trae historia; se mide el cierre y la creación de issues por sus fechas' });
  if (gitMedido) noMedido.push({ que: `Si \`${git.remoto}\` está al día`, motivo: 'no se hace `git fetch`: «sin empujar» es contra el remoto que el equipo conoce' });
  const modelos = {};
  for (const s of sesiones) for (const [m, t] of Object.entries(s.tokensPorModelo)) sumarTokens((modelos[m] ??= tokensVacios()), t);
  const comoSeMidio = {
    rango: { desde: rango.desde, hasta: rango.hasta, dias: rango.dias, zona: 'hora local del equipo' },
    transcritos: sesionesMedidas ? {
      carpetas: transcritos.cuenta.carpetas, ficheros: transcritos.cuenta.ficheros, saltados: transcritos.cuenta.saltados,
      lineas: transcritos.cuenta.lineas, ilegibles: transcritos.cuenta.ilegibles, bytes: transcritos.cuenta.bytes,
      sesiones: sesiones.length, ajenas: transcritos.ajenas,
      mixtas: sesiones.filter((s) => s.fraccionEnRepo < 1).length,
      mensajesSinDesgloseDeCache: sesiones.reduce((a, s) => a + s.sinDesgloseCache, 0),
      mencionesDescartadas: sesiones.reduce((a, s) => a + s.mencionesDescartadas, 0),
      mencionesFueraDelRepo: sesiones.reduce((a, s) => a + s.mencionesSinRepo, 0),
      commitsSinHallar: sesiones.reduce((a, s) => a + s.commitsSinHallar, 0),
      contraste: (() => { // sólo sesiones enteras dentro del rango: el `cost-state` del cliente es un acumulado de toda la sesión
        const con = sesiones.filter((s) => s.enteraEnRango && Number.isFinite(s.anotadoPorCliente));
        return { sesiones: con.length, medido: con.reduce((a, s) => a + s.total, 0), cliente: con.reduce((a, s) => a + s.anotadoPorCliente, 0) };
      })(),
    } : null,
    git: gitMedido ? { rama: git.rama, remoto: git.remoto, commitsLeidos: commits.length, enLaRama: deLaRama.length, sinEmpujar: git.sinEmpujar } : null,
    github: { origen: github?.origen ?? {}, issues: issuesMedidos ? issues.length : null, items: tablero.items, truncado: tablero.truncado, relacion: tablero.relacion,
      alcanceEvidencia: issuesMedidos ? [...new Set(issues.map((i) => i.alcanceEvidencia).filter(Boolean))] : [] },
    precios: { conTabla: tablaConPrecios(precios), moneda: precios?.moneda ?? null },
    modelos, noMedido,
  };
  if (comoSeMidio.transcritos) {
    const reclamos = new Map();
    for (const s of sesiones) for (const c of s.commits) reclamos.set(c.sha, (reclamos.get(c.sha) ?? 0) + 1);
    comoSeMidio.transcritos.commitsAtribuidos = reclamos.size;
    comoSeMidio.transcritos.commitsEnVariasSesiones = [...reclamos.values()].filter((v) => v > 1).length;
    const k = comoSeMidio.transcritos.contraste;
    if (k.sesiones && k.cliente > k.medido) noMedido.push({ que: 'Gasto que el cliente anota y los mensajes no traen', motivo: `en ${k.sesiones} sesiones enteras del rango el \`cost-state\` del cliente suma más que los mensajes del transcrito (se midió el ${Math.round((k.medido / k.cliente) * 100)} %); causa sin determinar, el informe da un suelo` });
  }

  return {
    version: 1, generado, rango: { desde: rango.desde, hasta: rango.hasta, dias: rango.dias },
    medido: { transcritos: sesionesMedidas, git: gitMedido, issues: issuesMedidos, tablero: tableroMedido },
    moneda: precios?.moneda ?? null,
    totales: { sesiones: sesiones.length, tokens: totalTokens, total, coste: costeTotal },
    resumen, frentes, entregables, costePorSalida, tareas, tareasPorResultado, fricciones, retrabajo, ineficiencias, patrones,
    sesionesCaras, autonomas, tablero, comoSeMidio,
    sesiones: sesiones.map(ficha),
  };
}
