#!/usr/bin/env node
// Memoria asociativa del proyecto (Memory Graph, fases 1-3: nodos estructurados,
// índice y recuperación híbrida por texto + relaciones).
//
// Los nodos son las lecciones docs/agent-memory/lessons/LEARN-###.md, la ÚNICA
// fuente. El grafo, INDEX.md y las métricas se DERIVAN de ellas: nada de esto se
// edita a mano, porque un catálogo copiado a mano deriva (el INDEX.md de antes
// daba a LEARN-013/014 significados que sus ficheros ya no tenían).
//
// «No recuerdo» y «no encuentro» son afirmaciones distintas, y la respuesta lo dice:
//   RECUERDO      hay conocimiento ACTIVO que coincide con las pistas.
//   NO_ENCUENTRO  no se puede afirmar ausencia: hay nodos ilegibles o sólo pistas
//                 débiles. Reformula con el vocabulario sugerido o busca en git.
//   NO_RECUERDO   se leyeron TODOS los nodos y ninguno comparte una pista. Vale sólo
//                 para esta memoria; no dice nada de LEDGER, gobernanza/ ni el código.
// Es la regla de LEARN-042 (ACREDITADO / FALLA / NO MEDIDO) aplicada a la memoria.
//
// Uso:
//   node scripts/memoria.mjs buscar "<pistas>" [--k 5] [--json] [--historia] [--esperaba LEARN-###]
//   node scripts/memoria.mjs evaluar [--json]
//   node scripts/memoria.mjs indice [--escribir | --comprobar]
//   node scripts/memoria.mjs salud [--git]
//   node scripts/memoria.mjs nuevo "<título>"
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const MEMORY = 'docs/agent-memory';
const GOLDEN = `${MEMORY}/golden/retrieval-set.json`;

// Relaciones que se escriben en el frontmatter (`relations:`). `supersedes` y
// `contradicts` también se aceptan en la raíz, como ya los define SCHEMA.md.
export const RELATIONS = ['caused_by', 'solved_by', 'contradicts', 'evidence_for', 'related_to', 'applies_to', 'promoted_to_skill', 'supersedes'];
const INVERSE = {
  caused_by: 'causes', solved_by: 'solves', contradicts: 'contradicts', evidence_for: 'supported_by',
  related_to: 'related_to', supersedes: 'superseded_by',
};
// Cuánto de la activación de un nodo cruza cada arista (expansión asociativa, un salto).
const EDGE_WEIGHT = {
  solved_by: 0.9, solves: 0.6, caused_by: 0.7, causes: 0.6, contradicts: 0.6, evidence_for: 0.5,
  supported_by: 0.5, related_to: 0.5, supersedes: 0.2, shares: 0.3, mentions: 0.3,
};
export const MEMORY_KINDS = ['semantica', 'episodica', 'procedimental', 'falla'];

// ─────────────────────────────────────────────────────────── lectura de nodos
const unquote = s => s.replace(/^(["'])(.*)\1$/, '$2');
const inlineList = v => v.slice(1, -1).split(',').map(x => unquote(x.trim())).filter(Boolean);
const scalar = v => (v.startsWith('[') && v.endsWith(']') ? inlineList(v) : unquote(v));
const list = v => (Array.isArray(v) ? v : v ? [v] : []);

/** Subconjunto de YAML que usan las lecciones: escalares, listas y un mapa de listas. */
export function parseFrontmatter(text) {
  const m = String(text).replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return null;
  const data = {};
  let key = null;
  let sub = null;
  for (const raw of m[1].split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const indent = raw.length - raw.trimStart().length;
    if (line.startsWith('- ')) {
      const item = unquote(line.slice(2).trim());
      if (sub) data[key][sub].push(item);
      else if (key) (data[key] = Array.isArray(data[key]) ? data[key] : []).push(item);
      continue;
    }
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (!kv) continue;
    const [, k, v] = kv;
    if (indent === 0 || !key) {
      key = k;
      sub = null;
      data[k] = v === '' ? null : scalar(v);
    } else {
      if (!data[key] || typeof data[key] !== 'object' || Array.isArray(data[key])) data[key] = {};
      sub = k;
      data[key][k] = v === '' ? [] : list(scalar(v));
    }
  }
  return { data, body: m[2] };
}

// Sin `memory:` declarado se infiere del tipo; declararlo manda.
const inferKind = data => (data.type === 'RULE' ? 'procedimental' : data.type === 'FACT' ? 'semantica' : 'episodica');

function toNode(id, file, { data, body }) {
  const refs = list(data.references).map(String);
  const relations = {};
  const declared = data.relations && typeof data.relations === 'object' && !Array.isArray(data.relations) ? data.relations : {};
  for (const [rel, targets] of Object.entries(declared)) relations[rel] = list(targets);
  for (const rel of ['supersedes', 'contradicts']) {
    const top = list(data[rel]);
    if (top.length) relations[rel] = [...new Set([...(relations[rel] ?? []), ...top])];
  }
  const issueText = [...refs, data.title, data.task].join(' ');
  return {
    id, file: `${MEMORY}/lessons/${file}`,
    title: String(data.title ?? ''), task: String(data.task ?? ''), type: data.type ?? null,
    status: data.status ?? 'ACTIVE', confidence: data.confidence ?? null, date: data.date ?? null,
    component: String(data.component ?? ''),
    memory: data.memory ?? inferKind(data), memoryDeclared: Boolean(data.memory),
    tags: list(data.tags), symptoms: list(data.symptoms), aliases: list(data.aliases),
    references: refs,
    files: refs.filter(r => r.startsWith('file:')).map(r => r.slice(5).replace(/:\d[\d-]*$/, '')),
    issues: [...new Set([...issueText.matchAll(/#(\d+)/g)].map(x => x[1]))],
    restoredFrom: data.restored_from ?? null,
    relations,
    mentions: [...new Set([...body.matchAll(/LEARN-\d{3,}/g)].map(x => x[0]))].filter(x => x !== id),
    body,
  };
}

/** Lee todas las lecciones. Lo que no se puede leer se CUENTA: sin eso no hay «no recuerdo». */
export function loadMemory(root = ROOT) {
  const dir = join(root, MEMORY, 'lessons');
  const files = readdirSync(dir).filter(f => /^LEARN-\d+\.md$/.test(f)).sort();
  const nodes = [];
  const unreadable = [];
  for (const file of files) {
    const id = file.replace(/\.md$/, '');
    const parsed = parseFrontmatter(readFileSync(join(dir, file), 'utf8'));
    const reason = !parsed ? 'sin frontmatter' : parsed.data.id !== id ? `id «${parsed.data.id}» distinto del archivo` : !parsed.data.title ? 'sin title' : null;
    if (reason) unreadable.push({ file: `${MEMORY}/lessons/${file}`, reason });
    else nodes.push(toNode(id, file, parsed));
  }
  // Los recibos de ejecución son memoria EPISÓDICA: qué se intentó, con qué
  // veredicto y qué quedó abierto. Sin ellos, RETRIEVE respondía NO_ENCUENTRO para
  // #71 teniendo un intento previo INCONCLUSIVE (29-09): justo lo que hay que ver
  // antes de repetir una estrategia. Pesan menos que las lecciones (prior 0.6).
  const runsDir = join(root, MEMORY, 'runs');
  const runs = existsSync(runsDir) ? readdirSync(runsDir).filter(f => f.endsWith('.run.json')).sort() : [];
  for (const file of runs) {
    try { nodes.push(runNode(file, JSON.parse(readFileSync(join(runsDir, file), 'utf8')))); }
    catch (e) { unreadable.push({ file: `${MEMORY}/runs/${file}`, reason: `JSON inválido (${e.message.split('\n')[0]})` }); }
  }
  return buildGraph(nodes, unreadable, files.length + runs.length);
}

function runNode(file, r) {
  const consulted = (r.phases?.retrieve?.lessons_consulted ?? r.retrieved_lessons ?? []).map(x => (typeof x === 'string' ? x : x?.id)).filter(Boolean);
  const created = [...(r.new_lessons_created ?? []), ...(r.new_lessons ?? [])].map(x => String(x).match(/LEARN-\d{3,}/)?.[0]).filter(Boolean);
  const links = Object.values(r.links ?? {}).filter(Boolean).map(String);
  // Sólo VALORES: las claves del JSON («phases», «links», «verdict»…) están en todos
  // los recibos y casaban con cualquier consulta sobre recibos (medido: Q026 caía).
  const valores = v => (v && typeof v === 'object' ? Object.values(v).flatMap(valores) : v == null ? [] : [String(v)]);
  const body = [r.task, r.hypothesis, r.reflection, r.verdict_reason, ...valores(r.phases ?? {}), ...valores(r.open_findings ?? []), ...valores(r.corrections ?? [])].filter(Boolean).join('\n');
  const issueText = [r.task, r.task_id, r.issue, ...links].filter(Boolean).join(' ');
  return {
    id: String(r.id ?? file.replace(/\.run\.json$/, '')), file: `${MEMORY}/runs/${file}`, kind: 'run',
    title: `[recibo · ${r.verdict ?? '?'}${r.task_state ? ' · ' + r.task_state : ''}] ${r.task ?? file}`, task: String(r.task_id ?? ''),
    type: 'RUN', status: 'ACTIVE', confidence: null, date: String(r.timestamp ?? '').slice(0, 10) || null,
    component: [].concat(r.scope ?? []).join(' '), memory: 'episodica', memoryDeclared: true,
    tags: [], symptoms: [], aliases: [], references: links, files: [].concat(r.scope ?? []).filter(x => typeof x === 'string' && !x.includes('*')),
    issues: [...new Set([...issueText.matchAll(/#(\d+)/g)].map(x => x[1]))], restoredFrom: null,
    // Históricos: se enlazan sólo a lecciones que existen, sin denunciar las que ya no.
    relations: { related_to: [...new Set([...consulted, ...created])] }, softRelations: true,
    mentions: [...new Set([...body.matchAll(/LEARN-\d{3,}/g)].map(x => x[0]))], body,
  };
}

// ─────────────────────────────────────────────────────────── grafo
export function buildGraph(nodes, unreadable = [], total = nodes.length) {
  const byId = new Map(nodes.map(n => [n.id, n]));
  const edges = [];
  const problems = [];
  const facets = new Map();
  const facet = (key, id) => (facets.get(key) ?? facets.set(key, new Set()).get(key)).add(id);
  for (const n of nodes) {
    for (const [rel, targets] of Object.entries(n.relations)) {
      if (!RELATIONS.includes(rel)) { problems.push(`${n.id}: relación desconocida «${rel}» (válidas: ${RELATIONS.join(', ')})`); continue; }
      for (const t of targets) {
        // applies_to apunta a componentes y promoted_to_skill a una skill: no son lecciones.
        if (rel === 'applies_to') { facet(`applies_to:${t}`, n.id); continue; }
        if (rel === 'promoted_to_skill') { if (!existsSync(join(ROOT, t))) problems.push(`${n.id}: promoted_to_skill → ${t}, que no existe`); continue; }
        if (!byId.has(t)) { if (!n.softRelations) problems.push(`${n.id}: ${rel} → ${t}, que no existe`); continue; }
        edges.push({ from: n.id, to: t, rel, explicit: true }, { from: t, to: n.id, rel: INVERSE[rel], explicit: true });
      }
    }
    for (const t of n.mentions) if (byId.has(t)) edges.push({ from: n.id, to: t, rel: 'mentions' }, { from: t, to: n.id, rel: 'mentions' });
    for (const f of n.files) facet(`file:${f}`, n.id);
  }
  // Dos lecciones que aplican al mismo componente o citan el mismo archivo quedan
  // unidas. Un grupo grande no discrimina nada: por encima de seis, se ignora.
  for (const [key, ids] of facets) {
    if (ids.size < 2 || ids.size > 6) continue;
    for (const a of ids) for (const b of ids) if (a !== b) edges.push({ from: a, to: b, rel: 'shares', via: key });
  }
  for (const n of nodes) {
    for (const old of n.relations.supersedes ?? []) {
      const target = byId.get(old);
      if (target && target.status === 'ACTIVE') problems.push(`${n.id} reemplaza a ${old}, pero ${old} sigue ACTIVE (márcala SUPERSEDED)`);
    }
    if (n.status === 'SUPERSEDED' && !edges.some(e => e.from === n.id && e.rel === 'superseded_by')) {
      problems.push(`${n.id} está SUPERSEDED y ninguna lección la reemplaza (supersedes: [${n.id}])`);
    }
  }
  const adj = new Map();
  for (const e of edges) (adj.get(e.from) ?? adj.set(e.from, []).get(e.from)).push(e);
  return { nodes, byId, edges, adj, unreadable, total, problems };
}

// ─────────────────────────────────────────────────────────── índice de texto
const STOP = new Set(('a al algo ante como con contra de del desde el ella en entre era es esa ese eso esta este esto ha hay la las le lo los mas me mi muy ni no nos o para pero por que se si sin sobre su sus te tu un una uno unos y ya ' +
  'todo toda todos todas puede pueden sale salen hace hacen tiene tienen da dan queda quedan devuelve devuelven cuando donde cual otro otra mismo misma cada solo tras ' +
  'about an and are as at be but by can do does for from how i if in into is it its me my not of on or so than that the this to was we what when where which why with you').split(' '));
const stem = t => t.replace(/(?<=[a-z]{3})ones$/, 'on').replace(/(?<=[a-z]{3}[aeiou])des$/, 'd').replace(/(?<=[a-z]{3})s$/, '');
// Conceptos: las lecciones están escritas en español y en inglés, y quien busca no
// sabe en cuál. Cada grupo colapsa en una sola clave, tanto al indexar como al
// consultar. Son equivalencias del dominio, no alias de una lección concreta.
const CONCEPTS = [
  ['test', 'prueba'], ['deploy', 'deployment', 'deployed', 'despliegue', 'desplegar', 'desplegado'],
  ['produccion', 'production', 'prod'], ['fallo', 'falla', 'fail', 'failure', 'failing', 'failed', 'broken', 'roto', 'rompe'],
  ['pasa', 'passing', 'pass', 'verde', 'green'], ['orden', 'order'], ['dueno', 'owner'],
  ['confirm', 'confirmar', 'confirmacion', 'confirmation', 'reconfirmar'], ['script', 'guion'], ['producto', 'product'],
  ['codigo', 'code'], ['puerta', 'gate'], ['validador', 'validator'], ['memoria', 'memory'], ['leccion', 'lesson'],
  ['migracion', 'migration'], ['pagina', 'page'], ['usuario', 'user'], ['permiso', 'permission', 'autorizacion', 'authorization'],
  ['organizacion', 'organization', 'org'], ['membresia', 'membership'], ['sesion', 'session'], ['contexto', 'context'],
  ['ancho', 'width'], ['columna', 'column'], ['peticion', 'request', 'solicitud'], ['identidad', 'identity'],
  ['componente', 'component'], ['seguridad', 'security'], ['tenant', 'inquilino', 'institucion'], ['fuga', 'leak', 'filtra', 'filtrar'],
  ['conexion', 'connection'], ['verific', 'verify', 'verificar', 'verificacion', 'verification', 'comprobar'],
  ['auditoria', 'audit'], ['consulta', 'query'], ['tabla', 'table'], ['unico', 'unique', 'unicidad', 'uniqueness'],
  ['agregado', 'aggregate'], ['capacidad', 'capability', 'capabilities'], ['identificar', 'identify', 'identification', 'identificacion', 'reidentificacion'], ['umbral', 'threshold'], ['ruta', 'route'], ['pantalla', 'screen'],
  ['icono', 'icon', 'iconografia', 'iconography'], ['config', 'configuracion', 'configuration'], ['clave', 'key'],
  ['deny', 'denegar', 'deniega', 'rechaza'], ['running', 'corriendo'], ['commit', 'sha'],
];
const CANON = new Map(CONCEPTS.flatMap(([head, ...rest]) => [head, ...rest].map(w => [stem(w), stem(head)])));
export function tokens(text) {
  return String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .split(/[^a-z0-9]+/).filter(t => t.length > 1 && !STOP.has(t)).map(stem).map(t => CANON.get(t) ?? t);
}
// Peso de cada campo: lo que alguien escribió como pista (título, tags, síntomas,
// alias) pesa más que una palabra suelta del cuerpo.
const FIELDS = [['title', 3], ['tags', 3], ['symptoms', 3], ['aliases', 3], ['task', 2], ['component', 2], ['files', 1.5], ['body', 1]];
const K1 = 1.2;
const B = 0.75;

function textIndex(nodes) {
  const docs = new Map();
  const df = new Map();
  for (const n of nodes) {
    const tf = new Map();
    let len = 0;
    for (const [field, weight] of FIELDS) {
      for (const t of tokens(list(n[field]).join(' '))) { tf.set(t, (tf.get(t) ?? 0) + weight); len += weight; }
    }
    docs.set(n.id, { tf, len });
    for (const t of tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const avg = [...docs.values()].reduce((s, d) => s + d.len, 0) / Math.max(docs.size, 1);
  return { docs, df, avg };
}

const prior = n => (n.kind === 'run' ? 0.6 : n.memory === 'episodica' ? 0.8 : 1) * (n.confidence === 'HIGH' ? 1.1 : n.confidence === 'LOW' ? 0.9 : 1);
// Umbral de RECUERDO: una coincidencia DIRECTA debe cubrir al menos esta fracción
// de la información de la consulta. Calibrado el 2026-09-29 sólo con los splits
// original y v2 (la negativa más alta cubría 0.41). No hay umbral de puntuación
// absoluta: BM25 depende del tamaño de la memoria y la cobertura no.
export const MIN_COVERAGE = 0.45;
const SPREAD = 0.5;

// ─────────────────────────────────────────────────────────── recuperación
export function search(graph, query, { k = 5, historia = false } = {}) {
  const terms = [...new Set(tokens(query))];
  const wantedIds = [...new Set([...String(query).matchAll(/LEARN-\d{3,}/gi)].map(x => x[0].toUpperCase()))];
  const wantedIssues = [...new Set([...String(query).matchAll(/#(\d+)/g)].map(x => x[1]))];
  const index = (graph.textIndex ??= textIndex(graph.nodes));
  const N = graph.nodes.length;

  // 1. Semillas: coincidencia directa (BM25 por campos + identificadores exactos).
  // Cobertura ponderada por información: una pista que ningún nodo usa es la más
  // informativa de la consulta, y si no casa, lo encontrado es parecido, no recuerdo.
  const idf = t => Math.log(1 + (N - (index.df.get(t) ?? 0) + 0.5) / ((index.df.get(t) ?? 0) + 0.5));
  const information = terms.reduce((s, t) => s + idf(t), 0) || 1;
  const direct = new Map();
  for (const n of graph.nodes) {
    const doc = index.docs.get(n.id);
    let score = 0;
    let covered = 0;
    const hit = [];
    for (const t of terms) {
      const f = doc.tf.get(t);
      if (!f) continue;
      score += idf(t) * (f * (K1 + 1)) / (f + K1 * (1 - B + B * doc.len / index.avg));
      covered += idf(t);
      hit.push(t);
    }
    let exact = false;
    if (wantedIds.includes(n.id)) { score += 20; exact = true; }
    for (const i of wantedIssues) if (n.issues.includes(i)) { score += 8; exact = true; hit.push(`#${i}`); }
    if (score > 0) direct.set(n.id, { score: score * prior(n), hit, exact, coverage: covered / information });
  }

  const scores = new Map([...direct].map(([id, d]) => [id, d.score]));
  const via = new Map();
  const note = (id, v) => (via.get(id) ?? via.set(id, []).get(id)).push(v);

  // 2. Lo reemplazado no decide un plan nuevo: su activación pasa a quien lo
  //    reemplaza. Se toma el máximo, no la suma: dos versiones viejas del mismo
  //    hecho no son dos pruebas de que el nuevo sea relevante.
  const inherited = new Map();
  for (const [id, d] of direct) {
    if (graph.byId.get(id).status === 'ACTIVE') continue;
    for (const e of graph.adj.get(id) ?? []) {
      if (e.rel !== 'superseded_by') continue;
      inherited.set(e.to, Math.max(inherited.get(e.to) ?? 0, d.score));
      note(e.to, { from: id, rel: 'reemplaza a' });
    }
  }
  for (const [id, s] of inherited) scores.set(id, Math.max(scores.get(id) ?? 0, s));

  // 3. Expansión asociativa: un salto desde las mejores semillas activas. Sólo desde
  //    semillas con cobertura significativa: asociar desde una coincidencia ruidosa
  //    propaga el ruido, y dos semillas débiles enlazadas se inflan mutuamente.
  const seeds = [...direct].filter(([id, d]) => graph.byId.get(id).status === 'ACTIVE' && (d.exact || d.coverage >= MIN_COVERAGE / 2)).sort((a, b) => b[1].score - a[1].score).slice(0, 5);
  //    De cada semilla a cada destino cuenta UNA arista, la más fuerte: `related_to`
  //    y una mención en el cuerpo son la misma relación dicha dos veces, no dos
  //    pruebas (medido: el doble conteo subía un recibo por encima de LEARN-012).
  for (const [id, d] of seeds) {
    const best = new Map();
    for (const e of graph.adj.get(id) ?? []) {
      if (e.rel === 'superseded_by' || e.rel === 'supersedes') continue;
      const w = EDGE_WEIGHT[e.rel] ?? 0.3;
      if (!best.has(e.to) || w > best.get(e.to).w) best.set(e.to, { w, e });
    }
    for (const [to, { w, e }] of best) {
      scores.set(to, (scores.get(to) ?? 0) + d.score * w * SPREAD);
      note(to, { from: id, rel: e.rel, ...(e.via ? { por: e.via } : {}) });
    }
  }

  const ranked = [...scores]
    .map(([id, score]) => ({ node: graph.byId.get(id), score }))
    .filter(r => historia || r.node.status === 'ACTIVE')
    .sort((a, b) => b.score - a.score || a.node.id.localeCompare(b.node.id));

  const strong = [...direct].filter(([id, d]) => graph.byId.get(id).status === 'ACTIVE' || historia)
    .some(([, d]) => d.exact || d.coverage >= MIN_COVERAGE);
  const unknown = terms.filter(t => !index.df.has(t));
  const complete = graph.unreadable.length === 0;
  const estado = strong ? 'RECUERDO' : (!complete || direct.size > 0) ? 'NO_ENCUENTRO' : 'NO_RECUERDO';

  const results = (estado === 'RECUERDO' ? ranked : ranked.slice(0, 3)).slice(0, k).map(({ node, score }) => ({
    id: node.id, title: node.title, status: node.status, memory: node.memory, type: node.type, confidence: node.confidence,
    score: Number(score.toFixed(2)), coverage: Number((direct.get(node.id)?.coverage ?? 0).toFixed(2)),
    pistas: direct.get(node.id)?.hit ?? [], via: via.get(node.id) ?? [], path: node.file,
  }));
  return {
    estado, consulta: query, pistas: terms, leidos: graph.nodes.length, total: graph.total,
    ilegibles: graph.unreadable, desconocidas: unknown, results,
    sugerencias: suggestions(estado, graph, results, unknown, terms),
  };
}

function suggestions(estado, graph, results, unknown, terms) {
  if (estado === 'RECUERDO') return [];
  const out = [];
  if (graph.unreadable.length) out.push(`${graph.unreadable.length} nodo(s) ilegible(s): no se puede afirmar ausencia hasta arreglarlos (${graph.unreadable.map(u => u.file).join(', ')})`);
  if (results.length) {
    const vocab = [...new Set(results.flatMap(r => graph.byId.get(r.id).tags))].slice(0, 8);
    if (vocab.length) out.push(`vocabulario de lo más cercano: ${vocab.join(', ')}`);
  }
  if (unknown.length) out.push(`pistas que ningún nodo usa: ${unknown.join(', ')}`);
  const probe = (unknown[0] ?? terms[0] ?? '').replace(/'/g, '');
  if (probe) {
    out.push(`memoria borrada o sobrescrita: git log --all -S'${probe}' --oneline -- ${MEMORY}`);
    out.push(`fuera de esta memoria: grep -n -i '${probe}' gobernanza/LEDGER.md gobernanza/CONCILIACIONES.md CLAUDE.md`);
  }
  return out;
}

// ─────────────────────────────────────────────────────────── evaluación
export function evaluate(graph, golden, k = 3) {
  const per = [];
  for (const q of golden.queries) {
    const r = search(graph, q.text, { k: 10 });
    const ids = r.results.map(x => x.id);
    const rank = q.expected_lessons.length ? Math.min(...q.expected_lessons.map(e => { const i = ids.indexOf(e); return i < 0 ? Infinity : i + 1; })) : null;
    per.push({ id: q.id, split: q.split, negative: Boolean(q.negative), estado: r.estado, rank, top: ids.slice(0, k) });
  }
  const pos = per.filter(p => !p.negative);
  const neg = per.filter(p => p.negative);
  const hits = pos.filter(p => p.rank <= k).length;
  const bySplit = {};
  for (const p of pos) {
    const s = (bySplit[p.split] ??= { n: 0, hits: 0 });
    s.n++; if (p.rank <= k) s.hits++;
  }
  return {
    k, positivas: pos.length, negativas: neg.length,
    recall_at_k: pos.length ? hits / pos.length : null,
    mrr: pos.length ? pos.reduce((s, p) => s + (Number.isFinite(p.rank) ? 1 / p.rank : 0), 0) / pos.length : null,
    recuerdo_en_positivas: pos.filter(p => p.estado === 'RECUERDO').length,
    falso_recuerdo: neg.filter(p => p.estado === 'RECUERDO').length,
    por_split: bySplit, detalle: per,
  };
}

/** Un fallo de recuperación descubierto al trabajar se vuelve caso de regresión. */
export function recordMiss(root, text, expected, found) {
  const path = join(root, GOLDEN);
  const golden = JSON.parse(readFileSync(path, 'utf8'));
  const n = golden.queries.filter(q => q.split === 'fallo-registrado').length + 1;
  golden.queries.push({
    id: `F${String(n).padStart(3, '0')}`, text, expected_lessons: [expected], split: 'fallo-registrado',
    date: new Date().toISOString().slice(0, 10), observed: found.slice(0, 3),
  });
  writeFileSync(path, JSON.stringify(golden, null, 2) + '\n');
  return golden.queries.at(-1).id;
}

// ─────────────────────────────────────────────────────────── índice generado
/** Las lecciones solas (sin recibos): el catálogo y la salud hablan de conocimiento consolidado. */
function soloLecciones(graph) {
  const nodes = graph.nodes.filter(n => n.kind !== 'run');
  const ids = new Set(nodes.map(n => n.id));
  return { ...graph, nodes, edges: graph.edges.filter(e => ids.has(e.from) && ids.has(e.to)) };
}

export function renderIndex(fullGraph) {
  const runs = fullGraph.nodes.filter(n => n.kind === 'run');
  const graph = soloLecciones(fullGraph);
  const active = graph.nodes.filter(n => n.status === 'ACTIVE');
  const line = n => `- **${n.id}** — ${n.title}${n.status !== 'ACTIVE' ? ` _(${n.status})_` : ''}`;
  const group = (items, keyOf) => {
    const m = new Map();
    for (const n of items) for (const k of keyOf(n)) (m.get(k) ?? m.set(k, []).get(k)).push(n);
    return [...m].sort((a, b) => a[0].localeCompare(b[0]));
  };
  const out = [];
  out.push('# Índice — Memoria de agentes (GENERADO)', '');
  out.push('> **No se edita a mano.** Se genera desde el frontmatter de `lessons/LEARN-###.md` con', '> `pnpm memoria:indice`, y `pnpm check:memoria` falla si quedó desactualizado.', '> Para cambiar lo que dice, cambia la lección.', '');
  out.push('## Cómo recuperar', '');
  out.push('```bash', 'pnpm memoria buscar "<síntoma, error, archivo, #issue o concepto>"', '```', '');
  out.push('La respuesta es uno de tres estados, y no son intercambiables:', '');
  out.push('| Estado | Qué afirma | Qué hacer |', '|---|---|---|');
  out.push('| `RECUERDO` | Hay lecciones activas que coinciden. | Léelas y registra en el recibo si las aplicaste o por qué no. |');
  out.push('| `NO_ENCUENTRO` | No se puede afirmar ausencia: pistas débiles o nodos ilegibles. | Reformula con el vocabulario sugerido; busca en git lo borrado. |');
  out.push('| `NO_RECUERDO` | Se leyeron **todos** los nodos y ninguno comparte una pista. | Vale sólo para esta memoria: consulta LEDGER, gobernanza/ y el código. |');
  out.push('', `Nodos: **${graph.nodes.length}** (${active.length} activos) · aristas explícitas: **${graph.edges.filter(e => e.explicit).length / 2}**`, '');

  out.push('## Por tipo de memoria', '');
  for (const kind of MEMORY_KINDS) {
    const items = active.filter(n => n.memory === kind);
    if (!items.length) continue;
    out.push(`### ${kind} (${items.length})`, '', ...items.map(line), '');
  }

  out.push('## Por síntoma', '');
  const sym = group(active, n => n.symptoms);
  if (!sym.length) out.push('_Ninguna lección declara `symptoms:`._', '');
  for (const [s, items] of sym) out.push(`- «${s}» → ${items.map(n => n.id).join(', ')}`);
  out.push('');

  out.push('## Relaciones explícitas', '');
  const rels = graph.edges.filter(e => e.explicit && RELATIONS.includes(e.rel));
  if (!rels.length) out.push('_Ninguna._');
  for (const e of rels.sort((a, b) => a.from.localeCompare(b.from) || a.rel.localeCompare(b.rel))) out.push(`- ${e.from} —${e.rel}→ ${e.to}`);
  for (const n of graph.nodes) for (const t of n.relations.applies_to ?? []) out.push(`- ${n.id} —applies_to→ \`${t}\``);
  out.push('');

  out.push('## Por issue', '');
  for (const [i, items] of group(graph.nodes, n => n.issues).sort((a, b) => Number(a[0]) - Number(b[0]))) out.push(`- #${i} → ${items.map(n => n.id).join(', ')}`);
  out.push('');

  out.push('## Por tag', '');
  for (const [t, items] of group(active, n => n.tags)) out.push(`- \`${t}\` → ${items.map(n => n.id).join(', ')}`);
  out.push('');

  out.push('## Recibos de ejecución (memoria episódica)', '');
  out.push('_Se recuperan con `pnpm memoria buscar` igual que las lecciones, con menos peso: dicen qué se intentó y con qué veredicto._', '');
  for (const r of [...runs].sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.id.localeCompare(b.id))) out.push(`- \`${r.id}\` — ${r.title}`);
  out.push('');

  out.push('## Estado', '');
  for (const st of ['ACTIVE', 'SUPERSEDED', 'INVALIDATED']) {
    const items = graph.nodes.filter(n => n.status === st);
    out.push(`- **${st}** (${items.length}): ${items.map(n => n.id).join(', ') || '—'}`);
  }
  out.push('');
  return out.join('\n');
}

// ─────────────────────────────────────────────────────────── salud (olvido y consolidación)
function jaccard(a, b) {
  const x = new Set(a); const y = new Set(b);
  const inter = [...x].filter(t => y.has(t)).length;
  return inter / (x.size + y.size - inter || 1);
}

export function health(fullGraph, root = ROOT, { git = false } = {}) {
  const graph = { ...soloLecciones(fullGraph), unreadable: fullGraph.unreadable, problems: fullGraph.problems };
  const explicitDegree = id => graph.edges.filter(e => e.from === id && e.explicit).length;
  const usage = new Map();
  const runsDir = join(root, MEMORY, 'runs');
  if (existsSync(runsDir)) {
    for (const f of readdirSync(runsDir).filter(f => f.endsWith('.json'))) {
      let run;
      try { run = JSON.parse(readFileSync(join(runsDir, f), 'utf8')); } catch { continue; }
      for (const l of run.phases?.retrieve?.lessons_consulted ?? []) {
        const u = usage.get(l.id) ?? { consultada: 0, aplicada: 0 };
        u.consultada++; if (l.applied) u.aplicada++;
        usage.set(l.id, u);
      }
    }
  }
  const active = graph.nodes.filter(n => n.status === 'ACTIVE');
  const duplicates = [];
  for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) {
    const s = jaccard(tokens(active[i].title + ' ' + active[i].tags.join(' ')), tokens(active[j].title + ' ' + active[j].tags.join(' ')));
    if (s >= 0.34) duplicates.push({ a: active[i].id, b: active[j].id, similitud: Number(s.toFixed(2)) });
  }
  const overwritten = [];
  if (git) {
    // Historia COMPLETA (--all --full-history): un choque de IDs entre dos ramas
    // deja una versión sólo en la rama que perdió el merge, y la historia
    // simplificada de git no la muestra (así se perdió la LEARN-014 original).
    // Restaurada = alguna lección declara restored_from ese archivo y conserva ese título.
    const restored = new Set(graph.nodes.filter(n => n.restoredFrom).map(n => `${n.restoredFrom.split(':').pop()}|${n.title}`));
    const run = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    for (const n of graph.nodes) {
      let commits = [];
      try { commits = run('log', '--all', '--full-history', '--format=%h', '--', n.file).trim().split('\n').filter(Boolean); } catch { continue; }
      const now = tokens(n.title);
      for (const c of commits) {
        let title;
        try { title = parseFrontmatter(run('show', `${c}:${n.file}`))?.data.title; } catch { continue; } // borrado en ese commit
        if (!title || jaccard(tokens(title), now) >= 0.2) continue;
        if (!overwritten.some(o => o.id === n.id && o.original === title)) {
          overwritten.push({ id: n.id, original: title, actual: n.title, commit: c, restaurada: restored.has(`${n.file}|${title}`) });
        }
      }
    }
  }
  return {
    nodos: graph.nodes.length, activos: active.length, ilegibles: graph.unreadable, problemas: graph.problems,
    sin_relaciones_explicitas: active.filter(n => explicitDegree(n.id) === 0 && !(n.relations.applies_to ?? []).length).map(n => n.id),
    episodicas_activas: active.filter(n => n.memory === 'episodica').map(n => n.id),
    sin_memory_declarada: graph.nodes.filter(n => !n.memoryDeclared).map(n => n.id),
    posibles_duplicados: duplicates,
    nunca_consultadas_en_recibos: active.filter(n => !usage.has(n.id)).map(n => n.id),
    uso_en_recibos: Object.fromEntries([...usage].sort()),
    candidatas_a_skill: active.filter(n => n.memory === 'procedimental' && n.confidence === 'HIGH' && (usage.get(n.id)?.aplicada ?? 0) >= 2).map(n => n.id),
    ...(git ? { sobrescritas: overwritten } : {}),
  };
}

// ─────────────────────────────────────────────────────────── alta de nodos
/** El siguiente ID libre, contando también los que existieron en git: un ID no se reutiliza. */
export function nextId(root = ROOT) {
  const nums = readdirSync(join(root, MEMORY, 'lessons')).map(f => f.match(/^LEARN-(\d+)\.md$/)?.[1]).filter(Boolean).map(Number);
  try {
    const hist = execFileSync('git', ['log', '--all', '--name-only', '--format=', '--', `${MEMORY}/lessons`], { cwd: root, encoding: 'utf8' });
    for (const x of hist.matchAll(/LEARN-(\d+)\.md/g)) nums.push(Number(x[1]));
  } catch { /* sin git: sólo el árbol */ }
  return `LEARN-${String(Math.max(0, ...nums) + 1).padStart(3, '0')}`;
}

function newLesson(root, title) {
  const id = nextId(root);
  const date = new Date().toISOString().slice(0, 10);
  const file = join(root, MEMORY, 'lessons', `${id}.md`);
  const text = `---\nid: ${id}\ndate: ${date}\ntask: "TBD: tarea que la generó"\ncomponent: "TBD"\ntype: LESSON\nmemory: episodica\ntitle: ${JSON.stringify(title)}\nstatus: ACTIVE\nconfidence: LOW\ntags: []\nsymptoms: []\nreferences: []\nsupersedes: []\nrelations:\n  related_to: []\n---\n\n# ${title}\n\n## Observation\n\n## Evidence\n\n## Lesson\n\n## Rule\n\n## Confidence Justification\n\n## Invalidation Criteria\n`;
  writeFileSync(file, text, { flag: 'wx' }); // nunca pisa una lección existente
  return { id, file };
}

// ─────────────────────────────────────────────────────────── CLI
function printSearch(r) {
  const scope = `${r.leidos}/${r.total} nodos leídos`;
  const head = { RECUERDO: `RECUERDO — ${r.results.length} resultado(s)`, NO_ENCUENTRO: 'NO_ENCUENTRO — no puedo afirmar que no esté', NO_RECUERDO: 'NO_RECUERDO — ningún nodo comparte una pista' }[r.estado];
  console.log(`${head} · ${scope}`);
  console.log(`pistas: ${r.pistas.join(', ') || '(ninguna)'}`);
  r.results.forEach((x, i) => {
    console.log(`\n${String(i + 1).padStart(2)}. ${x.id}  [${x.memory} · ${x.type ?? '?'} · ${x.confidence ?? '?'}${x.status !== 'ACTIVE' ? ' · ' + x.status : ''}]  ${x.title}`);
    if (x.pistas.length) console.log(`    coincide: ${x.pistas.join(', ')} (cobertura ${x.coverage})`);
    for (const v of x.via.slice(0, 3)) console.log(`    vía ${v.from} (${v.rel}${v.por ? ` · ${v.por}` : ''})`);
    console.log(`    ${x.path}`);
  });
  if (r.estado === 'NO_RECUERDO') console.log('\nAlcance: sólo docs/agent-memory. No dice nada de LEDGER, gobernanza/ ni el código.');
  for (const s of r.sugerencias) console.log(`\n→ ${s}`);
}

function flag(args, name, fallback = null) {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args[i + 1];
}

export function main(argv = process.argv.slice(2), root = ROOT) {
  const [cmd, ...args] = argv;
  const json = args.includes('--json');
  const positional = args.filter((a, i) => !a.startsWith('--') && !['--k', '--esperaba'].includes(args[i - 1]));
  if (cmd === 'buscar') {
    const query = positional.join(' ');
    if (!query) { console.error('uso: memoria buscar "<pistas>"'); return 2; }
    const graph = loadMemory(root);
    const r = search(graph, query, { k: Number(flag(args, '--k', 5)), historia: args.includes('--historia') });
    const expected = flag(args, '--esperaba');
    if (json) console.log(JSON.stringify(r, null, 2)); else printSearch(r);
    if (expected) {
      const pos = r.results.findIndex(x => x.id === expected.toUpperCase());
      if (pos >= 0 && pos < 3) console.log(`\n${expected} ya aparece en la posición ${pos + 1}: no es un fallo de recuperación.`);
      else console.log(`\nFallo de recuperación registrado como ${recordMiss(root, query, expected.toUpperCase(), r.results.map(x => x.id))} en ${GOLDEN}. Añade a ${expected} los symptoms/aliases que faltaban y vuelve a evaluar.`);
    }
    return 0;
  }
  if (cmd === 'evaluar') {
    const graph = loadMemory(root);
    const golden = JSON.parse(readFileSync(join(root, GOLDEN), 'utf8'));
    const e = evaluate(graph, golden);
    if (json) { console.log(JSON.stringify(e, null, 2)); return 0; }
    console.log(`recall@${e.k}: ${e.recall_at_k.toFixed(2)} (${Math.round(e.recall_at_k * e.positivas)}/${e.positivas}) · MRR: ${e.mrr.toFixed(2)}`);
    console.log(`RECUERDO en positivas: ${e.recuerdo_en_positivas}/${e.positivas} · falso recuerdo en negativas: ${e.falso_recuerdo}/${e.negativas}`);
    for (const [s, v] of Object.entries(e.por_split)) console.log(`  ${s}: ${v.hits}/${v.n}`);
    for (const p of e.detalle) if (p.negative ? p.estado === 'RECUERDO' : !(p.rank <= e.k)) console.log(`  FALLA ${p.id} (${p.estado}) top: ${p.top.join(', ')}`);
    return 0;
  }
  if (cmd === 'indice') {
    const text = renderIndex(loadMemory(root));
    const path = join(root, MEMORY, 'INDEX.md');
    if (args.includes('--escribir')) { writeFileSync(path, text); console.log(`${MEMORY}/INDEX.md regenerado`); return 0; }
    if (args.includes('--comprobar')) {
      const current = existsSync(path) ? readFileSync(path, 'utf8').replace(/\r\n/g, '\n') : '';
      if (current === text) { console.log('INDEX.md al día'); return 0; }
      console.error('INDEX.md no coincide con las lecciones: pnpm memoria:indice'); return 1;
    }
    process.stdout.write(text);
    return 0;
  }
  if (cmd === 'salud') {
    const h = health(loadMemory(root), root, { git: args.includes('--git') });
    console.log(JSON.stringify(h, null, 2));
    return h.problemas.length || h.ilegibles.length ? 1 : 0;
  }
  if (cmd === 'nuevo') {
    const title = positional.join(' ');
    if (!title) { console.error('uso: memoria nuevo "<título>"'); return 2; }
    const { id, file } = newLesson(root, title);
    console.log(`${id} → ${file}`);
    return 0;
  }
  console.error('uso: memoria buscar|evaluar|indice|salud|nuevo (ver cabecera de scripts/memoria.mjs)');
  return 2;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main();
