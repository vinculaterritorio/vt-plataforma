#!/usr/bin/env node
// Puerta de la documentación de arquitectura. Contrasta docs/architecture/*.md (curados)
// contra docs/architecture/generated/*.json (mecánicos). Sale 1 si hay fallos duros.
// Uso: node scripts/check-docs-arquitectura.mjs [--json]
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const DIR = path.join(ROOT, "docs/architecture");
const GEN = path.join(DIR, "generated");
const load = (n) => JSON.parse(fs.readFileSync(path.join(GEN, n), "utf8"));

for (const n of ["api-inventory.json", "db-inventory.json", "fk-inventory.json", "rls-inventory.json", "summary.json"])
  if (!fs.existsSync(path.join(GEN, n))) {
    console.error(`FALTA ${n}: corre antes node scripts/inventario-arquitectura.mjs`);
    process.exit(1);
  }
const api = load("api-inventory.json");
const db = load("db-inventory.json");
const fks = load("fk-inventory.json");
const summary = load("summary.json");

const tables = new Set(db.tables.map((t) => t.name));
const colsOf = new Map();
for (const c of db.columns) { if (!colsOf.has(c.table)) colsOf.set(c.table, new Map()); colsOf.get(c.table).set(c.column, c.nullable); }
const fkKey = (a, col, b) => `${a}|${col}|${b}`;
const fkSet = new Set(fks.map((f) => fkKey(f.from, f.columns, f.to)));
const fkPair = new Set(fks.flatMap((f) => [`${f.from}>${f.to}`, `${f.to}>${f.from}`]));
const norm = (p) => p.replace(/\{[^}]+\}/g, ":p").replace(/:\w+/g, ":p").replace(/\/$/, "");
const routes = new Set(api.routes.map((r) => `${r.method} ${norm(r.path)}`));

const curated = [path.join(ROOT, "docs/README.md"), ...fs.readdirSync(DIR).filter((f) => f.endsWith(".md")).map((f) => path.join(DIR, f))].filter(fs.existsSync);
const generatedMd = [path.join(GEN, "ATLAS.md")].filter(fs.existsSync);
const fails = [];
const warns = [];
const fail = (f, msg) => fails.push(`${path.relative(ROOT, f).split(path.sep).join("/")}: ${msg}`);
const warn = (f, msg) => warns.push(`${path.relative(ROOT, f).split(path.sep).join("/")}: ${msg}`);
const mentionedRoutes = new Set();
const mentionedTables = new Set();
let diagrams = 0;

for (const f of [...curated, ...generatedMd]) {
  const isGenerated = generatedMd.includes(f);
  const text = fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
  const isStale = /^>\s*\*\*STALE/m.test(text);

  // A. links relativos
  for (const m of text.matchAll(/\]\(([^)#\s]+)(#[^)]*)?\)/g)) {
    if (/^(https?:|mailto:)/.test(m[1])) continue;
    if (!fs.existsSync(path.resolve(path.dirname(f), m[1]))) fail(f, `link roto → ${m[1]}`);
  }
  if (isStale) continue;

  // B. endpoints citados (el registro de drift puede nombrar lo que no existe: para eso está)
  if (path.basename(f) !== "DOC-DRIFT.md") for (const m of text.matchAll(/\b(GET|POST|PATCH|PUT|DELETE)\s+`?(\/[\w/:{}.\-]*)/g)) {
    let p = m[2].replace(/[.,;)]+$/, "");
    if (!p.startsWith("/api/v1")) p = "/api/v1" + p;
    const k = `${m[1]} ${norm(p)}`;
    if (routes.has(k)) { if (!isGenerated) mentionedRoutes.add(k); }
    else fail(f, `endpoint citado que no existe en el código: ${m[1]} ${p}`);
  }

  // C. tablas citadas (sólo cuenta prosa curada; lo generado no es explicación)
  if (!isGenerated) for (const m of text.matchAll(/`([a-z][a-z0-9_]+)`/g)) if (tables.has(m[1])) mentionedTables.add(m[1]);

  // D. filas de tablas de aristas: | desde | columna | hacia | nulable? |
  for (const line of text.split("\n")) {
    const cells = line.split("|").map((c) => c.trim().replace(/`/g, ""));
    if (cells.length < 5) continue;
    const [, from, col, to, nul] = cells;
    if (!tables.has(from) || !tables.has(to) || !colsOf.get(from)?.has(col)) continue;
    if (!fkSet.has(fkKey(from, col, to))) fail(f, `arista sin FK real: ${from}.${col} → ${to}`);
    const n = (nul || "").toLowerCase();
    const real = colsOf.get(from).get(col);
    if (["sí", "si", "yes", "true"].includes(n) && !real) fail(f, `nulabilidad falsa: ${from}.${col} es NOT NULL`);
    if (["no", "false"].includes(n) && real) fail(f, `nulabilidad falsa: ${from}.${col} admite NULL`);
  }

  // E-G. Mermaid
  for (const m of text.matchAll(/```mermaid\n([\s\S]*?)```/g)) {
    diagrams++;
    const src = m[1];
    const kind = src.trim().split(/\s/)[0];
    const labels = new Map();
    for (const n of src.matchAll(/^\s*([A-Za-z_][\w]*)\s*[\[({]+"?([^"\]\)}]*)/gm)) labels.set(n[1], n[2]);
    const toTable = (id) => (tables.has(id) ? id : tables.has((labels.get(id) || "").split(/[\s\\<]/)[0]) ? (labels.get(id) || "").split(/[\s\\<]/)[0] : null);
    const ids = new Set();
    if (kind === "sequenceDiagram") for (const n of src.matchAll(/^\s*(?:participant|actor)\s+(\w+)/gm)) ids.add(n[1]);
    else if (kind === "erDiagram") for (const n of src.matchAll(/^\s*([A-Za-z_]\w*)\s+[|}o][|o]?--/gm)) ids.add(n[1]);
    else {
      for (const n of src.matchAll(/^\s*([A-Za-z_]\w*)\s*[\[({]/gm)) ids.add(n[1]);
      for (const n of src.matchAll(/([A-Za-z_]\w*)\s*(?:-->|-\.->|==>|---)(?:\|[^|]*\|)?\s*([A-Za-z_]\w*)/g)) { ids.add(n[1]); ids.add(n[2]); }
      ["classDef", "class", "style", "subgraph", "end", "direction", "flowchart", "graph", "TB", "LR"].forEach((k) => ids.delete(k));
    }
    if (ids.size > 12) fail(f, `diagrama ${kind} con ${ids.size} nodos (máximo 12)`);
    if (/\b(futuro|FUTURE|PLANNED|TBD)\b/i.test(src)) fail(f, `diagrama AS-IS con elemento futuro/TBD`);
    const isData = /erDiagram/.test(kind) || /\bMR\b|MER|clúster|cluster|D0\d|D-FK/i.test(text.slice(Math.max(0, m.index - 600), m.index));
    if (isData && kind !== "sequenceDiagram")
      for (const e of src.matchAll(/([A-Za-z_]\w*)\s*(?:-->|-\.->|---|[|}o][|o]--[|{o][|{o])(?:\|[^|]*\|)?\s*([A-Za-z_]\w*)/g)) {
        const a = toTable(e[1]);
        const b = toTable(e[2]);
        if (a && b && a !== b && !fkPair.has(`${a}>${b}`)) fail(f, `arista Mermaid sin FK entre ${a} y ${b}`);
      }
    const before = text.slice(Math.max(0, m.index - 1500), m.index);
    if (!/PREGUNTA/i.test(before)) warn(f, `diagrama ${kind} sin bloque PREGUNTA previo`);
    if (!/FUENTE|SOURCE/i.test(text.slice(m.index, m.index + 4000))) warn(f, `diagrama ${kind} sin FUENTE posterior`);
  }
}

// H. cobertura curada y pendientes mecánicos
const s = summary.api;
const unresolvedPersistence = api.routes.filter((r) => !r.tables.length && r.auth !== "pública por diseño").map((r) => `${r.method} ${r.path}`);
const cobertura = {
  api_rutas: s.routes_total,
  api_en_inventario_generado: api.routes.length,
  api_citadas_en_docs_curados: mentionedRoutes.size,
  api_fuera_de_openapi: s.implemented_undocumented,
  api_openapi_sin_implementacion: s.documented_not_implemented.length,
  api_persistencia_sin_trazar_no_publicas: unresolvedPersistence,
  api_abiertas_sin_justificar: s.open_unjustified.length,
  bd_tablas: tables.size,
  bd_tablas_citadas_en_docs_curados: mentionedTables.size,
  bd_tablas_no_citadas: [...tables].filter((t) => !mentionedTables.has(t)).sort(),
  rls_clasificacion: summary.rls.by_classification,
  migraciones_objetos_esperados_ausentes: summary.migrations.objects_expected_missing_in_db,
  migraciones_sin_recibo: Array.isArray(summary.migrations.files_without_receipt) ? summary.migrations.files_without_receipt.length : summary.migrations.files_without_receipt,
  diagramas: diagrams,
};

const bloqueantesAsIs = [];
if (cobertura.api_fuera_de_openapi) bloqueantesAsIs.push(`${cobertura.api_fuera_de_openapi} rutas implementadas fuera de OpenAPI`);
if (cobertura.api_openapi_sin_implementacion) bloqueantesAsIs.push(`${cobertura.api_openapi_sin_implementacion} operaciones OpenAPI sin implementación`);
if (unresolvedPersistence.length) bloqueantesAsIs.push(`${unresolvedPersistence.length} rutas autenticadas sin persistencia trazada`);
if (cobertura.bd_tablas_no_citadas.length) bloqueantesAsIs.push(`${cobertura.bd_tablas_no_citadas.length} tablas sin explicación curada`);
const miss = summary.migrations.objects_expected_missing_in_db;
if (miss && typeof miss === "object" && Object.values(miss).some((v) => v.length)) bloqueantesAsIs.push("la base consultada no tiene todos los objetos de las migraciones");
if (cobertura.migraciones_sin_recibo) bloqueantesAsIs.push(`${cobertura.migraciones_sin_recibo} migraciones sin recibo en schema_migration`);

const estado = fails.length ? "PARTIAL" : bloqueantesAsIs.length ? "REVIEWABLE" : "VERIFIED_AS_IS";
const out = { estado, fallos: fails, avisos: warns, bloqueantes_para_verified_as_is: bloqueantesAsIs, cobertura };
if (process.argv.includes("--json")) console.log(JSON.stringify(out, null, 2));
else {
  console.log(`ESTADO DOCUMENTAL: ${estado}`);
  console.log(`\nFallos duros (${fails.length}):`); fails.forEach((x) => console.log("  ✗ " + x));
  console.log(`\nAvisos (${warns.length}):`); warns.forEach((x) => console.log("  · " + x));
  console.log(`\nBloquean VERIFIED_AS_IS (${bloqueantesAsIs.length}):`); bloqueantesAsIs.forEach((x) => console.log("  - " + x));
  console.log("\nCobertura:"); console.log(JSON.stringify({ ...cobertura, bd_tablas_no_citadas: cobertura.bd_tablas_no_citadas.length }, null, 2));
}
process.exit(fails.length ? 1 : 0);
