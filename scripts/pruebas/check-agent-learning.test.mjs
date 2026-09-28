/** Negative controls for the learning gate; fixtures are synthetic, never production evidence. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ledgerPrefix, validateSchema, validateStore, searchLessons, findPreviousAttempts } from '../check-agent-learning.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const repository = fileURLToPath(new URL('../../', import.meta.url));
const hash = text => createHash('sha256').update(text).digest('hex');
const stamp = minute => `2026-09-23T10:${String(minute).padStart(2, '0')}:00Z`;
const fileRef = { kind: 'file', target: 'subject.mjs' };

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'vt-learning-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const put = (path, value) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`);
  };
  const memory = (path, value) => put(`docs/agent-memory/${path}`, value);
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
  git('init', '--quiet');
  git('config', 'user.name', 'Learning fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  put('gobernanza/LEDGER.md', '# Ledger\n\n## L-001\nEvidence preserved.\n');
  put('subject.mjs', 'export const value = 1;\n');
  put('subject.test.mjs', "import assert from 'node:assert/strict';\nassert.equal(1, 1);\n");
  put('AGENTS.md', 'Read docs/agent-memory/README.md.');
  put('CLAUDE.md', 'Read docs/agent-memory/README.md.');
  memory('README.md', 'Read index.json. Retrieve before planning; persist learning; VERIFIED_DONE needs evidence.');
  for (const folder of ['lessons', 'runs', 'retrievals', 'evidence', 'experiments']) mkdirSync(join(root, 'docs/agent-memory', folder), { recursive: true });
  copyFileSync(join(repository, 'docs/agent-memory/contracts.schema.json'), join(root, 'docs/agent-memory/contracts.schema.json'));
  git('add', '.'); git('commit', '--quiet', '-m', 'Fixture baseline');
  const commit = git('rev-parse', 'HEAD');
  memory('ledger-lock.json', { commit, path: 'gobernanza/LEDGER.md', sha256: hash(readFileSync(join(root, 'gobernanza/LEDGER.md'))) });
  memory('index.json', []);
  const retrieval = {
    task_id: 'TASK-A', timestamp: stamp(0), query: 'fixture behavior', component: 'fixture', symptom: 'incorrect value', approach: 'assert value', tags: ['fixture'], files: ['subject.mjs'],
    retrieved_lessons: [], lesson_snapshots: [], retrieved_issues: [], retrieved_decisions: [], previous_attempts: [], no_matches_reason: 'New isolated fixture has no prior lessons.',
  };
  memory('retrievals/TASK-A.json', retrieval);
  const output = execFileSync(process.execPath, ['subject.test.mjs'], { cwd: root, encoding: 'utf8' });
  memory('evidence/EVID-A.log', output);
  const evidence = {
    id: 'EVID-A', task_id: 'TASK-A', claim: 'Fixture test executes', command: [process.execPath, 'subject.test.mjs'], cwd: '.',
    started_at: stamp(3), finished_at: stamp(4), exit_code: 0, expected_exit: 0,
    inputs: ['subject.mjs', 'subject.test.mjs'].map(path => ({ path, sha256: hash(readFileSync(join(root, path))) })),
    output: 'docs/agent-memory/evidence/EVID-A.log', output_sha256: hash(output), node: process.version, platform: process.platform, kind: 'EXECUTED',
  };
  memory('evidence/EVID-A.json', evidence);
  const run = {
    task_id: 'TASK-A', timestamp: stamp(5), scope: ['subject.mjs'], baseline: { summary: 'Fixture baseline', references: [fileRef] }, retrieval: 'TASK-A',
    retrieved_lessons: [], retrieved_issues: [], retrieved_decisions: [], applied_lessons: [], ignored_lessons: [], hypothesis: 'The subject can be verified.',
    planned_at: stamp(1), plan: ['Run isolated test'], started_at: stamp(2), changes: ['subject.mjs'],
    validation: [{ id: 'V-A', claim: 'Fixture test executes', test: { kind: 'test', target: 'subject.test.mjs' }, observable_failure: 'Nonzero process exit', evidence: 'EVID-A' }],
    criteria: [{ id: 'AC-A', requirement: 'Fixture test executes', implementation: [fileRef], validation_ids: ['V-A'], status: 'PASS' }],
    result: 'The fixture command exited zero.', verdict: 'KEEP', status: 'VERIFIED_DONE', new_lessons: [], learning_exclusion_reason: 'Synthetic plumbing fixture; no product knowledge.',
    commit, issue: null, pr: null, references: [], experiments: [], retries: [], checkpoints: [],
  };
  memory('runs/TASK-A.json', run);
  const remote = ref => ref.kind === 'pr' ? { state: 'MERGED', mergedAt: stamp(5), mergeCommit: { oid: commit } } : { state: 'CLOSED' };
  return { root, put, memory, git, commit, run, retrieval, evidence, remote };
}

function checkedFixture(t) {
  const f = fixture(t);
  assert.deepEqual(validateStore(f.root, { remote: f.remote }).errors, [], 'negative test must start from a valid store');
  return f;
}

test('ledger accepts an unchanged historical prefix and a new correction entry', () => {
  const previous = '# Ledger\n\n## L-001\nOriginal evidence.\n';
  assert.deepEqual(ledgerPrefix(previous, previous), []);
  assert.deepEqual(ledgerPrefix(previous, `${previous}\n## L-002\nCORRECTS L-001: new evidence.\n`), []);
});

for (const [name, current] of [
  ['modification', '# Ledger\n\n## L-001\nDifferent evidence.\n'],
  ['deletion', '# Ledger\n'],
  ['replacement', '# Ledger\n\n## L-002\nSummary replaces history.\n'],
]) {
  test(`ledger rejects historical ${name}`, () => {
    assert.ok(ledgerPrefix('# Ledger\n\n## L-001\nOriginal evidence.\n', current).length > 0);
  });
}

test('schema rejects absent required fields, invalid enum and wrong types', () => {
  const schema = { type: 'object', required: ['id', 'verdict', 'refs'], properties: {
    id: { type: 'string', minLength: 1 },
    verdict: { type: 'string', enum: ['KEEP', 'DISCARD', 'CRASH', 'PARTIAL', 'INCONCLUSIVE'] },
    refs: { type: 'array', items: { type: 'string' } },
  } };
  assert.deepEqual(validateSchema({ id: 'test', verdict: 'KEEP', refs: [] }, schema), []);
  for (const value of [{ verdict: 'KEEP', refs: [] }, { id: 'test', verdict: 'DONE', refs: [] }, { id: 'test', verdict: 'KEEP', refs: 'not-an-array' }]) {
    assert.ok(validateSchema(value, schema).length > 0, JSON.stringify(value));
  }
});

test('complete receipt with a genuinely executed fixture command validates', t => {
  checkedFixture(t);
});

const badRuns = [
  ['nonexistent commit', f => { f.run.commit = '0123456789012345678901234567890123456789'; }],
  ['criterion without evidence', f => { f.run.criteria[0].validation_ids = []; }],
  ['nonexistent cited test', f => { f.run.validation[0].test.target = 'missing.test.mjs'; }],
  ['VERIFIED_DONE without criteria', f => { f.run.criteria = []; }],
  ['VERIFIED_DONE without executed validation', f => { f.run.validation[0].evidence = 'EVID-NOT-EXECUTED'; }],
  ['omitted LEARN phase', f => { delete f.run.learning_exclusion_reason; }],
  ['retrieval after plan', f => { f.retrieval.timestamp = stamp(2); f.memory('retrievals/TASK-A.json', f.retrieval); }],
  ['unknown verdict', f => { f.run.verdict = 'DONE'; }],
  ['broken file reference', f => { f.run.references = [{ kind: 'file', target: 'missing.mjs' }]; }],
  ['broken lesson reference', f => { f.run.references = [{ kind: 'lesson', target: 'LEARN-999' }]; }],
  ['broken experiment reference', f => { f.run.experiments = ['EXP-MISSING']; }],
];
for (const [name, mutate] of badRuns) {
  test(`false DONE / reference control: ${name}`, t => {
    const f = checkedFixture(t);
    mutate(f); f.memory('runs/TASK-A.json', f.run);
    assert.ok(validateStore(f.root, { remote: f.remote }).errors.length > 0, name);
  });
}

test('a claim that a PR merged is rejected when authoritative PR is OPEN', t => {
  const f = checkedFixture(t);
  f.run.references = [{ kind: 'pr', target: '207', expected: 'MERGED' }];
  f.memory('runs/TASK-A.json', f.run);
  assert.ok(validateStore(f.root, { remote: () => ({ state: 'OPEN', mergedAt: null, mergeCommit: null }) }).errors.length > 0);
});

test('local CLOSED issue contradicting remote OPEN is rejected', t => {
  const f = checkedFixture(t);
  f.run.references = [{ kind: 'issue', target: '202', expected: 'CLOSED' }];
  f.memory('runs/TASK-A.json', f.run);
  assert.ok(validateStore(f.root, { remote: () => ({ state: 'OPEN' }) }).errors.length > 0);
});

test('remote reference lookup failure cannot silently certify DONE', t => {
  const f = checkedFixture(t);
  f.run.references = [{ kind: 'issue', target: '999999', expected: 'CLOSED' }];
  f.memory('runs/TASK-A.json', f.run);
  assert.ok(validateStore(f.root, { remote: () => { throw new Error('not found'); } }).errors.length > 0);
});

test('changed evidence output and changed inputs are detected', t => {
  const f = checkedFixture(t);
  f.memory('evidence/EVID-A.log', 'invented green result');
  assert.ok(validateStore(f.root, { remote: f.remote }).errors.length > 0);
  f.memory('evidence/EVID-A.log', '');
  f.put('subject.mjs', 'export const value = 2;\n');
  assert.ok(validateStore(f.root, { remote: f.remote }).errors.length > 0);
});

test('store detects historical ledger rewrites independently of receipt schema', t => {
  const f = checkedFixture(t);
  f.put('gobernanza/LEDGER.md', '# Ledger\n\n## L-001\nRewritten evidence.\n');
  assert.ok(validateStore(f.root, { remote: f.remote }).errors.length > 0);
});

test('retrieval favors ACTIVE knowledge and finds component, symptom, technology and file', () => {
  const base = { id: 'LEARN-001', status: 'ACTIVE', component: 'purge', symptoms: ['excess deleted'], technology: ['PostgreSQL'], files: ['src/purge.mjs'], tags: ['RLS'], references: [{ kind: 'issue', target: '164' }], type: 'LESSON' };
  const lessons = [base, { ...base, id: 'LEARN-002', status: 'SUPERSEDED' }, { ...base, id: 'LEARN-003', status: 'INVALIDATED' }];
  for (const query of ['purge', 'excess deleted', 'PostgreSQL', 'src/purge.mjs', 'RLS', '164']) {
    assert.deepEqual(searchLessons(lessons, query).map(item => item.id), ['LEARN-001'], query);
  }
});

test('anti-repetition detects failed prior approach without treating success as failure', () => {
  const candidate = { task_id: 'TASK-B', timestamp: stamp(8), component: 'purge', symptom: 'excess deleted', approach: 'ctid limit', tags: ['RLS'], files: ['src/purge.mjs'], issue: '164' };
  const previous = { ...candidate, task_id: 'TASK-A', timestamp: stamp(1), verdict: 'DISCARD' };
  assert.equal(findPreviousAttempts([previous], candidate).length, 1);
  assert.equal(findPreviousAttempts([{ ...previous, verdict: 'CRASH' }], candidate).length, 1);
  assert.equal(findPreviousAttempts([{ ...previous, verdict: 'KEEP' }], candidate).length, 0);
  assert.equal(findPreviousAttempts([{ ...previous, approach: 'bounded primary-key CTE' }], candidate).length, 0);
});

// #232 (R27-P0-01): la puerta ejecutada como proceso —no sólo sus funciones—
// sale ≠ 0 cuando una lección rompe el esquema. Árbol aislado con copia de los
// dos guiones; el control positivo demuestra que el rojo lo causa la mutación.
function gateTree(t, frontmatter) {
  const root = mkdtempSync(join(tmpdir(), 'vt-learning-gate-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'scripts'), { recursive: true });
  for (const name of ['check-agent-learning.mjs', 'agent-learning-store.mjs']) copyFileSync(join(repository, 'scripts', name), join(root, 'scripts', name));
  mkdirSync(join(root, 'docs/agent-memory/lessons'), { recursive: true });
  writeFileSync(join(root, 'docs/agent-memory/lessons/LEARN-001.md'), `---\n${frontmatter}\n---\n\n# Lección de prueba\n`);
  try {
    execFileSync(process.execPath, [join(root, 'scripts/check-agent-learning.mjs')], { cwd: root, encoding: 'utf8', stdio: 'pipe' });
    return 0;
  } catch (error) {
    return error.status;
  }
}

const validLesson = {
  id: 'LEARN-001', date: '2026-09-28', task: '"fixture"', component: '"fixture"', type: 'LESSON', title: '"fixture"', status: 'ACTIVE', confidence: 'MEDIUM',
};
const asFrontmatter = fields => Object.entries(fields).map(([key, value]) => `${key}: ${value}`).join('\n');

test('gate process exits zero on a schema-valid lesson (positive control)', t => {
  assert.equal(gateTree(t, asFrontmatter(validLesson)), 0);
});

for (const [name, mutate] of [
  ['missing id', fields => { delete fields.id; }],
  ['invalid type', fields => { fields.type = 'OBSERVATION'; }],
  ['invalid status', fields => { fields.status = 'COMPLETE'; }],
  ['id not matching file name', fields => { fields.id = 'LEARN-002'; }],
]) {
  test(`gate process exits nonzero on a broken lesson: ${name}`, t => {
    const fields = { ...validLesson };
    mutate(fields);
    assert.notEqual(gateTree(t, asFrontmatter(fields)), 0, name);
  });
}
