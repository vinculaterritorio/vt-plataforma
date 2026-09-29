/** Controles de la memoria asociativa (scripts/memoria.mjs). Los nodos de las fixtures son sintéticos. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter, loadMemory, search, evaluate, renderIndex, recordMiss, nextId, main, tokens } from '../memoria.mjs';

const repository = fileURLToPath(new URL('../../', import.meta.url));

function lesson(id, { title, tags = [], status = 'ACTIVE', extra = '', body = 'Cuerpo.' }) {
  return `---\nid: ${id}\ndate: 2026-09-29\ntask: "tarea"\ncomponent: "x"\ntype: RULE\ntitle: "${title}"\nstatus: ${status}\nconfidence: HIGH\ntags:\n${tags.map(t => `  - ${t}`).join('\n') || '  []'}\n${extra}---\n\n# ${title}\n\n${body}\n`;
}

function store(t, lessons, golden = { queries: [] }) {
  const root = mkdtempSync(join(tmpdir(), 'vt-memoria-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'docs/agent-memory/lessons'), { recursive: true });
  mkdirSync(join(root, 'docs/agent-memory/golden'), { recursive: true });
  for (const [id, text] of Object.entries(lessons)) writeFileSync(join(root, `docs/agent-memory/lessons/${id}.md`), text);
  writeFileSync(join(root, 'docs/agent-memory/golden/retrieval-set.json'), JSON.stringify(golden));
  return root;
}

test('el frontmatter admite listas, listas en línea, un mapa de listas y CRLF', () => {
  const text = '---\r\nid: LEARN-001\r\ntitle: "A: b"\r\ntags:\r\n  - uno\r\n  - "dos"\r\nsupersedes: []\r\nfiles: [a.ts, b.ts]\r\nrelations:\r\n  related_to:\r\n    - LEARN-002\r\n  solved_by: [LEARN-003]\r\n---\r\ncuerpo\r\n';
  const { data, body } = parseFrontmatter(text);
  assert.equal(data.title, 'A: b');
  assert.deepEqual(data.tags, ['uno', 'dos']);
  assert.deepEqual(data.supersedes, []);
  assert.deepEqual(data.files, ['a.ts', 'b.ts']);
  assert.deepEqual(data.relations, { related_to: ['LEARN-002'], solved_by: ['LEARN-003'] });
  assert.equal(body.trim(), 'cuerpo');
});

test('RECUERDO cuando una lección activa coincide con las pistas', t => {
  const root = store(t, { 'LEARN-001': lesson('LEARN-001', { title: 'Healthcheck de PostgreSQL antes de las pruebas', tags: ['postgres', 'healthcheck'] }) });
  const r = search(loadMemory(root), 'healthcheck postgres');
  assert.equal(r.estado, 'RECUERDO');
  assert.equal(r.results[0].id, 'LEARN-001');
});

test('NO_RECUERDO sólo si se leyeron todos los nodos y ninguno comparte una pista', t => {
  const root = store(t, { 'LEARN-001': lesson('LEARN-001', { title: 'Breakpoint único de 768px', tags: ['responsive'] }) });
  const r = search(loadMemory(root), 'kubernetes ingress');
  assert.equal(r.estado, 'NO_RECUERDO');
  assert.equal(r.leidos, r.total);
  assert.deepEqual(r.results, []);
});

test('un nodo ilegible convierte la ausencia en NO_ENCUENTRO: no se puede afirmar que no esté', t => {
  const root = store(t, {
    'LEARN-001': lesson('LEARN-001', { title: 'Breakpoint único de 768px', tags: ['responsive'] }),
    'LEARN-002': 'sin frontmatter: aquí podía estar lo de kubernetes',
  });
  const r = search(loadMemory(root), 'kubernetes ingress');
  assert.equal(r.estado, 'NO_ENCUENTRO');
  assert.equal(r.ilegibles.length, 1);
  assert.match(r.sugerencias.join('\n'), /ilegible/);
});

test('una lección cuyo id no coincide con el archivo cuenta como ilegible, no se ignora', t => {
  const root = store(t, { 'LEARN-001': lesson('LEARN-009', { title: 'Otro' }) });
  assert.equal(loadMemory(root).unreadable.length, 1);
});

test('pistas débiles dan NO_ENCUENTRO con vocabulario sugerido y la búsqueda en git', t => {
  const root = store(t, { 'LEARN-001': lesson('LEARN-001', { title: 'Identidad del despliegue del API', tags: ['deploy', 'railway'], body: 'x '.repeat(200) }) });
  const r = search(loadMemory(root), 'despliegue de la base de datos de reportes trimestrales externos');
  assert.equal(r.estado, 'NO_ENCUENTRO');
  assert.match(r.sugerencias.join('\n'), /railway/);
  assert.match(r.sugerencias.join('\n'), /git log --all -S/);
});

test('expansión asociativa: se llega a la solución aunque la consulta no la nombre', t => {
  const root = store(t, {
    'LEARN-001': lesson('LEARN-001', { title: 'ECONNREFUSED al arrancar las pruebas de integración', tags: ['econnrefused'], extra: 'relations:\n  solved_by:\n    - LEARN-002\n' }),
    'LEARN-002': lesson('LEARN-002', { title: 'Esperar a pg_isready antes de migrar', tags: ['readiness'] }),
  });
  const r = search(loadMemory(root), 'ECONNREFUSED');
  const found = r.results.find(x => x.id === 'LEARN-002');
  assert.ok(found, 'la solución debe aparecer por la arista solved_by');
  assert.deepEqual(found.pistas, []);
  assert.equal(found.via[0].rel, 'solved_by');
});

test('lo reemplazado no se devuelve; su coincidencia lleva a quien lo reemplaza', t => {
  const root = store(t, {
    'LEARN-001': lesson('LEARN-001', { title: 'Rate limiting de Gemini pendiente', tags: ['gemini'], status: 'SUPERSEDED' }),
    'LEARN-002': lesson('LEARN-002', { title: 'Limitador integrado', tags: ['ia'], extra: 'supersedes:\n  - LEARN-001\n' }),
  });
  const graph = loadMemory(root);
  const r = search(graph, 'gemini');
  assert.deepEqual(r.results.map(x => x.id), ['LEARN-002']);
  assert.equal(r.results[0].via[0].rel, 'reemplaza a');
  assert.ok(search(graph, 'gemini', { historia: true }).results.some(x => x.id === 'LEARN-001'));
});

test('el grafo denuncia relaciones rotas y reemplazos incoherentes', t => {
  const root = store(t, {
    'LEARN-001': lesson('LEARN-001', { title: 'A', extra: 'relations:\n  related_to:\n    - LEARN-099\n  inventada:\n    - LEARN-002\n' }),
    'LEARN-002': lesson('LEARN-002', { title: 'B', extra: 'supersedes:\n  - LEARN-003\n' }),
    'LEARN-003': lesson('LEARN-003', { title: 'C' }),
    'LEARN-004': lesson('LEARN-004', { title: 'D', status: 'SUPERSEDED' }),
  });
  const problems = loadMemory(root).problems.join('\n');
  assert.match(problems, /LEARN-099, que no existe/);
  assert.match(problems, /relación desconocida «inventada»/);
  assert.match(problems, /LEARN-003 sigue ACTIVE/);
  assert.match(problems, /LEARN-004 está SUPERSEDED y ninguna lección la reemplaza/);
});

test('los conceptos unen español e inglés al indexar y al consultar', () => {
  assert.deepEqual(tokens('pruebas despliegue producción'), tokens('tests deployment production'));
});

test('--esperaba convierte un fallo de recuperación en caso de regresión', t => {
  const root = store(t, { 'LEARN-001': lesson('LEARN-001', { title: 'Breakpoint único', tags: ['responsive'] }) });
  const id = recordMiss(root, 'el menú aparece en tablet', 'LEARN-001', []);
  const golden = JSON.parse(readFileSync(join(root, 'docs/agent-memory/golden/retrieval-set.json'), 'utf8'));
  assert.equal(id, 'F001');
  assert.deepEqual(golden.queries[0].expected_lessons, ['LEARN-001']);
  assert.equal(golden.queries[0].split, 'fallo-registrado');
});

test('nuevo nunca pisa una lección existente y no reutiliza IDs', t => {
  const root = store(t, { 'LEARN-007': lesson('LEARN-007', { title: 'A' }) });
  assert.equal(nextId(root), 'LEARN-008');
  const log = console.log;
  console.log = () => {};
  try { assert.equal(main(['nuevo', 'Otra lección'], root), 0); } finally { console.log = log; }
  assert.match(readFileSync(join(root, 'docs/agent-memory/lessons/LEARN-008.md'), 'utf8'), /id: LEARN-008/);
  assert.equal(nextId(root), 'LEARN-009');
});

test('los recibos de ejecución se recuperan: un intento previo no queda en NO_ENCUENTRO', t => {
  const root = store(t, { 'LEARN-001': lesson('LEARN-001', { title: 'Breakpoint único', tags: ['responsive'] }) });
  mkdirSync(join(root, 'docs/agent-memory/runs'), { recursive: true });
  writeFileSync(join(root, 'docs/agent-memory/runs/2026-09-23-x.run.json'), JSON.stringify({
    id: 'run-x', task: 'Issue #71: el contrato OpenAPI cubre pocas rutas de Nest', verdict: 'INCONCLUSIVE',
    phases: { retrieve: { lessons_consulted: [{ id: 'LEARN-001', applied: false }] } },
  }));
  const r = search(loadMemory(root), 'contrato OpenAPI rutas Nest');
  assert.equal(r.estado, 'RECUERDO');
  assert.equal(r.results[0].id, 'run-x');
  assert.match(r.results[0].title, /INCONCLUSIVE/);
});

test('un recibo con JSON roto cuenta como ilegible, no se ignora', t => {
  const root = store(t, { 'LEARN-001': lesson('LEARN-001', { title: 'A' }) });
  mkdirSync(join(root, 'docs/agent-memory/runs'), { recursive: true });
  writeFileSync(join(root, 'docs/agent-memory/runs/roto.run.json'), '{ no es json');
  assert.equal(loadMemory(root).unreadable.length, 1);
});

// ───────────────────────────── sobre la memoria real del repositorio
const real = loadMemory(repository);

test('memoria real: todos los nodos se leen y el grafo no tiene relaciones rotas', () => {
  assert.deepEqual(real.unreadable, []);
  assert.deepEqual(real.problems, []);
});

test('memoria real: INDEX.md es el generado a partir de las lecciones', () => {
  const current = readFileSync(join(repository, 'docs/agent-memory/INDEX.md'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(current, renderIndex(real), 'INDEX.md desactualizado: pnpm memoria:indice');
});

test('memoria real: el golden set no retrocede y la memoria no inventa recuerdos', () => {
  const golden = JSON.parse(readFileSync(join(repository, 'docs/agent-memory/golden/retrieval-set.json'), 'utf8'));
  const e = evaluate(real, golden);
  // Pisos medidos el 2026-09-29 (ver golden.evaluation). Subirlos cuando mejore; bajarlos exige explicarlo.
  assert.ok(e.recall_at_k >= golden.evaluation.floors.recall_at_3, `recall@3 ${e.recall_at_k.toFixed(2)} < piso ${golden.evaluation.floors.recall_at_3}`);
  assert.ok(e.mrr >= golden.evaluation.floors.mrr, `MRR ${e.mrr.toFixed(2)} < piso ${golden.evaluation.floors.mrr}`);
  assert.equal(e.falso_recuerdo, 0, 'una consulta negativa respondió RECUERDO');
});
