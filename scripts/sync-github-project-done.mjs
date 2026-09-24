#!/usr/bin/env node
/**
 * Sincroniza issues CERRADOS del repo al GitHub Project (Status=Done).
 *
 * Requisito de auth (una vez):
 *   gh auth refresh -s project
 *
 * Uso:
 *   node scripts/sync-github-project-done.mjs
 *   node scripts/sync-github-project-done.mjs --dry-run
 *   node scripts/sync-github-project-done.mjs --issue 209
 */
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const issueFlag = args.indexOf('--issue');
const onlyIssue = issueFlag >= 0 ? Number(args[issueFlag + 1]) : null;

const OWNER = 'vinculaterritorio';
const PROJECT_NUMBER = 1;
const REPO = 'vinculaterritorio/vt-plataforma';
const STATUS_FIELD_ID = 'PVTSSF_lAHOEwV7jM4Biv8rzhhmyd8';
const STATUS_DONE_OPTION_ID = '98236657';

function sh(bin, argv, opts = {}) {
  return execFileSync(bin, argv, {
    encoding: 'utf8',
    maxBuffer: 50 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    ...opts,
  });
}

function ghJson(argv) {
  const out = sh('gh', [...argv, '--format', 'json']);
  return JSON.parse(out);
}

function projectId() {
  // gh project list --owner X --format json
  const list = ghJson(['project', 'list', '--owner', OWNER, '--limit', '20']);
  const projects = list.projects || list;
  const p = (Array.isArray(projects) ? projects : []).find(
    (x) => Number(x.number) === PROJECT_NUMBER,
  );
  if (!p?.id) throw new Error(`Project #${PROJECT_NUMBER} no encontrado para ${OWNER}`);
  return p.id;
}

console.log(dryRun ? 'DRY-RUN — no escribe' : 'SYNC — escribe en el Project');
console.log(`repo=${REPO} project=#${PROJECT_NUMBER}`);

let projId;
try {
  projId = projectId();
  console.log('project id:', projId);
} catch (e) {
  console.error(e.message || e);
  process.exit(1);
}

const items = ghJson([
  'project',
  'item-list',
  String(PROJECT_NUMBER),
  '--owner',
  OWNER,
  '--limit',
  '500',
]).items;
const byNum = new Map(
  items
    .filter((i) => i.content?.type === 'Issue' && i.content?.number != null)
    .map((i) => [i.content.number, i]),
);

const closed = JSON.parse(
  sh('gh', [
    'issue',
    'list',
    '--repo',
    REPO,
    '--state',
    'closed',
    '--limit',
    '300',
    '--json',
    'number,title,url',
  ]),
).filter((i) => (onlyIssue == null ? true : i.number === onlyIssue));

let added = 0;
let setDone = 0;
let already = 0;
let failed = 0;

for (const iss of closed) {
  let item = byNum.get(iss.number);
  if (!item) {
    console.log(`+#${iss.number} agregar al board — ${iss.title.slice(0, 70)}`);
    if (!dryRun) {
      try {
        const addedItem = ghJson([
          'project',
          'item-add',
          String(PROJECT_NUMBER),
          '--owner',
          OWNER,
          '--url',
          iss.url,
        ]);
        item = { id: addedItem.id, status: null };
        byNum.set(iss.number, item);
        added++;
      } catch (e) {
        failed++;
        console.error(`  FAIL add #${iss.number}:`, String(e.stderr || e.message || e).slice(0, 300));
        if (String(e.stderr || e.message || '').includes('missing required scopes')) {
          console.error('\nFalta scope. Ejecuta:  gh auth refresh -s project\n');
          process.exit(2);
        }
        continue;
      }
    } else {
      added++;
      setDone++; // al agregar, el siguiente paso sería marcar Done
      continue;
    }
  }

  if (item.status === 'Done') {
    already++;
    continue;
  }

  console.log(`→#${iss.number} Status → Done (era: ${item.status || 'null'})`);
  if (!dryRun) {
    try {
      sh('gh', [
        'project',
        'item-edit',
        '--id',
        item.id,
        '--project-id',
        projId,
        '--field-id',
        STATUS_FIELD_ID,
        '--single-select-option-id',
        STATUS_DONE_OPTION_ID,
      ]);
      setDone++;
    } catch (e) {
      failed++;
      console.error(`  FAIL edit #${iss.number}:`, String(e.stderr || e.message || e).slice(0, 300));
      if (String(e.stderr || e.message || '').includes('missing required scopes')) {
        console.error('\nFalta scope. Ejecuta:  gh auth refresh -s project\n');
        process.exit(2);
      }
    }
  } else {
    setDone++;
  }
}

console.log('---');
console.log({ added, setDone, alreadyOk: already, failed, closedScanned: closed.length });
