#!/usr/bin/env node
// Recibos capturados por herramientas. No ejecuta órdenes almacenadas en memoria.
// El usuario/agente proporciona explícitamente la orden de record tras --.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, realpathSync } from 'node:fs';
import { resolve, relative, dirname, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const digest = value => createHash('sha256').update(value).digest('hex');
export function safePath(root, name) {
  const target = resolve(root, name);
  const rel = relative(root, target);
  if (isAbsolute(name) || rel === '..' || rel.startsWith('..' + (process.platform === 'win32' ? '\\' : '/')) || isAbsolute(rel)) throw Error(`Ruta fuera del repositorio: ${name}`);
  return target;
}
export function readRecords(root, folder) {
  const dir = safePath(root, `docs/agent-memory/${folder}`);
  return existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(f => JSON.parse(readFileSync(resolve(dir, f), 'utf8'))) : [];
}
export function writeNew(root, folder, id, data) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)) throw Error(`ID inválido: ${id}`);
  const file = safePath(root, `docs/agent-memory/${folder}/${id}.json`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
  return file;
}
export function capture(root, { id, task, claim, files, command, expectedExit = 0 }) {
  if (!files.length || !command.length) throw Error('record requiere --files y una orden después de --');
  // Fallar ANTES de ejecutar si el recibo ya existe: evita repetir efectos.
  if (existsSync(safePath(root, `docs/agent-memory/evidence/${id}.json`))) throw Error(`Evidencia ya existe: ${id}`);
  const inputs = files.map(path => ({ path, sha256: digest(readFileSync(safePath(root, path))) }));
  const started_at = new Date().toISOString();
  const actual = command[0] === 'node' ? process.execPath : command[0];
  const result = spawnSync(actual, command.slice(1), { cwd: root, encoding: 'utf8', shell: false, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  const output = [result.stdout || '', result.stderr || '', result.error?.message || '', result.signal ? `signal=${result.signal}` : ''].filter(Boolean).join('\n');
  const outputPath = `docs/agent-memory/evidence/${id}.log`;
  const log = safePath(root, outputPath);
  mkdirSync(dirname(log), { recursive: true });
  writeFileSync(log, output, { flag: 'wx' });
  const receipt = { id, task_id: task, claim, command, cwd: '.', started_at, finished_at: new Date().toISOString(), exit_code: result.status ?? 127, expected_exit: expectedExit, inputs, output: outputPath, output_sha256: digest(output), node: process.version, platform: process.platform, kind: 'EXECUTED' };
  writeNew(root, 'evidence', id, receipt);
  return receipt;
}

export async function cli(args, root = resolve(dirname(fileURLToPath(import.meta.url)), '..')) {
  const action = args.shift();
  const separator = args.indexOf('--');
  const command = separator < 0 ? [] : args.splice(separator).slice(1);
  const options = {};
  while (args.length) {
    const flag = args.shift();
    if (!flag?.startsWith('--') || !args.length) throw Error(`Opción incompleta: ${flag}`);
    options[flag.slice(2)] = args.shift();
  }
  const list = key => options[key] ? options[key].split(',').filter(Boolean) : [];
  const required = key => { if (!options[key]?.trim()) throw Error(`Falta --${key}`); return options[key]; };
  if (action === 'record') {
    const result = capture(root, { id: required('id'), task: required('task'), claim: required('claim'), files: list('files'), command, expectedExit: Number(options['expected-exit'] ?? 0) });
    console.log(`${result.id}: exit ${result.exit_code}, esperado ${result.expected_exit}; ${result.output}`);
    return result.exit_code === result.expected_exit ? 0 : 1;
  }
  const { searchLessons, findPreviousAttempts, buildIndex } = await import('./check-agent-learning.mjs');
  if (action === 'index') {
    const data = buildIndex(readRecords(root, 'lessons'));
    writeFileSync(safePath(root, 'docs/agent-memory/index.json'), JSON.stringify(data, null, 2) + '\n');
    console.log(`Índice: ${data.length} lecciones (ACTIVE primero)`);
    return 0;
  }
  if (action === 'search') {
    console.log(JSON.stringify(searchLessons(readRecords(root, 'lessons'), required('query')), null, 2));
    return 0;
  }
  if (action === 'retrieve') {
    const lessons = searchLessons(readRecords(root, 'lessons'), required('query'));
    const task_id = required('task');
    const retrieval = { task_id, timestamp: new Date().toISOString(), query: options.query, component: required('component'), symptom: required('symptom'), approach: required('approach'), tags: list('tags'), files: list('files'), retrieved_lessons: lessons.map(x => x.id), lesson_snapshots: lessons.map(x => ({id:x.id,sha256:digest(readFileSync(safePath(root, `docs/agent-memory/lessons/${x.id}.json`))),status:x.status})), retrieved_issues: list('issues').map(target=>({kind:'issue',target})), retrieved_decisions: list('decisions').map(target=>({kind:'decision',target})), previous_attempts: [] };
    const previous = readRecords(root, 'runs').map(run => ({ ...run, ...readRecords(root, 'retrievals').find(r=>r.task_id===run.task_id), verdict: run.verdict, timestamp: run.timestamp, issue:run.issue }));
    retrieval.previous_attempts = findPreviousAttempts(previous, retrieval).map(x=>x.task_id);
    if (!lessons.length) retrieval.no_matches_reason = required('no-matches-reason');
    writeNew(root, 'retrievals', task_id, retrieval);
    console.log(JSON.stringify(retrieval, null, 2));
    console.log('Persistido ANTES de planificar. Leer lecciones y consignar applied/ignored en el run.');
    return 0;
  }
  throw Error('Uso: agent-learning.mjs search|retrieve|record|index --opcion valor; record ... -- node ...');
}
// realpath y no el texto: bajo un enlace simbólico (macOS: /var → /private/var) las rutas no coinciden y el guion no corría, en silencio.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  cli(process.argv.slice(2)).then(code=>{process.exitCode=code;}).catch(error=>{console.error(error.message);process.exitCode=1;});
}
