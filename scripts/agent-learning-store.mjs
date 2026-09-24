// Contrato v2 de la memoria de aprendizaje (S-011): esquema, recibos, evidencia
// capturada, referencias y ledger. Lo consumen check-agent-learning.mjs (puerta),
// agent-learning.mjs (captura/recuperación) y scripts/pruebas/check-agent-learning.test.mjs.
// Sin dependencias: el subconjunto de JSON Schema que usa contracts.schema.json.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const MEMORY = 'docs/agent-memory';
const FAILED = new Set(['DISCARD', 'CRASH']);
const digest = value => createHash('sha256').update(value).digest('hex');
const lf = text => String(text).replace(/\r\n/g, '\n');
const typeOf = value => value === null ? 'null' : Array.isArray(value) ? 'array'
  : Number.isInteger(value) ? 'integer' : typeof value;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

// ─────────────────────────────────────────────────────────────── ledger
/** El ledger es append-only: el texto sellado debe seguir intacto como prefijo. */
export function ledgerPrefix(previous, current) {
  return lf(current).startsWith(lf(previous))
    ? []
    : ['ledger: el historial sellado se modificó, borró o reemplazó; las rectificaciones se agregan (CORRECTS/SUPERSEDES)'];
}

// ─────────────────────────────────────────────────────────────── esquema
export function validateSchema(value, schema, root = schema, path = '$') {
  if (schema.$ref) {
    const target = schema.$ref.replace(/^#\//, '').split('/').reduce((node, key) => node?.[key], root);
    if (!target) return [`${path}: $ref sin resolver ${schema.$ref}`];
    return validateSchema(value, target, root, path);
  }
  if (schema.anyOf) {
    return schema.anyOf.some(option => validateSchema(value, option, root, path).length === 0)
      ? [] : [`${path}: no cumple ninguna alternativa`];
  }
  const errors = [];
  const actual = typeOf(value);
  if (schema.type) {
    const ok = schema.type === actual || (schema.type === 'number' && actual === 'integer');
    if (!ok) return [`${path}: se esperaba ${schema.type}, hay ${actual}`];
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: «${value}» no está en ${schema.enum.join('|')}`);
  if (actual === 'string') {
    if (schema.minLength && value.length < schema.minLength) errors.push(`${path}: vacío`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${path}: no cumple ${schema.pattern}`);
    if (schema.format === 'date-time' && !ISO.test(value)) errors.push(`${path}: fecha-hora no ISO 8601`);
    if (schema.format === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) errors.push(`${path}: fecha no ISO 8601`);
  }
  if (actual === 'array') {
    if (schema.minItems && value.length < schema.minItems) errors.push(`${path}: requiere ${schema.minItems} elemento(s)`);
    if (schema.uniqueItems && new Set(value.map(v => JSON.stringify(v))).size !== value.length) errors.push(`${path}: elementos repetidos`);
    if (schema.items) value.forEach((item, i) => errors.push(...validateSchema(item, schema.items, root, `${path}[${i}]`)));
  }
  if (actual === 'object') {
    for (const key of schema.required ?? []) if (!(key in value)) errors.push(`${path}: falta ${key}`);
    for (const [key, item] of Object.entries(value)) {
      const rule = schema.properties?.[key];
      if (rule) errors.push(...validateSchema(item, rule, root, `${path}.${key}`));
      else if (schema.additionalProperties === false) errors.push(`${path}: campo no declarado ${key}`);
      else if (typeof schema.additionalProperties === 'object') errors.push(...validateSchema(item, schema.additionalProperties, root, `${path}.${key}`));
    }
  }
  return errors;
}

// ─────────────────────────────────────────────────────────────── recuperación
const words = lesson => [
  lesson.id, lesson.component, lesson.lesson, lesson.rule, lesson.observation,
  ...(lesson.symptoms ?? []), ...(lesson.technology ?? []), ...(lesson.files ?? []), ...(lesson.tags ?? []),
  ...(lesson.references ?? []).map(ref => ref.target),
].filter(Boolean).map(text => String(text).toLowerCase());

/** Sólo conocimiento ACTIVE: lo SUPERSEDED o INVALIDATED no debe decidir un plan nuevo. */
export function searchLessons(lessons, query) {
  const needle = String(query).trim().toLowerCase().replace(/^#/, '');
  if (!needle) return [];
  return lessons.filter(lesson => lesson.status === 'ACTIVE' && words(lesson).some(w => w.includes(needle)));
}

export function buildIndex(lessons) {
  const rank = { ACTIVE: 0, SUPERSEDED: 1, INVALIDATED: 2 };
  return [...lessons]
    .sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3) || a.id.localeCompare(b.id))
    .map(({ id, status, component, symptoms = [], technology = [], files = [], tags = [] }) => ({ id, status, component, symptoms, technology, files, tags }));
}

const norm = text => String(text ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
/** Intentos previos FALLIDOS del mismo enfoque sobre el mismo problema. El éxito no bloquea. */
export function findPreviousAttempts(previous, candidate) {
  const files = new Set(candidate.files ?? []);
  return previous.filter(attempt =>
    attempt.task_id !== candidate.task_id
    && FAILED.has(attempt.verdict)
    && (!candidate.timestamp || !attempt.timestamp || attempt.timestamp < candidate.timestamp)
    && norm(attempt.approach) === norm(candidate.approach)
    && (norm(attempt.component) === norm(candidate.component)
      || (attempt.files ?? []).some(f => files.has(f))
      || (attempt.issue && String(attempt.issue) === String(candidate.issue))));
}

// ─────────────────────────────────────────────────────────────── almacén
function readJsonDir(root, folder, { skip = () => false } = {}) {
  const dir = join(root, MEMORY, folder);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(f => f.endsWith('.json') && !skip(f)).sort().map(file => {
    const path = `${MEMORY}/${folder}/${file}`;
    try { return { file, path, data: JSON.parse(readFileSync(join(root, path), 'utf8')) }; }
    catch (error) { return { file, path, error: `${path}: JSON inválido — ${error.message}` }; }
  });
}

const gitOk = (root, args) => {
  try { execFileSync('git', args, { cwd: root, stdio: 'ignore', windowsHide: true }); return true; }
  catch { return false; }
};
const gitShow = (root, spec) => execFileSync('git', ['show', spec], { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
const exists = (root, path) => !!path && existsSync(join(root, path));
const lessonExists = (root, id) => exists(root, `${MEMORY}/lessons/${id}.json`) || exists(root, `${MEMORY}/lessons/${id}.md`);

/** Sin `remote`, una afirmación con `expected` sobre GitHub no se certifica: falla. */
const offline = () => { throw Error('sin acceso al estado autoritativo de GitHub'); };

function checkReference(root, ref, where, remote) {
  const { kind, target, expected, contains } = ref;
  const fail = why => [`${where}: referencia ${kind}:${target} ${why}`];
  switch (kind) {
    case 'file': case 'test':
      if (!exists(root, target)) return fail('no existe');
      if (contains && !readFileSync(join(root, target), 'utf8').includes(contains)) return fail(`no contiene «${contains}»`);
      return [];
    case 'lesson': return lessonExists(root, target) ? [] : fail('no existe');
    case 'run': return exists(root, `${MEMORY}/runs/${target}.json`) ? [] : fail('no existe');
    case 'experiment': return exists(root, `${MEMORY}/experiments/${target}.json`) ? [] : fail('no existe');
    case 'evidence': return exists(root, `${MEMORY}/evidence/${target}.json`) ? [] : fail('no existe');
    case 'commit': return gitOk(root, ['cat-file', '-e', `${target}^{commit}`]) ? [] : fail('no está en el repositorio');
    case 'branch': return gitOk(root, ['rev-parse', '--verify', '--quiet', target]) ? [] : fail('no existe');
    case 'decision': {
      const sources = ['gobernanza/PREGUNTAS_ABIERTAS.md', 'gobernanza/LEDGER.md', 'docs/adr'].filter(p => exists(root, p));
      const hit = sources.some(p => gitOk(root, ['grep', '--no-index', '-q', '-F', target, '--', p]));
      return hit ? [] : fail('no aparece en PREGUNTAS_ABIERTAS, LEDGER ni ADR');
    }
    case 'issue': case 'pr': {
      if (!expected) return [];
      let state;
      try { state = remote(ref); } catch (error) { return fail(`no verificable (${error.message}); no certifica nada`); }
      const merged = state?.state === 'MERGED' || !!state?.mergedAt;
      const actual = kind === 'pr' && merged ? 'MERGED' : state?.state;
      return actual === expected ? [] : fail(`afirma ${expected}, GitHub dice ${actual ?? 'desconocido'}`);
    }
    default: return fail('de tipo desconocido');
  }
}

function checkEvidence(root, record, schema) {
  const where = `${MEMORY}/evidence/${record.file}`;
  const errors = validateSchema(record.data, schema.$defs.evidence, schema).map(e => `${where}: ${e}`);
  if (errors.length) return errors;
  const ev = record.data;
  if (`${ev.id}.json` !== record.file) errors.push(`${where}: id ${ev.id} no coincide con el archivo`);
  if (ev.exit_code !== ev.expected_exit) errors.push(`${where}: salió ${ev.exit_code}, se esperaba ${ev.expected_exit}`);
  if (ev.finished_at < ev.started_at) errors.push(`${where}: termina antes de empezar`);
  if (!exists(root, ev.output)) errors.push(`${where}: falta la salida ${ev.output}`);
  else if (digest(readFileSync(join(root, ev.output))) !== ev.output_sha256) errors.push(`${where}: la salida capturada cambió después de ejecutarse`);
  for (const input of ev.inputs) {
    if (!exists(root, input.path)) errors.push(`${where}: la entrada ${input.path} ya no existe`);
    else if (digest(readFileSync(join(root, input.path))) !== input.sha256) errors.push(`${where}: la entrada ${input.path} cambió; la evidencia ya no la describe`);
  }
  return errors;
}

function checkLedger(root) {
  const lockPath = `${MEMORY}/ledger-lock.json`;
  if (!exists(root, lockPath)) return [`${lockPath}: falta el sello del ledger`];
  let lock;
  try { lock = JSON.parse(readFileSync(join(root, lockPath), 'utf8')); } catch (e) { return [`${lockPath}: JSON inválido — ${e.message}`]; }
  let sealed;
  try { sealed = gitShow(root, `${lock.commit}:${lock.path}`); } catch { return [`${lockPath}: ${lock.path} no existe en ${lock.commit}`]; }
  if (digest(sealed) !== lock.sha256) return [`${lockPath}: la huella no corresponde a ${lock.path}@${lock.commit}`];
  if (!exists(root, lock.path)) return [`${lock.path}: el ledger desapareció`];
  return ledgerPrefix(sealed, readFileSync(join(root, lock.path), 'utf8'));
}

function supersedeCycles(lessons) {
  const edges = new Map(lessons.map(l => [l.id, l.supersedes ?? []]));
  const errors = [];
  const visit = (id, trail) => {
    if (trail.includes(id)) { errors.push(`supersedes cíclico: ${[...trail, id].join(' → ')}`); return; }
    for (const next of edges.get(id) ?? []) visit(next, [...trail, id]);
  };
  for (const id of edges.keys()) visit(id, []);
  return [...new Set(errors)];
}

/**
 * Valida el almacén v2 entero. Devuelve { errors }. Los recibos heredados
 * (`*.run.json`) son del formato v1 y los juzga check-agent-learning.mjs.
 */
export function validateStore(root, { remote = offline } = {}) {
  const errors = [];
  const schemaPath = join(root, MEMORY, 'contracts.schema.json');
  if (!existsSync(schemaPath)) return { errors: [`${MEMORY}/contracts.schema.json: falta el contrato`] };
  const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
  const defs = schema.$defs;
  const collect = (records, def) => records.filter(r => {
    if (r.error) { errors.push(r.error); return false; }
    const found = validateSchema(r.data, defs[def], schema).map(e => `${r.path}: ${e}`);
    errors.push(...found);
    return found.length === 0;
  }).map(r => r.data);

  errors.push(...checkLedger(root));

  const lessonRecords = readJsonDir(root, 'lessons');
  const lessons = collect(lessonRecords, 'lesson');
  for (const r of lessonRecords) if (r.data && r.data.id && `${r.data.id}.json` !== r.file) errors.push(`${r.path}: id ${r.data.id} no coincide con el archivo`);
  errors.push(...supersedeCycles(lessons));
  for (const l of lessons) {
    for (const id of [...(l.supersedes ?? []), ...(l.contradicts ?? [])]) if (!lessonExists(root, id)) errors.push(`${MEMORY}/lessons/${l.id}.json: cita ${id}, que no existe`);
    if (l.status === 'INVALIDATED' && !l.invalidation_reason) errors.push(`${MEMORY}/lessons/${l.id}.json: INVALIDATED sin invalidation_reason`);
    for (const ref of [...l.evidence, ...l.references]) errors.push(...checkReference(root, ref, `${MEMORY}/lessons/${l.id}.json`, remote));
  }

  const indexPath = join(root, MEMORY, 'index.json');
  if (existsSync(indexPath)) {
    try {
      const index = JSON.parse(readFileSync(indexPath, 'utf8'));
      if (!Array.isArray(index)) errors.push(`${MEMORY}/index.json: debe ser un arreglo`);
      else for (const entry of index) if (!lessonExists(root, entry?.id ?? entry)) errors.push(`${MEMORY}/index.json: indexa ${entry?.id ?? entry}, que no existe`);
    } catch (e) { errors.push(`${MEMORY}/index.json: JSON inválido — ${e.message}`); }
  }

  const evidenceRecords = readJsonDir(root, 'evidence');
  const evidence = new Map();
  for (const r of evidenceRecords) {
    if (r.error) { errors.push(r.error); continue; }
    const found = checkEvidence(root, r, schema);
    errors.push(...found);
    evidence.set(r.data.id, found.length === 0);
  }

  const experiments = new Map(collect(readJsonDir(root, 'experiments'), 'experiment').map(x => [x.experiment_id, x]));
  for (const x of experiments.values()) {
    if (x.comparison === 'COMPARABLE' && (x.baseline.metric !== x.result.metric || x.baseline.unit !== x.result.unit))
      errors.push(`${MEMORY}/experiments/${x.experiment_id}.json: COMPARABLE con métricas distintas`);
    if (JSON.stringify(x.baseline.conditions) !== JSON.stringify(x.result.conditions) && !x.conditions_change_reason)
      errors.push(`${MEMORY}/experiments/${x.experiment_id}.json: cambian las condiciones sin conditions_change_reason`);
  }

  const retrievals = new Map(collect(readJsonDir(root, 'retrievals'), 'retrieval').map(r => [r.task_id, r]));
  const runRecords = readJsonDir(root, 'runs', { skip: f => f.endsWith('.run.json') });
  const runs = collect(runRecords, 'run');
  const attempts = runs.map(run => ({ ...retrievals.get(run.retrieval), task_id: run.task_id, verdict: run.verdict, timestamp: run.timestamp, issue: run.issue }));

  for (const run of runs) {
    const where = `${MEMORY}/runs/${run.task_id}.json`;
    const err = why => errors.push(`${where}: ${why}`);
    if (run.commit && !gitOk(root, ['cat-file', '-e', `${run.commit}^{commit}`])) err(`commit ${run.commit} no está en el repositorio`);

    const retrieval = retrievals.get(run.retrieval);
    if (!retrieval) err(`recuperación ${run.retrieval} no existe`);
    else {
      if (retrieval.task_id !== run.task_id) err('la recuperación es de otra tarea');
      if (!(retrieval.timestamp < run.planned_at)) err('la recuperación no precede al plan');
      if (!retrieval.retrieved_lessons.length && !retrieval.no_matches_reason) err('recuperación vacía sin no_matches_reason');
      const failed = findPreviousAttempts(attempts, { ...retrieval, issue: run.issue, timestamp: run.timestamp });
      for (const prior of failed) if (!run.retries.some(r => r.task_id === prior.task_id))
        err(`repite el enfoque que falló en ${prior.task_id} sin evidencia ni hipótesis nueva (retries)`);
    }
    if (run.planned_at > run.started_at) err('empieza a ejecutar antes de planificar');

    for (const id of run.retrieved_lessons) if (!lessonExists(root, id)) err(`lección recuperada ${id} no existe`);
    const decided = new Set([...run.applied_lessons, ...run.ignored_lessons].map(x => x.id));
    for (const id of run.retrieved_lessons) if (!decided.has(id)) err(`lección ${id} recuperada sin aplicar ni descartar con motivo`);
    for (const id of run.new_lessons) if (!lessonExists(root, id)) err(`lección nueva ${id} no existe`);
    if (!run.new_lessons.length && !run.learning_exclusion_reason) err('fase LEARN omitida: sin new_lessons ni learning_exclusion_reason');

    const validations = new Map(run.validation.map(v => [v.id, v]));
    for (const v of run.validation) {
      errors.push(...checkReference(root, v.test, `${where} ${v.id}`, remote));
      if (evidence.get(v.evidence) !== true) err(`${v.id} cita evidencia ${v.evidence} ausente o no ejecutada con éxito`);
    }
    for (const c of run.criteria) {
      for (const ref of c.implementation) errors.push(...checkReference(root, ref, `${where} ${c.id}`, remote));
      for (const id of c.validation_ids) if (!validations.has(id)) err(`${c.id} cita validación ${id} inexistente`);
      if (c.status === 'PASS' && !c.validation_ids.length) err(`${c.id} PASS sin validación`);
    }
    if (run.status === 'VERIFIED_DONE') {
      if (!run.criteria.length) err('VERIFIED_DONE sin criterios');
      for (const c of run.criteria) if (c.status !== 'PASS') err(`VERIFIED_DONE con ${c.id} en ${c.status}`);
      for (const c of run.criteria) for (const id of c.validation_ids)
        if (evidence.get(validations.get(id)?.evidence) !== true) err(`VERIFIED_DONE: ${c.id} sin evidencia ejecutada`);
    }
    for (const id of run.experiments) if (!experiments.has(id)) err(`experimento ${id} no existe`);
    for (const ref of [...run.baseline.references, ...run.references, ...run.retrieved_issues, ...run.retrieved_decisions])
      errors.push(...checkReference(root, ref, where, remote));
  }
  return { errors };
}
