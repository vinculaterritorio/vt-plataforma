#!/usr/bin/env node
// Genera los inventarios mecánicos de docs/architecture/generated/ desde el código,
// las migraciones y el catálogo real de PostgreSQL. No explica nada: cuenta.
// Uso: node scripts/inventario-arquitectura.mjs [--sin-bd]
// Base consultada: VT_INV_PSQL (por defecto `docker exec -i vt_postgres psql -U postgres -d vt_dev -At`).
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const OUT = path.join(ROOT, "docs/architecture/generated");
const SIN_BD = process.argv.includes("--sin-bd");
const rel = (p) => path.relative(ROOT, p).split(path.sep).join("/");
const read = (p) => fs.readFileSync(p, "utf8");

function walk(dir, pred, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".next" || e.name === "dist") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, pred, acc);
    else if (pred(p)) acc.push(p);
  }
  return acc;
}
const isTest = (p) => /\.(test|spec)\.tsx?$|\.bak$|[\\/](mocks|pruebas|demo)[\\/]/.test(p);
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");

// ─────────────────────────────────────────────── catálogo de BD
function catalogo() {
  if (SIN_BD) return null;
  const cmd = process.env.VT_INV_PSQL || "docker exec -i vt_postgres psql -U postgres -d vt_dev -At";
  const sql = read(path.join(ROOT, "scripts/inventario-catalogo.sql"));
  try {
    return JSON.parse(execSync(cmd, { input: sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).trim());
  } catch (e) {
    console.error("[inventario] sin acceso al catálogo:", e.message.split("\n")[0]);
    return null;
  }
}

// ─────────────────────────────────────────────── índice de código (grafo de llamadas)
const codeFiles = [
  ...walk(path.join(ROOT, "apps/api/src"), (p) => p.endsWith(".ts") && !isTest(p)),
  ...walk(path.join(ROOT, "packages"), (p) => /[\\/]src[\\/].*\.ts$/.test(p) && !isTest(p) && !p.endsWith(".tsx")),
];
const classes = new Map(); // name -> {file, props: Map(prop->class), methods: Map(name->body)}
const functions = new Map(); // nombre -> [{file, body}] (toda declaración de nivel superior)
const aliases = new Map(); // "archivo#alias" -> nombre real
const constants = new Map(); // "archivo#CONST" -> texto (para SQL guardado en constantes de módulo)
const exportFile = new Map(); // objeto exportado (export const x = {...} / new X()) -> archivo
const importsOf = new Map(); // "archivo#nombre" o "archivo#ns:alias" -> archivo (o prefijo de paquete) de origen

function splitMembers(body) {
  const re = /^  (?:(?:public|private|protected|static|readonly|async|override|get|set)\s+)*([A-Za-z_$][\w$]*)\s*(?:<[^>\n]*>)?\s*\(/gm;
  const hits = [];
  let m;
  while ((m = re.exec(body))) {
    if (["if", "for", "while", "switch", "catch", "return", "function"].includes(m[1])) continue;
    hits.push({ name: m[1], idx: m.index });
  }
  return hits.map((h, i) => ({ name: h.name, idx: h.idx, body: body.slice(h.idx, hits[i + 1]?.idx ?? body.length) }));
}

for (const f of codeFiles) {
  const src = stripComments(read(f));
  const clsRe = /export\s+(?:abstract\s+)?class\s+(\w+)[^{]*\{/g;
  const starts = [];
  let m;
  while ((m = clsRe.exec(src))) starts.push({ name: m[1], idx: m.index, bodyIdx: clsRe.lastIndex });
  starts.forEach((c, i) => {
    const body = src.slice(c.bodyIdx, starts[i + 1]?.idx ?? src.length);
    const members = splitMembers(body);
    const props = new Map();
    const ctor = members.find((x) => x.name === "constructor");
    if (ctor) for (const p of ctor.body.matchAll(/(?:private|public|protected)\s+(?:readonly\s+)?(\w+)\s*:\s*(\w+)/g)) props.set(p[1], p[2]);
    for (const p of body.matchAll(/^\s{2}(?:private|public|protected)?\s*(?:readonly\s+)?(\w+)\s*=\s*new\s+(\w+)\(/gm)) props.set(p[1], p[2]);
    classes.set(c.name, { file: rel(f), props, methods: new Map(members.map((x) => [x.name, x.body])), src: body });
  });
  const declRe = /^(?:export\s+)?(?:(?:async\s+)?function\s+(\w+)|const\s+(\w+)\s*(?::[^=\n]*)?=\s*(?:async\b|\(|function\b))/gm;
  const decls = [...src.matchAll(declRe)].map((d) => ({ name: d[1] || d[2], idx: d.index }));
  for (const d of decls) {
    const rest = src.slice(d.idx + 1);
    const next = rest.search(/\n(?:export\s|const\s|let\s|function\s|async\s+function\s|class\s|interface\s|type\s|@)/);
    const body = src.slice(d.idx, next < 0 ? src.length : d.idx + 1 + next);
    if (!functions.has(d.name)) functions.set(d.name, []);
    functions.get(d.name).push({ file: rel(f), body });
  }
  for (const e of src.matchAll(/^export\s+const\s+(\w+)\s*(?::\s*\w+)?\s*=\s*(?:\{|new\s)/gm)) exportFile.set(e[1], rel(f));
  const resolveSpec = (spec) => {
    if (spec.startsWith("@vt/")) return `packages/${spec.slice(4).split("/")[0]}/src/`;
    if (!spec.startsWith(".")) return null;
    const base = path.resolve(path.dirname(f), spec);
    for (const c of [base + ".ts", path.join(base, "index.ts")]) if (fs.existsSync(c)) return rel(c);
    return null;
  };
  for (const m of src.matchAll(/import\s+\*\s+as\s+(\w+)\s+from\s+["']([^"']+)["']/g)) {
    const r = resolveSpec(m[2]);
    if (r) importsOf.set(`${rel(f)}#ns:${m[1]}`, r);
  }
  for (const m of src.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s+["']([^"']+)["']/g)) {
    const r = resolveSpec(m[2]);
    if (!r) continue;
    for (const part of m[1].split(",")) {
      const [orig, local] = part.trim().split(/\s+as\s+/).map((x) => x && x.trim());
      if (orig) importsOf.set(`${rel(f)}#${local || orig}`, r);
    }
  }
  for (const d of src.matchAll(/^(?:export\s+)?const\s+(\w+)\b/gm)) {
    const rest = src.slice(d.index + 1);
    const next = rest.search(/\n(?:export\s|const\s|let\s|function\s|async\s+function\s|class\s|interface\s|type\s|@)/);
    constants.set(`${rel(f)}#${d[1]}`, src.slice(d.index, next < 0 ? src.length : d.index + 1 + next));
  }
  for (const a of src.matchAll(/^(?:export\s+)?const\s+(\w+)\s*=\s*(\w+)\s*;/gm)) aliases.set(`${rel(f)}#${a[1]}`, a[2]);
  for (const imp of src.matchAll(/import\s*\{([^}]*)\}\s*from/g))
    for (const a of imp[1].matchAll(/(\w+)\s+as\s+(\w+)/g)) aliases.set(`${rel(f)}#${a[2]}`, a[1]);
}

let DB_TABLES = new Set();
const SQL_TABLE_RE = /\b(?:FROM|INTO|UPDATE|JOIN|TABLE)\s+(?:ONLY\s+)?"?([a-z_][a-z0-9_]*)"?/gi;
const SQL_WRITE_RE = /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(?:ONLY\s+)?"?([a-z_][a-z0-9_]*)"?/gi;

function trace(body, ownerClass, depth, seen, acc, file) {
  if (ownerClass) body = body.replace(/^\s*(?:(?:public|private|protected|static|async|override)\s+)*[A-Za-z_]\w*\s*/, "");
  else body = body.replace(/^(?:export\s+)?(?:async\s+)?function\s+\w+/, "function");
  for (const t of body.matchAll(SQL_TABLE_RE)) if (DB_TABLES.has(t[1])) acc.tables.add(t[1]);
  for (const t of body.matchAll(SQL_WRITE_RE)) if (DB_TABLES.has(t[1])) acc.writes.add(t[1]);
  if (/withTenantContext|withOrgContext|withTenant\w*\(/.test(body)) acc.tenant = true;
  const scanConsts = (text, level) => {
    if (!file || level > 3) return;
    for (const id of new Set(text.match(/\b[A-Za-z_]\w*\b/g) || [])) {
      const k = `${file}#${id}`;
      const txt = constants.get(k);
      if (!txt || seen.has(`const:${k}`) || /^[^=]*=\s*(?:async\b|\([^)]*\)\s*(?::[^=]*)?=>|function\b)/.test(txt.slice(0, 200))) continue;
      seen.add(`const:${k}`);
      for (const t of txt.matchAll(SQL_TABLE_RE)) if (DB_TABLES.has(t[1])) acc.tables.add(t[1]);
      for (const t of txt.matchAll(SQL_WRITE_RE)) if (DB_TABLES.has(t[1])) acc.writes.add(t[1]);
      scanConsts(txt, level + 1);
    }
  };
  scanConsts(body, 0);
  if (depth <= 0) return;
  const cls = ownerClass ? classes.get(ownerClass) : null;
  for (const c of body.matchAll(/this\.(\w+)\.(\w+)\s*\(/g)) {
    const target = cls?.props.get(c[1]);
    const tc = target && classes.get(target);
    const key = `${target}.${c[2]}`;
    if (tc && !seen.has(key)) {
      seen.add(key);
      acc.calls.add(key);
      const mb = tc.methods.get(c[2]);
      if (mb) trace(mb, target, depth - 1, seen, acc, tc.file);
    }
  }
  for (const c of body.matchAll(/\b([a-zA-Z_]\w*)\.(\w+)\s*\(/g)) {
    if (c[1] === "this") continue;
    const ofile = exportFile.get(c[1]);
    if (!ofile) continue;
    for (const [cname, k] of classes) {
      if (k.file !== ofile || !k.methods.has(c[2])) continue;
      const key = `${cname}.${c[2]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      acc.calls.add(key);
      trace(k.methods.get(c[2]), cname, depth - 1, seen, acc, k.file);
    }
  }
  if (cls) for (const c of body.matchAll(/this\.(\w+)\s*\(/g)) {
    const key = `${ownerClass}.${c[1]}`;
    const mb = cls.methods.get(c[1]);
    if (mb && !seen.has(key)) { seen.add(key); trace(mb, ownerClass, depth - 1, seen, acc, cls.file); }
  }
  for (const c of body.matchAll(/(?:\b([a-zA-Z_]\w*)\s*\.\s*)?\b([a-zA-Z_]\w*)\s*(?:<[^()<>]*>)?\s*\(/g)) {
    const ns = c[1];
    const name = aliases.get(`${file}#${c[2]}`) || c[2];
    let origin = null;
    if (ns) {
      origin = importsOf.get(`${file}#ns:${ns}`);
      if (!origin) continue; // método de un objeto: lo resuelve el bucle de objetos exportados
    } else origin = importsOf.get(`${file}#${c[2]}`) || null;
    const cands = functions.get(name);
    const key = `fn:${origin || ""}:${name}`;
    if (!cands || seen.has(key)) continue;
    const fromOrigin = origin ? cands.filter((x) => (origin.endsWith("/") ? x.file.startsWith(origin) : x.file === origin)) : [];
    const same = cands.filter((x) => x.file === file);
    const chosen = fromOrigin.length ? fromOrigin : same.length ? same : cands;
    const tocaTablas = (x) => [...x.body.matchAll(SQL_TABLE_RE)].some((t) => DB_TABLES.has(t[1]));
    if (chosen.length > 1 && chosen.some(tocaTablas)) acc.ambiguous.add(`${name} (${chosen.map((x) => x.file).join(" | ")})`);
    seen.add(key);
    acc.calls.add(`${name}@${chosen.map((x) => x.file.replace(/^.*\//, "")).join("|")}`);
    for (const fn of chosen) trace(fn.body, null, depth - 1, seen, acc, fn.file);
  }
}

// ─────────────────────────────────────────────── API
function apiInventory() {
  const appModule = read(path.join(ROOT, "apps/api/src/app.module.ts"));
  const sinPolitica = new Map();
  const cabl = read(path.join(ROOT, "apps/api/src/politicas-cableadas.test.ts"));
  for (const m of cabl.matchAll(/\[\s*"(\/api\/v1\/[^"]*)",\s*\n?\s*"([^"]*)/g)) sinPolitica.set(m[1], m[2]);
  const testsText = walk(path.join(ROOT, "apps/api/src"), (p) => /\.test\.ts$/.test(p)).map(read).join("\n");
  const ctrlFiles = walk(path.join(ROOT, "apps/api/src"), (p) => p.endsWith(".controller.ts"));
  const routes = [];
  for (const f of ctrlFiles) {
    const raw = read(f);
    const src = stripComments(raw);
    const ctrlRe = /@Controller\(\s*(?:["'`]([^"'`]*)["'`])?\s*\)\s*(?:@\w+\([^)]*\)\s*)*export\s+class\s+(\w+)/g;
    const ctrls = [...src.matchAll(ctrlRe)].map((m) => ({ prefix: m[1] || "", name: m[2], idx: m.index }));
    ctrls.forEach((c, i) => {
      const seg = src.slice(c.idx, ctrls[i + 1]?.idx ?? src.length);
      const registered =
        c.name === "AuthController" ? "via AuthModule"
          : c.name === "TestSessionController" ? "condicional (hayAcunacionDePruebas, nunca en producción)"
            : new RegExp(`\\b${c.name}\\b,`).test(appModule.split("controllers:")[1] || "") ? "app.module" : "NO REGISTRADO";
      const lines = seg.split("\n");
      let pending = [];
      for (let li = 0; li < lines.length; li++) {
        const L = lines[li];
        const d = L.match(/^\s*@(Get|Post|Patch|Put|Delete|RequirePolicy|HttpCode|UseInterceptors)\(\s*(?:["'`]([^"'`]*)["'`]|([^)]*))?\s*\)?/);
        if (d) { pending.push({ k: d[1], v: d[2] ?? (d[3] || "").trim() }); continue; }
        const sig = L.match(/^\s{2}(?:async\s+)?([A-Za-z_]\w*)\s*\(/);
        const route = pending.find((p) => ["Get", "Post", "Patch", "Put", "Delete"].includes(p.k));
        if (sig && route) {
          const handler = sig[1];
          const full = ("/api/v1/" + [c.prefix, route.v].filter(Boolean).join("/")).replace(/\/+/g, "/").replace(/\/$/, "") || "/";
          const policy = pending.find((p) => p.k === "RequirePolicy")?.v?.replace(/["'`]/g, "") || null;
          const httpCode = pending.find((p) => p.k === "HttpCode")?.v || null;
          const cls = classes.get(c.name);
          const body = cls?.methods.get(handler) || "";
          const acc = { tables: new Set(), writes: new Set(), calls: new Set(), ambiguous: new Set(), tenant: false };
          trace(body, c.name, 5, new Set(), acc, rel(f));
          const bodyHasOwnAuth = /requireCtx|UnauthorizedException|identityId/.test(body);
          const auth = policy ? "sesión + política"
            : sinPolitica.has(full) ? "pública por diseño"
              : c.name === "TestSessionController" ? "sólo pruebas"
                : bodyHasOwnAuth ? "comprobada en el controlador" : "ABIERTA SIN JUSTIFICAR";
          const pattern = new RegExp(
            full.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/:\w+/g, "(?:\\$\\{[^}]+\\}|[^/\"'`?\\s]+)") + "(?=[\"'`?\\s/]|$)",
          );
          routes.push({
            method: route.k.toUpperCase(),
            path: full,
            controller: c.name,
            handler,
            source_file: rel(f),
            line: raw.split("\n").findIndex((x) => x.includes(`${handler}(`) && /^\s{2}(async\s+)?\w/.test(x)) + 1,
            registered,
            policy,
            auth,
            http_code: httpCode,
            tables: [...acc.tables].sort(),
            writes: [...acc.writes].sort(),
            writes_audit: acc.writes.has("audit_event"),
            tenant_context: acc.tenant,
            calls: [...acc.calls].sort(),
            ambiguous_calls: [...acc.ambiguous].sort(),
            referenced_in_tests:
              pattern.test(testsText) ||
              (full.split("/").length > 4 && new RegExp(`["'\`]${pattern.source.slice("\\/api\\/v1".length)}`).test(testsText)),
          });
          pending = [];
        } else if (sig) pending = [];
      }
    });
  }
  return { routes, sinPolitica: Object.fromEntries(sinPolitica) };
}

const norm = (p) => p.replace(/\{[^}]+\}/g, ":p").replace(/:\w+/g, ":p").replace(/\/$/, "");

function openapiInventory() {
  const f = path.join(ROOT, "specs/001-vs01/contracts/openapi.yaml");
  const lines = read(f).split("\n");
  const ops = [];
  let cur = null;
  let inPaths = false;
  for (const L of lines) {
    if (/^paths:\s*$/.test(L)) { inPaths = true; continue; }
    if (inPaths && /^\S/.test(L)) inPaths = false;
    if (!inPaths) continue;
    const p = L.match(/^  (\/[^:]*):\s*$/);
    if (p) { cur = p[1]; continue; }
    const m = L.match(/^    (get|post|patch|put|delete):/);
    if (m && cur) ops.push({ method: m[1].toUpperCase(), path: "/api/v1" + cur });
  }
  return { file: rel(f), ops };
}

// ─────────────────────────────────────────────── migraciones (estado esperado)
function migrations() {
  const dir = path.join(ROOT, "db/migrations");
  const files = fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort();
  const live = new Set();
  const everCreated = new Set();
  const out = [];
  for (const name of files) {
    const s = read(path.join(dir, name)).replace(/--[^\n]*/g, "");
    const grab = (re, g = 1) => [...s.matchAll(re)].map((m) => m[g].toLowerCase());
    const created = grab(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?"?(\w+)"?/gi);
    const dropped = [...s.matchAll(/DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?([\w\s,."]+?)\s*(?:CASCADE|RESTRICT)?\s*;/gi)]
      .flatMap((m) => m[1].split(",").map((x) => x.trim().replace(/^public\./, "").replace(/"/g, "").toLowerCase()));
    const renamed = [...s.matchAll(/ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(\w+)\s+RENAME\s+TO\s+(\w+)/gi)].map((m) => [m[1].toLowerCase(), m[2].toLowerCase()]);
    created.forEach((t) => { live.add(t); everCreated.add(t); });
    dropped.forEach((t) => live.delete(t));
    renamed.forEach(([a, b]) => { live.delete(a); live.add(b); everCreated.add(b); });
    out.push({
      file: name,
      tables_created: created,
      tables_dropped: dropped,
      tables_renamed: renamed.map(([a, b]) => `${a}→${b}`),
      columns_renamed: grab(/RENAME\s+COLUMN\s+(\w+\s+TO\s+\w+)/gi),
      views: grab(/CREATE\s+(?:OR\s+REPLACE\s+)?VIEW\s+(?:public\.)?(\w+)/gi),
      policies_created: grab(/CREATE\s+POLICY\s+"?(\w+)"?/gi),
      policies_dropped: grab(/DROP\s+POLICY\s+(?:IF\s+EXISTS\s+)?"?(\w+)"?/gi),
      functions: grab(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?(\w+)/gi),
      functions_dropped: grab(/DROP\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?(?:public\.)?(\w+)/gi),
      views_dropped: grab(/DROP\s+VIEW\s+(?:IF\s+EXISTS\s+)?(?:public\.)?(\w+)/gi),
      triggers: grab(/CREATE\s+(?:OR\s+REPLACE\s+)?(?:CONSTRAINT\s+)?TRIGGER\s+(\w+)/gi),
      triggers_dropped: grab(/DROP\s+TRIGGER\s+(?:IF\s+EXISTS\s+)?(\w+)/gi),
      rls_enabled: grab(/ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(\w+)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi),
      rls_forced: grab(/ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(\w+)\s+FORCE\s+ROW\s+LEVEL\s+SECURITY/gi),
      dynamic_sql: /EXECUTE\s+format\(|EXECUTE\s+'/i.test(s),
    });
  }
  const replay = (addKey, dropKey) => {
    const set = new Set();
    for (const f of out) { f[addKey].forEach((x) => set.add(x)); (f[dropKey] || []).forEach((x) => { if (!f[addKey].includes(x)) set.delete(x); }); }
    return [...set].sort();
  };
  return {
    files: out,
    expected_tables: [...live].sort(),
    ever_created: [...everCreated].sort(),
    expected_policies: replay("policies_created", "policies_dropped"),
    expected_functions: replay("functions", "functions_dropped"),
    expected_triggers: replay("triggers", "triggers_dropped"),
    expected_views: replay("views", "views_dropped"),
  };
}

// ─────────────────────────────────────────────── front
// Lee un literal (comillas o backticks) respetando ${...} anidados.
function saltarInterpolacion(s, j) {
  let depth = 1;
  let k = j + 2;
  while (k < s.length && depth) {
    if (s[k] === "{") depth++;
    else if (s[k] === "}") depth--;
    k++;
  }
  return k;
}
function leerLiteral(s, i) {
  const q = s[i];
  let out = "";
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === "\\") { out += s[j] + s[j + 1]; j++; continue; }
    if (q === "`" && s[j] === "$" && s[j + 1] === "{") {
      const k = saltarInterpolacion(s, j);
      out += s.slice(j, k);
      j = k - 1;
      continue;
    }
    if (s[j] === q) return out;
    out += s[j];
  }
  return null;
}
// ${x} justo tras "/" es un segmento; pegado a otra cosa es una cola de query y se descarta.
function rutaDeLiteral(lit) {
  let p = "";
  for (let i = 0; i < lit.length; i++) {
    if (lit[i] === "$" && lit[i + 1] === "{") {
      const k = saltarInterpolacion(lit, i);
      if (!p.endsWith("/")) break;
      p += ":p";
      i = k - 1;
      continue;
    }
    if (lit[i] === "?") break;
    p += lit[i];
  }
  return norm("/api/v1" + p);
}

function webInventory() {
  const appDir = path.join(ROOT, "apps/web/src/app");
  const pages = walk(appDir, (p) => /[\\/]page\.tsx$/.test(p));
  const layouts = walk(appDir, (p) => /[\\/]layout\.tsx$/.test(p));
  const srcFiles = walk(path.join(ROOT, "apps/web/src"), (p) => /\.tsx?$/.test(p) && !isTest(p));
  const callsByFile = new Map();
  for (const f of srcFiles) {
    const s = stripComments(read(f));
    const calls = [];
    for (const m of s.matchAll(/apiClient\.(get|getConTotal|post|patch|put|delete)\s*(?:<[^()]*?>)?\s*\(\s*([`'"])/g)) {
      const lit = leerLiteral(s, m.index + m[0].length - 1);
      if (lit !== null) calls.push({ method: m[1] === "getConTotal" ? "GET" : m[1].toUpperCase(), path: rutaDeLiteral(lit) });
    }
    for (const m of s.matchAll(/fetch\(\s*([`'"])((?:\/api\/v1)[^`'"]*)\1/g))
      calls.push({ method: "?", path: norm(m[2].split("?")[0].replace(/\$\{[^}]+\}/g, ":p")) });
    callsByFile.set(f, calls);
  }
  const resolveImport = (from, spec) => {
    let base = spec.startsWith("@/") ? path.join(ROOT, "apps/web/src", spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
    if (!base) return null;
    for (const c of [base, base + ".ts", base + ".tsx", path.join(base, "index.ts"), path.join(base, "index.tsx")]) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    return null;
  };
  const reach = (f, depth, seen) => {
    if (seen.has(f) || depth < 0) return;
    seen.add(f);
    const s = read(f);
    for (const m of s.matchAll(/from\s+["']([^"']+)["']/g)) {
      const r = resolveImport(f, m[1]);
      if (r && !isTest(r)) reach(r, depth - 1, seen);
    }
  };
  const shellSeen = new Set();
  for (const l of layouts) reach(l, 4, shellSeen);
  const shellCalls = new Set();
  for (const f of shellSeen) for (const c of callsByFile.get(f) || []) shellCalls.add(`${c.method} ${c.path}`);
  const routes = pages.map((p) => {
    const segs = rel(p).replace("apps/web/src/app/", "").split("/").slice(0, -1);
    const route = "/" + segs.filter((s) => !/^\(.*\)$/.test(s)).join("/");
    const seen = new Set();
    reach(p, 4, seen);
    const api = new Map();
    for (const f of seen) for (const c of callsByFile.get(f) || []) api.set(`${c.method} ${c.path}`, c);
    return {
      route, file: rel(p), group: segs.filter((s) => /^\(.*\)$/.test(s)).join("/") || "(ninguno)",
      api_calls: [...api.keys()].filter((k) => !shellCalls.has(k)).sort(),
      api_calls_including_shell: api.size,
    };
  });
  const allCalls = new Map();
  for (const [f, cs] of callsByFile) for (const c of cs) {
    const k = `${c.method} ${c.path}`;
    if (!allCalls.has(k)) allCalls.set(k, []);
    allCalls.get(k).push(rel(f));
  }
  return { routes, layouts: layouts.map(rel), shell_calls: [...shellCalls].sort(), proxy: walk(appDir, (p) => /[\\/]route\.ts$/.test(p)).map(rel), api_calls: Object.fromEntries([...allCalls].sort()) };
}

// ─────────────────────────────────────────────── entorno, integraciones, asincronía
function runtimeDeps() {
  const files = [
    ...walk(path.join(ROOT, "apps/api/src"), (p) => /\.ts$/.test(p) && !isTest(p)),
    ...walk(path.join(ROOT, "apps/web/src"), (p) => /\.tsx?$/.test(p) && !isTest(p)),
    ...walk(path.join(ROOT, "packages"), (p) => /[\\/]src[\\/].*\.tsx?$/.test(p) && !isTest(p)),
  ];
  const env = new Map();
  const hosts = new Map();
  const async = [];
  for (const f of files) {
    const s = stripComments(read(f));
    for (const m of s.matchAll(/process\.env\.([A-Z0-9_]+)|process\.env\[["']([A-Z0-9_]+)["']\]/g)) {
      const k = m[1] || m[2];
      if (!env.has(k)) env.set(k, new Set());
      env.get(k).add(rel(f));
    }
    for (const m of s.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
      const h = m[1].toLowerCase();
      if (/localhost|example\.|w3\.org|vinculaterritorio\.cl$/.test(h)) continue;
      if (!hosts.has(h)) hosts.set(h, new Set());
      hosts.get(h).add(rel(f));
    }
    for (const m of s.matchAll(/\b(setInterval|@Cron|@Interval|CronJob|new\s+Worker|BullModule|Queue\(|webhook)\b/gi))
      async.push({ file: rel(f), token: m[1], line: s.slice(0, m.index).split("\n").length });
  }
  const toObj = (m) => Object.fromEntries([...m].sort().map(([k, v]) => [k, [...v].sort()]));
  return { env: toObj(env), external_hosts: toObj(hosts), async };
}

function w0(n, o) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, n), JSON.stringify(o, null, 2) + "\n"); }
const esc = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
const tbl = (head, rows) => [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.map(esc).join(" | ")} |`)].join("\n");

// ─────────────────────────────────────────────── ensamblado
const db = catalogo();
DB_TABLES = new Set([...(db?.tables || []).map((t) => t.name), ...(db?.views || []).map((v) => v.name)]);
if (!db) for (const t of migrations().expected_tables) DB_TABLES.add(t);

const api = apiInventory();
const oas = openapiInventory();
const mig = migrations();
const web = webInventory();
const deps = runtimeDeps();

const implKeys = new Set(api.routes.filter((r) => r.registered !== "NO REGISTRADO").map((r) => `${r.method} ${norm(r.path)}`));
const oasKeys = new Set(oas.ops.map((o) => `${o.method} ${norm(o.path)}`));
const webKeys = new Set(Object.keys(web.api_calls));
for (const r of api.routes) {
  const k = `${r.method} ${norm(r.path)}`;
  r.openapi = oasKeys.has(k) ? "IMPLEMENTED_DOCUMENTED" : "IMPLEMENTED_UNDOCUMENTED";
  r.used_by_web = webKeys.has(k) || webKeys.has(`? ${norm(r.path)}`);
  r.persistence = !r.tables.length ? "UNKNOWN" : r.ambiguous_calls.length ? "INFERRED_STATIC (resolución ambigua)" : "INFERRED_STATIC";
}
const documentedNotImpl = [...oasKeys].filter((k) => !implKeys.has(k)).sort();
const webCallsWithoutRoute = [...webKeys].filter((k) => !implKeys.has(k) && !(k.startsWith("? ") && [...implKeys].some((i) => i.endsWith(" " + k.slice(2))))).sort();

let rls = null;
let fk = null;
if (db) {
  const pols = new Map();
  for (const p of db.policies || []) { if (!pols.has(p.table)) pols.set(p.table, []); pols.get(p.table).push(p); }
  const grants = new Map((db.grants || []).filter((g) => g.grantee === "vt_app_runtime").map((g) => [g.table, g.privileges]));
  const direct = new Set(db.tables.filter((t) => t.rls && (pols.get(t.name) || []).some((p) => /vt_current_org/.test(`${p.using} ${p.check}`))).map((t) => t.name));
  const viaParent = new Map();
  for (let pass = 0; pass < 4; pass++)
    for (const t of db.tables) {
      if (!t.rls || direct.has(t.name) || viaParent.has(t.name)) continue;
      const parents = (pols.get(t.name) || []).flatMap((p) => [...`${p.using} ${p.check}`.matchAll(/FROM\s+(\w+)/g)].map((m) => m[1]));
      const ok = parents.length && parents.every((x) => direct.has(x) || viaParent.has(x));
      if (ok) viaParent.set(t.name, [...new Set(parents)].join(","));
    }
  rls = db.tables.map((t) => {
    const ps = pols.get(t.name) || [];
    const tenantPolicy = direct.has(t.name);
    return {
      table: t.name,
      has_organization_id: t.has_org,
      rls_enabled: t.rls,
      force_rls: t.force,
      policies: ps.map((p) => ({ name: p.name, cmd: p.cmd, roles: p.roles, using: p.using, with_check: p.check })),
      tenant_policy: tenantPolicy,
      runtime_grants: grants.get(t.name) || "",
      classification: !t.has_org && !t.rls ? "sin discriminador ni RLS"
        : t.has_org && !t.rls ? "DISCRIMINADOR SIN RLS"
          : t.rls && ps.length === 0 ? "RLS SIN POLÍTICAS (deniega todo salvo dueño/bypass)"
            : t.rls && !t.force ? "RLS SIN FORCE"
              : tenantPolicy ? "aislada por vt_current_org()"
                : viaParent.has(t.name) ? `aislada vía padre (${viaParent.get(t.name)})` : "RLS con condición distinta de vt_current_org()",
    };
  });
  const colNull = new Map(db.columns.map((c) => [`${c.table}.${c.column}`, c.nullable]));
  const uniqueSets = new Map();
  for (const u of db.unique_indexes || []) { if (!uniqueSets.has(u.table)) uniqueSets.set(u.table, []); if (!u.partial && !u.has_expr) uniqueSets.get(u.table).push(u.cols.join(",")); }
  const del = { a: "NO ACTION", r: "RESTRICT", c: "CASCADE", n: "SET NULL", d: "SET DEFAULT" };
  fk = db.constraints.filter((c) => c.type === "f").map((c) => {
    const nullable = c.cols.some((x) => colNull.get(`${c.table}.${x}`));
    const unique = (uniqueSets.get(c.table) || []).includes(c.cols.join(","));
    const pkCols = db.tables.find((t) => t.name === c.table)?.pk || "";
    const bridge = pkCols.split(",").length > 1 && pkCols.split(",").includes(c.cols[0]);
    return {
      from: c.table, columns: c.cols.join(","), to: c.ref_table, nullable, unique, on_delete: del[c.on_delete] || c.on_delete, name: c.name,
      cardinality: unique ? (nullable ? "0..1 : 1 (1:1 opcional)" : "1 : 1") : nullable ? "0..N : 0..1 (hijo opcional)" : "1..N : 1 (hijo obligatorio)",
      part_of_composite_pk: bridge,
    };
  });
}

const liveTables = db ? db.tables.map((t) => t.name) : mig.expected_tables;
const tableUsage = liveTables.map((t) => {
  const eps = api.routes.filter((r) => r.tables.includes(t));
  const inCode = codeFiles.some((f) => new RegExp(`\\b${t}\\b`).test(read(f)));
  return { table: t, endpoints: eps.map((r) => `${r.method} ${r.path}`), referenced_in_code: inCode };
});

const summary = {
  generated_at: new Date().toISOString(),
  database: db ? { name: db.database, version: db.server_version } : "NO CONSULTADA",
  api: {
    controllers_with_decorator: new Set(api.routes.map((r) => r.controller)).size,
    routes_total: api.routes.length,
    routes_registered_prod: api.routes.filter((r) => ["app.module", "via AuthModule"].includes(r.registered)).length,
    routes_test_only: api.routes.filter((r) => r.registered.startsWith("condicional")).length,
    routes_not_registered: api.routes.filter((r) => r.registered === "NO REGISTRADO").length,
    by_method: api.routes.reduce((a, r) => ((a[r.method] = (a[r.method] || 0) + 1), a), {}),
    with_policy: api.routes.filter((r) => r.policy).length,
    public_by_design: api.routes.filter((r) => r.auth === "pública por diseño").length,
    checked_in_controller: api.routes.filter((r) => r.auth === "comprobada en el controlador").length,
    open_unjustified: api.routes.filter((r) => r.auth === "ABIERTA SIN JUSTIFICAR").map((r) => `${r.method} ${r.path}`),
    duplicated_routes: Object.entries(api.routes.reduce((a, r) => { const k = `${r.method} ${norm(r.path)}`; (a[k] = a[k] || []).push(`${r.controller}.${r.handler} (${r.source_file}:${r.line}, política ${r.policy || "—"})`); return a; }, {})).filter(([, v]) => v.length > 1).map(([k, v]) => ({ route: k, handlers: v })),
    distinct_policies: [...new Set(api.routes.map((r) => r.policy).filter(Boolean))].sort(),
    openapi_ops: oas.ops.length,
    implemented_documented: api.routes.filter((r) => r.openapi === "IMPLEMENTED_DOCUMENTED").length,
    implemented_undocumented: api.routes.filter((r) => r.openapi === "IMPLEMENTED_UNDOCUMENTED" && r.registered !== "NO REGISTRADO" && !r.registered.startsWith("condicional")).length,
    documented_not_implemented: documentedNotImpl,
    persistence_traced: api.routes.filter((r) => r.tables.length).length,
    persistence_unknown: api.routes.filter((r) => !r.tables.length).length,
    writes_audit_traced: api.routes.filter((r) => r.writes_audit).length,
    referenced_in_tests: api.routes.filter((r) => r.referenced_in_tests).length,
    used_by_web: api.routes.filter((r) => r.used_by_web).length,
    web_calls_without_route: webCallsWithoutRoute,
  },
  db: db ? {
    tables: db.tables.length,
    views: (db.views || []).length,
    columns: db.columns.length,
    foreign_keys: fk.length,
    fk_nullable: fk.filter((x) => x.nullable).length,
    fk_one_to_one: fk.filter((x) => x.unique).length,
    unique_indexes: (db.unique_indexes || []).length,
    check_constraints: db.constraints.filter((c) => c.type === "c").length,
    functions: (db.functions || []).length,
    security_definer: (db.functions || []).filter((f) => f.secdef).map((f) => f.name),
    triggers: (db.triggers || []).length,
    indexes: db.tables.reduce((a, t) => a + t.indexes, 0),
    roles: db.roles,
    migrations_applied: (db.migrations || []).length,
    tables_without_endpoint: tableUsage.filter((t) => !t.endpoints.length).length,
    tables_not_referenced_in_code: tableUsage.filter((t) => !t.referenced_in_code).map((t) => t.table),
  } : "NO CONSULTADA",
  rls: rls ? {
    tables: rls.length,
    rls_enabled: rls.filter((r) => r.rls_enabled).length,
    force_rls: rls.filter((r) => r.force_rls).length,
    with_organization_id: rls.filter((r) => r.has_organization_id).length,
    policies: db.policies.length,
    isolated_by_vt_current_org: rls.filter((r) => r.classification === "aislada por vt_current_org()").length,
    isolated_via_parent: rls.filter((r) => r.classification.startsWith("aislada vía padre")).length,
    by_classification: rls.reduce((a, r) => ((a[r.classification] = (a[r.classification] || 0) + 1), a), {}),
    discriminator_without_rls: rls.filter((r) => r.classification === "DISCRIMINADOR SIN RLS").map((r) => r.table),
    rls_other_condition: rls.filter((r) => r.classification.startsWith("RLS con condición")).map((r) => r.table),
    rls_without_policies: rls.filter((r) => r.classification.startsWith("RLS SIN POLÍTICAS")).map((r) => r.table),
  } : "NO CONSULTADA",
  migrations: {
    files: mig.files.length,
    duplicated_numbers: Object.entries(mig.files.reduce((a, f) => ((a[f.file.slice(0, 4)] = (a[f.file.slice(0, 4)] || 0) + 1), a), {})).filter(([, n]) => n > 1).map(([k]) => k),
    missing_numbers: (() => { const ns = new Set(mig.files.map((f) => +f.file.slice(0, 4))); const max = Math.max(...ns); return [...Array(max).keys()].map((i) => i + 1).filter((n) => !ns.has(n)); })(),
    tables_ever_created: mig.ever_created.length,
    tables_expected_after_replay: mig.expected_tables.length,
    tables_dropped_or_renamed: mig.ever_created.filter((t) => !mig.expected_tables.includes(t)),
    expected_missing_in_db: db ? mig.expected_tables.filter((t) => !DB_TABLES.has(t)) : "NO CONSULTADA",
    in_db_not_in_migrations: db ? liveTables.filter((t) => !mig.ever_created.includes(t)).sort() : "NO CONSULTADA",
    objects_expected_missing_in_db: db ? {
      policies: mig.expected_policies.filter((p) => !db.policies.some((x) => x.name === p)),
      functions: mig.expected_functions.filter((p) => !db.functions.some((x) => x.name === p)),
      triggers: mig.expected_triggers.filter((p) => !db.triggers.some((x) => x.name === p)),
      views: mig.expected_views.filter((p) => !db.views.some((x) => x.name === p)),
    } : "NO CONSULTADA",
    objects_in_db_not_in_migrations: db ? {
      policies: db.policies.map((x) => x.name).filter((p) => !mig.expected_policies.includes(p)),
      functions: db.functions.map((x) => x.name).filter((p) => !mig.expected_functions.includes(p)),
      triggers: db.triggers.map((x) => x.name).filter((p) => !mig.expected_triggers.includes(p)),
      views: db.views.map((x) => x.name).filter((p) => !mig.expected_views.includes(p)),
    } : "NO CONSULTADA",
    files_without_receipt: db ? mig.files.map((f) => f.file).filter((f) => !(db.migrations || []).some((m) => m.name === f || m.name === f.replace(/\.sql$/, ""))) : "NO CONSULTADA",
    receipts_without_file: db ? (db.migrations || []).map((m) => m.name).filter((n) => !mig.files.some((f) => f.file === n || f.file === `${n}.sql`)) : "NO CONSULTADA",
    with_dynamic_sql: mig.files.filter((f) => f.dynamic_sql).map((f) => f.file),
  },
  web: {
    pages: web.routes.length,
    layouts: web.layouts.length,
    protected_pages: web.routes.filter((r) => r.group.includes("protected")).length,
    distinct_api_calls: Object.keys(web.api_calls).length,
    pages_without_api_calls: web.routes.filter((r) => !r.api_calls.length).map((r) => r.route),
  },
  runtime: {
    env_vars: Object.keys(deps.env).length,
    external_hosts: Object.keys(deps.external_hosts),
    async_mechanisms: deps.async.length,
  },
};

// ─────────────────────────────────────────────── traza inversa y permisos de página
const routeByKey = new Map(api.routes.map((r) => [`${r.method} ${norm(r.path)}`, r]));
for (const p of web.routes) {
  p.policies = [...new Set(p.api_calls.map((k) => routeByKey.get(k)?.policy).filter(Boolean))].sort();
  p.unmatched_calls = p.api_calls.filter((k) => !routeByKey.has(k) && !k.startsWith("? "));
}
const pagesByRoute = new Map();
for (const p of web.routes) for (const k of p.api_calls) { if (!pagesByRoute.has(k)) pagesByRoute.set(k, new Set()); pagesByRoute.get(k).add(p.route); }
const reverse = liveTables.map((t) => {
  const writers = api.routes.filter((r) => r.writes.includes(t));
  const readers = api.routes.filter((r) => r.tables.includes(t) && !r.writes.includes(t));
  const pages = new Set();
  for (const r of [...writers, ...readers]) for (const pg of pagesByRoute.get(`${r.method} ${norm(r.path)}`) || []) pages.add(pg);
  return { table: t, writers: writers.map((r) => `${r.method} ${r.path}`), readers: readers.map((r) => `${r.method} ${r.path}`), pages: [...pages].sort() };
});
summary.traceability = {
  tables_with_writer_route: reverse.filter((x) => x.writers.length).length,
  tables_only_read: reverse.filter((x) => !x.writers.length && x.readers.length).map((x) => x.table),
  tables_without_route: reverse.filter((x) => !x.writers.length && !x.readers.length).map((x) => x.table),
  tables_reaching_a_page: reverse.filter((x) => x.pages.length).length,
  routes_used_by_no_page: api.routes.filter((r) => !r.used_by_web).length,
  pages_calling_unknown_route: web.routes.filter((p) => p.unmatched_calls.length).map((p) => `${p.route}: ${p.unmatched_calls.join(", ")}`),
};

// ─────────────────────────────────────────────── atlas por clúster (desde clusters.json + catálogo)
let atlasMd = null;
if (db) {
  const cl = JSON.parse(read(path.join(ROOT, "docs/architecture/clusters.json"))).clusters;
  const clusterOf = new Map();
  const duplicated = [];
  for (const c of cl) for (const t of c.tablas) { if (clusterOf.has(t)) duplicated.push(t); clusterOf.set(t, c.id); }
  summary.atlas = {
    clusters: cl.length,
    unassigned: liveTables.filter((t) => !clusterOf.has(t)),
    duplicated,
    assigned_not_in_db: [...clusterOf.keys()].filter((t) => !DB_TABLES.has(t)),
  };
  const tinfo = new Map(db.tables.map((t) => [t.name, t]));
  const rlsOf = new Map(rls.map((r) => [r.table, r]));
  const origin = {};
  for (const f of mig.files) for (const t of f.tables_created) origin[t] = origin[t] || f.file;
  const fkCols = new Map();
  for (const x of fk) { if (!fkCols.has(x.from)) fkCols.set(x.from, new Set()); x.columns.split(",").forEach((c) => fkCols.get(x.from).add(c)); }
  const isBridge = (t) => { const pk = (tinfo.get(t)?.pk || "").split(","); return pk.length > 1 && pk.every((c) => fkCols.get(t)?.has(c)); };
  const klass = (t) => (isBridge(t) ? "puente" : cl.find((c) => c.id === clusterOf.get(t))?.clase || "externo");
  const checks = db.constraints.filter((c) => c.type === "c");
  const stateValues = (t) => checks
    .filter((c) => c.table === t && /\b(status|estado|state|fase|etapa|kind|tipo|visibility)\b/.test(c.def) && /ARRAY\[/.test(c.def))
    .map((c) => `${(c.def.match(/\(\((\w+)/) || [])[1] || "?"}: ${[...c.def.matchAll(/'([^']+)'::/g)].map((m) => m[1]).join(" · ")}`);
  const PII = /(email|full_name|phone|telefono|^rut$|_rut$|direccion|address|birth|nacimiento|ip_address|user_agent|^content$|sid_hash)/;
  const piiOf = (t) => db.columns.filter((c) => c.table === t && PII.test(c.column)).map((c) => c.column);
  const delRazon = (x) => x.unique ? (x.nullable ? "FK UNIQUE y nulable → 1:1 opcional" : "FK UNIQUE NOT NULL → 1:1")
    : x.nullable ? "FK nulable sin UNIQUE → hijo opcional, N del lado hijo" : "FK NOT NULL sin UNIQUE → N obligatorio del lado hijo";
  const card = (x) => (x.unique ? "1 : 1" : "N : 1");
  const classDefs = [
    "  classDef nucleo fill:#E8F1FA,stroke:#1F4E79,color:#1F4E79",
    "  classDef dominio fill:#EAF6EE,stroke:#1E6B3A,color:#1E6B3A",
    "  classDef puente fill:#FFF6E0,stroke:#8A5A00,color:#6B4600,stroke-dasharray:4 2",
    "  classDef catalogo fill:#F4F0FA,stroke:#5B3A8C,color:#5B3A8C",
    "  classDef plataforma fill:#FDECEC,stroke:#8C2F2F,color:#8C2F2F",
    "  classDef externo fill:#F3F4F6,stroke:#4B5563,color:#374151",
  ];
  const L = [];
  L.push("# Atlas de datos generado — NO EDITAR A MANO", "",
    `Generado por \`node scripts/inventario-arquitectura.mjs\` el ${summary.generated_at} desde el catálogo de \`${db.database}\` y \`docs/architecture/clusters.json\`.`,
    "Es el **modelo relacional físico**: tablas, PK, FK, nulabilidad, RLS. El modelo conceptual (MER) y el porqué están en `05-clusters-core.md` y `06-clusters-domain.md`.", "",
    "**Leyenda común.** Clase en la etiqueta y en el color: núcleo · dominio · puente (PK compuesta sólo de FK) · catálogo · plataforma · externo (tabla de otro clúster).",
    "Flecha = «tiene FK hacia»; el padre queda arriba. Línea sólida = FK NOT NULL; punteada = FK nulable. La cardinalidad y el `ON DELETE` están en la tabla de aristas, no dentro del nodo.", "");

  // D00
  const pairCount = new Map();
  for (const x of fk) {
    const a = clusterOf.get(x.from), b = clusterOf.get(x.to);
    if (!a || !b || a === b) continue;
    pairCount.set(`${a}>${b}`, (pairCount.get(`${a}>${b}`) || 0) + 1);
  }
  const intra = (id) => fk.filter((x) => clusterOf.get(x.from) === id && clusterOf.get(x.to) === id).length;
  L.push("## D00 — Mapa de clústeres", "", "**PREGUNTA:** ¿de qué bloques está hecha la base y cuál depende de cuál?", "",
    "**CÓMO LEERLO:** cada nodo es un clúster, no una tabla. Flecha A → B = «tablas de A tienen FK hacia tablas de B»; el número es cuántas FK. Arriba queda lo que no depende de nada.", "",
    "```mermaid", "flowchart BT");
  for (const c of cl) L.push(`  ${c.id}["${c.id} ${c.nombre}<br/>tipo: ${c.clase} · ${c.tablas.length} tablas"]:::${c.clase}`);
  for (const [k, n] of [...pairCount].sort()) { const [a, b] = k.split(">"); L.push(`  ${a} -->|"${n}"| ${b}`); }
  L.push(...classDefs, "```", "");
  L.push(tbl(["clúster", "tablas", "FK internas", "FK salientes", "RLS FORCE", "con organization_id", "migraciones de origen"],
    cl.map((c) => [`${c.id} ${c.nombre}`, c.tablas.length, intra(c.id), [...pairCount].filter(([k]) => k.startsWith(c.id + ">")).reduce((a, [, n]) => a + n, 0),
      c.tablas.filter((t) => rlsOf.get(t)?.force_rls).length, c.tablas.filter((t) => rlsOf.get(t)?.has_organization_id).length,
      [...new Set(c.tablas.map((t) => (origin[t] || "?").slice(0, 4)))].sort().join(", ")])), "",
    "**FUENTE:** `pg_constraint` (contype='f') de la base consultada + `clusters.json`.", "");

  // D-FK matriz
  L.push("## D-FK — Matriz de FK entre clústeres", "", "**PREGUNTA:** ¿qué clúster apunta a cuál, y cuánto?", "",
    "Fila = clúster que tiene la FK; columna = clúster al que apunta. Diagonal = FK internas.", "",
    tbl(["desde \\ hacia", ...cl.map((c) => c.id)], cl.map((a) => [a.id, ...cl.map((b) => (a.id === b.id ? intra(a.id) || "·" : pairCount.get(`${a.id}>${b.id}`) || "·"))])), "",
    "**FUENTE:** `generated/fk-inventory.json`.", "");

  for (const c of cl) {
    const own = c.tablas.filter((t) => DB_TABLES.has(t));
    const outFk = fk.filter((x) => own.includes(x.from));
    const extTables = [...new Set(outFk.map((x) => x.to).filter((t) => !own.includes(t)))];
    const collapse = own.length + extTables.length > 12;
    const nodeOf = (t) => (own.includes(t) ? t : collapse ? `ext_${clusterOf.get(t)}` : t);
    L.push(`## ${c.id} — ${c.nombre}`, "", `### Lienzo B — MR físico de ${c.id}`, "",
      `**PREGUNTA:** ¿qué tablas tiene ${c.nombre}, cuál es su PK y hacia dónde apuntan sus FK?`, "",
      `**CÓMO LEERLO:** ${own.length} tablas del clúster${extTables.length ? ` y ${collapse ? "los clústeres" : "las tablas"} externos a los que apuntan (gris)` : ""}. Dentro del nodo sólo PK y FK.`, "",
      "```mermaid", "flowchart BT");
    for (const t of own) {
      const fcols = [...(fkCols.get(t) || [])].filter((x) => !(tinfo.get(t).pk || "").split(",").includes(x));
      L.push(`  ${t}["${t}<br/>tipo: ${klass(t)}<br/>PK ${tinfo.get(t).pk || "—"}${fcols.length ? `<br/>FK ${fcols.join(", ")}` : ""}"]:::${klass(t)}`);
    }
    const extNodes = new Set(extTables.map(nodeOf));
    for (const n of extNodes) {
      const label = n.startsWith("ext_") ? `${n.slice(4)} ${cl.find((x) => x.id === n.slice(4)).nombre}<br/>tipo: externo (otro clúster)` : `${n}<br/>tipo: externo (${clusterOf.get(n)})`;
      L.push(`  ${n}["${label}"]:::externo`);
    }
    const agg = new Map();
    for (const x of outFk) {
      const k = `${x.from}>${nodeOf(x.to)}`;
      if (!agg.has(k)) agg.set(k, []);
      agg.get(k).push(x);
    }
    for (const [k, xs] of agg) {
      const [a, b] = k.split(">");
      const dotted = xs.every((x) => x.nullable);
      const lab = xs.length === 1 ? `${xs[0].columns} · ${card(xs[0])}` : `${xs.length} FK`;
      L.push(`  ${a} ${dotted ? "-.->" : "-->"}|"${lab}"| ${b}`);
    }
    L.push(...classDefs, "```", "", `**FUENTE:** catálogo de \`${db.database}\` · tablas creadas en ${[...new Set(own.map((t) => origin[t]))].join(", ")}.`, "");

    L.push(`### Lienzo C — Aristas de ${c.id}`, "", "Una fila por FK. Esta tabla es lo verificable; el dibujo es la vista.", "",
      tbl(["desde", "columna", "hacia", "nulable", "UNIQUE", "ON DELETE", "cardinalidad", "razonamiento", "tabla creada en", "confianza"],
        outFk.map((x) => [x.from, x.columns, x.to, x.nullable ? "sí" : "no", x.unique ? "sí" : "no", x.on_delete, card(x), delRazon(x), origin[x.from] || "?", "VERIFIED_DB"])), "");

    L.push(`### Lienzo D — Fichas de ${c.id}`, "");
    for (const t of own) {
      const r = rlsOf.get(t);
      const rv = reverse.find((x) => x.table === t);
      L.push(`#### \`${t}\``, "", "```text",
        `PK        ${tinfo.get(t).pk || "—"} · ${tinfo.get(t).columns} columnas · ${tinfo.get(t).indexes} índices`,
        `TENANT    ${r.has_organization_id ? "organization_id" : r.classification.startsWith("aislada vía padre") ? r.classification.replace("aislada ", "") : "no aplica: sin organization_id"}`,
        `CICLO     ${stateValues(t).join(" | ") || "sin máquina de estados en CHECK"}`,
        `PII       ${piiOf(t).join(", ") || "ninguna identificada por nombre de columna"} (INFERRED por nombre)`,
        `RLS       ${r.rls_enabled ? `${r.force_rls ? "FORCE" : "ENABLE sin FORCE"} · ${r.policies.map((p) => `${p.name}(${p.cmd})`).join(", ")}` : "sin RLS"} → ${r.classification}`,
        `GRANTS    vt_app_runtime: ${r.runtime_grants || "ninguno"}`,
        `ESCRIBEN  ${rv.writers.length} rutas${rv.writers.length ? ": " + rv.writers.slice(0, 6).join("; ") + (rv.writers.length > 6 ? "; …" : "") : ""}`,
        `LEEN      ${rv.readers.length} rutas${rv.readers.length ? ": " + rv.readers.slice(0, 6).join("; ") + (rv.readers.length > 6 ? "; …" : "") : ""}`,
        `PÁGINAS   ${rv.pages.join(", ") || "ninguna alcanzable"}`,
        `ORIGEN    db/migrations/${origin[t] || "?"}`,
        "```", "");
    }
  }
  atlasMd = L.join("\n");
}

// ─────────────────────────────────────────────── escritura
fs.mkdirSync(OUT, { recursive: true });
if (atlasMd) fs.writeFileSync(path.join(OUT, "ATLAS.md"), atlasMd);
w0("traceability.json", { summary: summary.traceability, tables: reverse, pages: web.routes.map((p) => ({ route: p.route, policies: p.policies, api_calls: p.api_calls })) });
const w = w0;
w("api-inventory.json", { summary: summary.api, routes: api.routes, public_by_design: api.sinPolitica, openapi: oas });
if (db) {
  w("db-inventory.json", { summary: summary.db, tables: db.tables, columns: db.columns, constraints: db.constraints, unique_indexes: db.unique_indexes, views: db.views, functions: db.functions, triggers: db.triggers, grants: db.grants, roles: db.roles, table_usage: tableUsage });
  w("fk-inventory.json", fk);
  w("rls-inventory.json", { summary: summary.rls, tables: rls });
}
w("migrations-inventory.json", { summary: summary.migrations, files: mig.files, receipts: db?.migrations || "NO CONSULTADA" });
w("web-inventory.json", { summary: summary.web, ...web });
w("runtime-inventory.json", { summary: summary.runtime, ...deps });
w("summary.json", summary);

// Markdown legible, sin prosa curada
const md = [];
md.push("# Inventario generado — NO EDITAR A MANO", "", `Generado por \`node scripts/inventario-arquitectura.mjs\` el ${summary.generated_at}. Base consultada: ${db ? `\`${db.database}\` (PostgreSQL ${db.server_version})` : "ninguna"}.`, "", "Todo lo de este archivo sale de código, migraciones o catálogo. La explicación curada vive en `docs/architecture/0*.md`.", "");
md.push("## Denominadores", "", "```json", JSON.stringify(summary, null, 2), "```", "");
md.push("## API — rutas", "", tbl(["método", "ruta", "política", "acceso", "OpenAPI", "tablas (grafo estático)", "audit", "web", "test", "origen"],
  api.routes.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method)).map((r) => [r.method, `\`${r.path}\``, r.policy || "—", r.auth, r.openapi === "IMPLEMENTED_DOCUMENTED" ? "sí" : "no", r.tables.join(", ") || "UNKNOWN", r.writes_audit ? "sí" : "—", r.used_by_web ? "sí" : "—", r.referenced_in_tests ? "sí" : "—", `${r.source_file}:${r.line}`])), "");
const byPolicy = new Map();
for (const r of api.routes) { const k = r.policy || `(sin política: ${r.auth})`; if (!byPolicy.has(k)) byPolicy.set(k, []); byPolicy.get(k).push(r); }
md.push("## API — rutas por política", "", tbl(["política", "rutas", "GET", "escritura", "rutas"],
  [...byPolicy].sort().map(([k, rs]) => [k, rs.length, rs.filter((r) => r.method === "GET").length, rs.filter((r) => r.method !== "GET").length, rs.map((r) => `${r.method} ${r.path.replace("/api/v1", "")}`).join("<br>")])), "");
md.push("## API — rutas duplicadas (mismo método y ruta)", "", summary.api.duplicated_routes.length ? summary.api.duplicated_routes.map((d) => `- \`${d.route}\`\n${d.handlers.map((h) => `  - ${h}`).join("\n")}`).join("\n") : "Ninguna.", "");
md.push("## API — en OpenAPI y sin implementación", "", documentedNotImpl.length ? documentedNotImpl.map((x) => `- \`${x}\``).join("\n") : "Ninguna.", "");
if (db) {
  md.push("## BD — tablas", "", tbl(["tabla", "PK", "cols", "organization_id", "RLS", "FORCE", "políticas", "clasificación", "grants vt_app_runtime", "endpoints que la tocan"],
    rls.map((r) => [r.table, db.tables.find((t) => t.name === r.table).pk, db.tables.find((t) => t.name === r.table).columns, r.has_organization_id ? "sí" : "—", r.rls_enabled ? "sí" : "—", r.force_rls ? "sí" : "—", r.policies.length, r.classification, r.runtime_grants, tableUsage.find((t) => t.table === r.table).endpoints.length])), "");
  md.push("## BD — claves foráneas", "", tbl(["desde", "columna", "hacia", "nulable", "UNIQUE", "ON DELETE", "cardinalidad"], fk.map((x) => [x.from, x.columns, x.to, x.nullable ? "sí" : "no", x.unique ? "sí" : "no", x.on_delete, x.cardinality])), "");
  md.push("## BD — políticas RLS", "", tbl(["tabla", "política", "cmd", "roles", "USING", "WITH CHECK"], db.policies.map((p) => [p.table, p.name, p.cmd, (p.roles || []).join(","), p.using, p.check])), "");
  md.push("## BD — funciones (sin las de extensiones)", "", tbl(["función", "args", "SECURITY DEFINER", "volatilidad", "lenguaje"], db.functions.map((f) => [f.name, f.args, f.secdef ? "SÍ" : "no", f.volatility, f.lang])), "");
  md.push("## BD — triggers", "", tbl(["tabla", "trigger", "función"], db.triggers.map((t) => [t.table, t.name, t.function])), "");
  md.push("## BD — vistas", "", tbl(["vista", "opciones"], db.views.map((v) => [v.name, (v.options || []).join(",")])), "");
  md.push("## BD — roles", "", tbl(["rol", "superusuario", "BYPASSRLS", "login", "miembro de"], db.roles.map((r) => [r.name, r.super, r.bypassrls, r.login, (r.member_of || []).join(",")])), "");
}
md.push("## Migraciones", "", tbl(["archivo", "crea tablas", "retira", "renombra", "políticas +/−", "funciones", "triggers", "RLS enable/force", "SQL dinámico"],
  mig.files.map((f) => [f.file, f.tables_created.join(", "), f.tables_dropped.join(", "), [...f.tables_renamed, ...f.columns_renamed].join(", "), `${f.policies_created.length}/${f.policies_dropped.length}`, f.functions.join(", "), f.triggers.join(", "), `${f.rls_enabled.length}/${f.rls_forced.length}`, f.dynamic_sql ? "sí" : ""])), "");
md.push("## Front — páginas", "", tbl(["ruta", "grupo", "llamadas API alcanzables (imports ≤4 niveles)", "archivo"], web.routes.sort((a, b) => a.route.localeCompare(b.route)).map((r) => [r.route, r.group, r.api_calls.join("<br>") || "—", r.file])), "");
md.push("## Entorno — variables leídas por código", "", tbl(["variable", "archivos"], Object.entries(deps.env).map(([k, v]) => [k, v.join(", ")])), "");
md.push("## Hosts externos citados en código", "", tbl(["host", "archivos"], Object.entries(deps.external_hosts).map(([k, v]) => [k, v.join(", ")])), "");
md.push("## Mecanismos asíncronos detectados", "", deps.async.length ? tbl(["archivo", "línea", "token"], deps.async.map((a) => [a.file, a.line, a.token])) : "Ninguno.", "");
fs.writeFileSync(path.join(OUT, "INVENTARIO.md"), md.join("\n"));
console.log(JSON.stringify({ api: { total: summary.api.routes_total, undocumented: summary.api.implemented_undocumented, persistence_unknown: summary.api.persistence_unknown, open_unjustified: summary.api.open_unjustified.length }, db: db ? { tables: summary.db.tables, fks: summary.db.foreign_keys } : null, rls: db ? summary.rls.by_classification : null, web: summary.web.pages }, null, 2));
