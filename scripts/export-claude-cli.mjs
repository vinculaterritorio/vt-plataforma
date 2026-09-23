#!/usr/bin/env node
/**
 * Exporta una sesión de Claude Code CLI completa (sin truncar) a .md + copia .jsonl.
 * Origen: ~/.claude/projects/<proyecto>/*.jsonl
 *
 * Uso:
 *   node scripts/export-claude-cli.mjs
 *   node scripts/export-claude-cli.mjs --session 5472cada-2d6e-48e9-8427-98a9c5cd7f6d
 *   node scripts/export-claude-cli.mjs --out terminal.md
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
function flag(name, fallback = null) {
  const i = args.indexOf(name);
  if (i === -1) return fallback;
  return args[i + 1] ?? fallback;
}

const projectSlug = flag('--project', 'F--Code-VT');
const outName = flag('--out', 'cli.md');
const sessionArg = flag('--session', null);
const home = process.env.USERPROFILE || process.env.HOME || os.homedir();
const projectDir = path.join(home, '.claude', 'projects', projectSlug);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..');
const dest = path.isAbsolute(outName) ? outName : path.join(repoRoot, outName);
const destJsonl = dest.replace(/\.md$/i, '.jsonl');

if (!fs.existsSync(projectDir)) {
  console.error('No existe el directorio de proyecto Claude:', projectDir);
  process.exit(1);
}

const jsonlFiles = fs
  .readdirSync(projectDir)
  .filter((f) => f.endsWith('.jsonl'))
  .map((f) => {
    const full = path.join(projectDir, f);
    const st = fs.statSync(full);
    return { full, name: f, mtime: st.mtimeMs, size: st.size };
  })
  .sort((a, b) => b.mtime - a.mtime);

if (jsonlFiles.length === 0) {
  console.error('No hay sesiones .jsonl en', projectDir);
  process.exit(1);
}

const chosen = sessionArg
  ? jsonlFiles.find((f) => f.name.startsWith(sessionArg) || f.name === `${sessionArg}.jsonl`)
  : jsonlFiles[0];

if (!chosen) {
  console.error('Sesión no encontrada:', sessionArg);
  process.exit(1);
}

const sessionId = path.basename(chosen.name, '.jsonl');
const raw = fs.readFileSync(chosen.full);
const lines = raw.toString('utf8').split(/\r?\n/).filter(Boolean);

function extractText(content) {
  if (content == null) return '';
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return JSON.stringify(content, null, 2);
  const parts = [];
  for (const block of content) {
    if (typeof block === 'string') {
      parts.push(block);
      continue;
    }
    if (!block || typeof block !== 'object') continue;
    if (block.type === 'text' && block.text != null) parts.push(String(block.text));
    else if (block.type === 'thinking' && block.thinking != null) {
      parts.push(`<!-- thinking -->\n${block.thinking}`);
    } else if (block.type === 'tool_use') {
      const input = JSON.stringify(block.input ?? {}, null, 2);
      parts.push(`**[tool_use]** \`${block.name || '?'}\`\n\`\`\`json\n${input}\n\`\`\``);
    } else if (block.type === 'tool_result') {
      const body =
        typeof block.content === 'string'
          ? block.content
          : JSON.stringify(block.content, null, 2);
      parts.push(`**[tool_result]**\n\`\`\`\n${String(body)}\n\`\`\``);
    } else if (block.text != null) parts.push(String(block.text));
    else parts.push('```json\n' + JSON.stringify(block, null, 2) + '\n```');
  }
  return parts.join('\n\n');
}

function attachmentText(o) {
  if (Array.isArray(o.rendered) && o.rendered.length) {
    return o.rendered
      .map((r) => (typeof r === 'string' ? r : r?.content ?? JSON.stringify(r, null, 2)))
      .join('\n\n');
  }
  return '```json\n' + JSON.stringify(o.attachment ?? o, null, 2) + '\n```';
}

const out = [];
out.push('# Claude Code CLI — sesión exportada (completa, sin truncar)');
out.push('');
out.push(`- **sessionId:** \`${sessionId}\``);
out.push(`- **proyecto:** \`${projectSlug}\``);
out.push(`- **origen:** \`${chosen.full}\``);
out.push(`- **tamaño origen:** ${(chosen.size / 1024 / 1024).toFixed(2)} MB`);
out.push(`- **copia cruda:** \`${path.basename(destJsonl)}\` (byte-a-byte del transcript)`);
out.push(`- **exportado:** ${new Date().toISOString()}`);
out.push(
  '- **nota:** Incluye user/assistant (también meta), attachments y system. Sin cortes de tool_use/tool_result.',
);
out.push('');
out.push('---');
out.push('');

let nUser = 0;
let nAsst = 0;
let nAtt = 0;
let nSys = 0;
let nSkip = 0;

for (const line of lines) {
  let o;
  try {
    o = JSON.parse(line);
  } catch {
    nSkip++;
    continue;
  }

  const ts = o.timestamp || '';

  if (o.type === 'user' || o.type === 'assistant') {
    const role = o.type === 'user' ? 'Usuario' : 'Claude';
    const meta = o.isMeta ? ' (meta)' : '';
    const text = extractText((o.message || {}).content);
    if (!text || !text.trim()) {
      nSkip++;
      continue;
    }
    if (o.type === 'user') nUser++;
    else nAsst++;
    out.push(`## ${role}${meta}${ts ? ` — ${ts}` : ''}`);
    out.push('');
    out.push(text.trim());
    out.push('');
    out.push('---');
    out.push('');
    continue;
  }

  if (o.type === 'attachment') {
    nAtt++;
    const text = attachmentText(o);
    out.push(`## Attachment${ts ? ` — ${ts}` : ''}`);
    out.push('');
    out.push(text.trim());
    out.push('');
    out.push('---');
    out.push('');
    continue;
  }

  if (o.type === 'system') {
    nSys++;
    const text =
      extractText(o.message?.content ?? o.content) ||
      JSON.stringify(o, null, 2);
    out.push(`## System${ts ? ` — ${ts}` : ''}`);
    out.push('');
    out.push(String(text).trim());
    out.push('');
    out.push('---');
    out.push('');
    continue;
  }
}

out.push('');
out.push('## Resumen de exportación');
out.push('');
out.push(`- mensajes usuario: ${nUser}`);
out.push(`- mensajes assistant: ${nAsst}`);
out.push(`- attachments: ${nAtt}`);
out.push(`- system: ${nSys}`);
out.push(`- omitidos / no parseables / vacíos: ${nSkip}`);
out.push(`- líneas JSONL totales: ${lines.length}`);

fs.writeFileSync(dest, out.join('\n'), 'utf8');
fs.writeFileSync(destJsonl, raw);

const st = fs.statSync(dest);
const stJ = fs.statSync(destJsonl);
console.log(`OK → ${dest}`);
console.log(`OK → ${destJsonl} (copia cruda)`);
console.log(`  sesión: ${sessionId}`);
console.log(`  md: ${(st.size / 1024).toFixed(1)} KB`);
console.log(`  jsonl: ${(stJ.size / 1024 / 1024).toFixed(2)} MB`);
console.log(
  `  usuario=${nUser} assistant=${nAsst} attachment=${nAtt} system=${nSys} omitidos=${nSkip}`,
);
