#!/usr/bin/env node
// Genera MER_REAL.md, MR_REAL.md e INVENTARIO_TABLAS.md del veredicto del modelo
// de datos real (#298). No explica: cuenta y dibuja lo que hay.
//
// Entradas, todas mecánicas salvo una:
//   · docs/architecture/generated/{db,fk,rls}-inventory.json y traceability.json
//     (catálogo de PostgreSQL y grafo de rutas; se regeneran con `pnpm docs:inventario`)
//   · docs/architecture/clusters.json (a qué clúster pertenece cada tabla)
//   · el recuento exacto de filas, que se consulta aquí (SELECT count(*), sólo lectura)
//   · apps/api/src y packages/*/src: dónde nombra el código cada tabla (fichero:línea)
//   · tablas.json — LO ÚNICO CURADO: propósito, veredicto, reparo e issue por tabla.
//
// Uso:  node docs/datos/MODELO_REAL_2026-10-02/generar.mjs            escribe los tres ficheros
//       node docs/datos/MODELO_REAL_2026-10-02/generar.mjs --comprobar  no escribe; sale 1 si
//           la cobertura no es total o si lo escrito ya no coincide con el catálogo
// Sale 1 si alguna tabla o vista del catálogo no tiene veredicto, o si tablas.json
// nombra algo que no existe. Sale 2 si no hay base (NO MEDIDO).
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(AQUI, "../../..");
const GEN = path.join(ROOT, "docs/architecture/generated");
const COMPROBAR = process.argv.includes("--comprobar");
const PSQL =
  process.env.VT_INV_PSQL ||
  "docker exec -i -e PGOPTIONS=-cdefault_transaction_read_only=on vt_postgres psql -U postgres -d vt -At";
const json = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const rel = (p) => path.relative(ROOT, p).split(path.sep).join("/");

const db = json(path.join(GEN, "db-inventory.json"));
const fks = json(path.join(GEN, "fk-inventory.json"));
const rls = json(path.join(GEN, "rls-inventory.json"));
const traza = json(path.join(GEN, "traceability.json"));
const resumen = json(path.join(GEN, "summary.json"));
const clusters = json(path.join(ROOT, "docs/architecture/clusters.json")).clusters;
const curado = json(path.join(AQUI, "tablas.json"));

// ─────────────────────────────────────────────── filas exactas (sólo lectura)
const SQL_FILAS = `
select json_build_object(
  'base', current_database(),
  'solo_lectura', current_setting('transaction_read_only'),
  'servidor', coalesce(host(inet_server_addr()), 'socket local'),
  'version', current_setting('server_version'),
  'filas', (select json_object_agg(c.relname,
      (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text::bigint)
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')),
  'vistas', (select json_object_agg(c.relname, pg_get_viewdef(c.oid, true))
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm')),
  'indices', (select json_object_agg(t, n) from (select tablename t, count(*) n from pg_indexes where schemaname = 'public' group by 1) x)
);`;
let base;
try {
  base = JSON.parse(execSync(PSQL, { input: SQL_FILAS, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).trim());
} catch (e) {
  console.error("NO MEDIDO: sin acceso a la base —", String(e.message).split("\n")[0]);
  process.exit(2);
}
if (base.base !== db.database?.name && db.summary?.database && base.base !== db.summary.database)
  console.error(`aviso: las filas salen de «${base.base}» y el inventario de otra base`);

// ─────────────────────────────────────────────── modelo en memoria
const tablas = db.tables.map((t) => t.name).sort();
const vistas = db.views.map((v) => v.name).sort();
const T = new Map(db.tables.map((t) => [t.name, t]));
const colsDe = new Map();
for (const c of db.columns) (colsDe.get(c.table) ?? colsDe.set(c.table, []).get(c.table)).push(c);
const consDe = new Map();
for (const c of db.constraints) (consDe.get(c.table) ?? consDe.set(c.table, []).get(c.table)).push(c);
const rlsDe = new Map(rls.tables.map((r) => [r.table, r]));
const trazaDe = new Map(traza.tables.map((r) => [r.table, r]));
const clusterDe = new Map();
for (const c of clusters) for (const t of c.tablas) clusterDe.set(t, c);
const trgDe = new Map();
for (const g of db.triggers) (trgDe.get(g.table) ?? trgDe.set(g.table, []).get(g.table)).push(g);

// distancia en saltos de FK (sin dirección) desde need
const vecinos = new Map(tablas.map((t) => [t, new Set()]));
for (const f of fks) if (f.from !== f.to) { vecinos.get(f.from).add(f.to); vecinos.get(f.to).add(f.from); }
const dist = new Map([["need", 0]]);
for (let cola = ["need"]; cola.length; ) {
  const t = cola.shift();
  for (const v of vecinos.get(t)) if (!dist.has(v)) { dist.set(v, dist.get(t) + 1); cola.push(v); }
}
const saltos = (t) => (dist.has(t) ? String(dist.get(t)) : "∞");
const porDistancia = [...tablas].sort((a, b) => (dist.get(a) ?? 99) - (dist.get(b) ?? 99) || a.localeCompare(b));

// puente N:M: PK de dos o más columnas, todas ellas FK, hacia exactamente dos madres
const pkCols = (t) => (T.get(t).pk ? T.get(t).pk.split(",") : []);
function puente(t) {
  const pk = pkCols(t);
  if (pk.length < 2) return null;
  const madres = new Set();
  for (const col of pk) {
    const f = fks.filter((x) => x.from === t && x.columns.split(",").includes(col));
    if (!f.length) return null;
    f.forEach((x) => { if (x.to !== "organization" || pk.length === 2) madres.add(x.to); });
  }
  return madres.size === 2 ? [...madres] : null;
}

// referencias polimórficas: par <x>_type / <x>_id sin FK
function polimorficas(t) {
  const cols = colsDe.get(t).map((c) => c.column);
  const out = [];
  for (const tipo of cols.filter((c) => c.endsWith("_type"))) {
    const id = tipo.replace(/_type$/, "_id");
    if (!cols.includes(id)) continue;
    if (fks.some((f) => f.from === t && f.columns.split(",").includes(id))) continue;
    const chk = (consDe.get(t) || []).find((c) => c.type === "c" && c.def.includes(`${tipo} = ANY`));
    const valores = chk ? [...chk.def.matchAll(/'([^']+)'::text/g)].map((m) => m[1]) : null;
    out.push({ tipo, id, valores });
  }
  return out;
}

// ─────────────────────────────────────────────── dónde nombra el código cada tabla
function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".next", "dist"].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, acc);
    else if (p.endsWith(".ts") && !p.endsWith(".d.ts")) acc.push(p);
  }
  return acc;
}
const esPrueba = (p) => /\.(test|spec)\.ts$|\.bak$|[\\/](mocks|pruebas|demo|__tests__)[\\/]/.test(p);
const sinComentarios = (s) =>
  s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (m, a) => a + " ".repeat(m.length - a.length));
const fuentes = [
  ...walk(path.join(ROOT, "apps/api/src")),
  ...fs.readdirSync(path.join(ROOT, "packages"), { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => walk(path.join(ROOT, "packages", d.name, "src"))),
].filter((p) => !esPrueba(p));
const objetos = new Set([...tablas, ...vistas]);
const uso = new Map([...objetos].map((o) => [o, { escribe: [], lee: [], nombra: [] }]));
const RE_ESCRIBE = /\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(?:ONLY\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi;
const RE_LEE = /\b(FROM|JOIN)\s+(?:ONLY\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi;
const RE_NOMBRA = /["'`]([a-z_][a-z0-9_]*)["'`]/g;
for (const f of fuentes) {
  const src = sinComentarios(fs.readFileSync(f, "utf8"));
  const linea = (i) => src.slice(0, i).split("\n").length;
  const escritas = new Set();
  for (const m of src.matchAll(RE_ESCRIBE)) {
    if (!objetos.has(m[2])) continue;
    if (/^UPDATE$/i.test(m[1]) && !/^\s+(?:AS\s+)?(?:[a-z_]\w*\s+)?SET\b/i.test(src.slice(m.index + m[0].length, m.index + m[0].length + 40))) continue;
    const verbo = m[1].toUpperCase().split(/\s+/)[0];
    uso.get(m[2]).escribe.push({ sitio: `${rel(f)}:${linea(m.index)}`, verbo });
    if (verbo === "DELETE") escritas.add(m.index + m[0].length);
  }
  for (const m of src.matchAll(RE_LEE)) {
    if (!objetos.has(m[2])) continue;
    if (/DELETE\s+$/i.test(src.slice(Math.max(0, m.index - 10), m.index))) continue;
    uso.get(m[2]).lee.push({ sitio: `${rel(f)}:${linea(m.index)}` });
  }
  for (const m of src.matchAll(RE_NOMBRA)) {
    if (!objetos.has(m[1])) continue;
    uso.get(m[1]).nombra.push({ sitio: `${rel(f)}:${linea(m.index)}` });
  }
}
const enApi = (l) => l.filter((x) => x.sitio.startsWith("apps/api/"));
const lista = (l, max = 6) => {
  if (!l.length) return "ninguno";
  const u = [...new Map(l.map((x) => [x.sitio, x])).values()];
  const cab = u.slice(0, max).map((x) => `\`${x.sitio}\`${x.verbo ? ` (${x.verbo})` : ""}`).join(" · ");
  return u.length > max ? `${cab} · … (${u.length} sitios)` : `${cab} (${u.length} ${u.length === 1 ? "sitio" : "sitios"})`;
};

// ─────────────────────────────────────────────── cobertura del veredicto
const VEREDICTOS = ["correcta", "con reparo", "sin uso", "legado"];
const faltan = [...objetos].filter((o) => !curado[o]);
const sobran = Object.keys(curado).filter((o) => !o.startsWith("_") && !objetos.has(o));
const malos = Object.entries(curado).filter(([k, v]) => !k.startsWith("_") && !VEREDICTOS.includes(v.veredicto)).map(([k]) => k);
const cubiertas = tablas.filter((t) => curado[t] && VEREDICTOS.includes(curado[t].veredicto)).length;
const vistasCubiertas = vistas.filter((t) => curado[t] && VEREDICTOS.includes(curado[t].veredicto)).length;

// ─────────────────────────────────────────────── piezas de texto
const hoy = "02-10-2026";
const CABECERA = (titulo) =>
  `# ${titulo}\n\n> **GENERADO — no editar a mano.** \`node docs/datos/MODELO_REAL_2026-10-02/generar.mjs\`.\n` +
  `> Base medida: \`${base.base}\` en el contenedor local \`vt_postgres\` (${base.servidor}, PostgreSQL ${base.version}, sesión de sólo lectura = ${base.solo_lectura}), el ${hoy}.\n` +
  `> Catálogo: \`docs/architecture/generated/\` (\`pnpm docs:inventario\`). Producción **no** se consultó.\n`;
const rlsTexto = (t) => {
  const r = rlsDe.get(t);
  if (!r?.rls_enabled) return `sin RLS${r?.has_organization_id ? " (tiene `organization_id`)" : ""}`;
  return `ENABLE${r.force_rls ? " + FORCE" : " (sin FORCE)"} · ${r.policies.map((p) => `\`${p.name}\` (${p.cmd})`).join(", ")}`;
};
const card = (f) => `${f.nullable ? "|o" : "||"}--${f.unique ? "o|" : "o{"}`;
const aristaMer = (f) => `  ${f.to} ${card(f)} ${f.from} : "${f.columns}"`;

function diagrama(nodos, titulo) {
  const set = new Set(nodos);
  const lineas = [];
  const puentes = nodos.map((t) => [t, puente(t)]).filter(([, m]) => m && m.every((x) => set.has(x)));
  const esPuente = new Set(puentes.map(([t]) => t));
  for (const [t, [a, b]] of puentes) lineas.push(`  ${a} }o--o{ ${b} : "N:M vía ${t}"`);
  for (const f of fks) {
    if (!set.has(f.from) || !set.has(f.to) || esPuente.has(f.from)) continue;
    lineas.push(aristaMer(f));
  }
  const usados = new Set(lineas.flatMap((l) => l.trim().split(/\s+/).filter((w) => set.has(w))));
  const sueltos = nodos.filter((n) => !usados.has(n) && !esPuente.has(n));
  return { texto: "```mermaid\nerDiagram\n" + [...new Set(lineas)].join("\n") + (sueltos.length ? "\n" + sueltos.map((s) => `  ${s}`).join("\n") : "") + "\n```", puentes: [...esPuente], sueltos, titulo };
}

// ─────────────────────────────────────────────── MER_REAL.md
function mer() {
  const o = [CABECERA("MER real — de la necesidad hacia afuera")];
  o.push(
    "Modelo entidad-relación **tal como lo sostiene el catálogo**: sólo aparece una relación si hay una clave foránea que la obliga. " +
      "La cardinalidad se deduce de la clave: columna NOT NULL → exactamente una madre (`||`); nulable → cero o una (`|o`); " +
      "columna única → a lo sumo una hija (`o|`); si no, cero o muchas (`o{`). Una tabla cuya clave primaria son sólo dos claves foráneas se dibuja como relación N:M. " +
      "Lo que el esquema **no** obliga (referencias por par tipo/id, columnas sin clave) va en tablas aparte: no son relaciones, son convenciones del código.\n",
  );
  o.push(`**Denominador:** ${tablas.length} tablas, ${vistas.length} vistas, ${fks.length} claves foráneas (${fks.filter((f) => f.nullable).length} nulables, ${fks.filter((f) => f.columns.includes(",")).length} compuestas).\n`);

  // anillos
  o.push("## 1. Anillos: a cuántos saltos de clave foránea queda cada tabla de `need`\n");
  o.push("| Saltos | Tablas | Cuáles |\n|---|---|---|");
  const anillos = new Map();
  for (const t of tablas) (anillos.get(saltos(t)) ?? anillos.set(saltos(t), []).get(saltos(t))).push(t);
  for (const k of [...anillos.keys()].sort()) o.push(`| ${k} | ${anillos.get(k).length} | ${anillos.get(k).map((t) => `\`${t}\``).join(", ")} |`);
  o.push(
    "\n«∞» = ninguna cadena de claves foráneas la une con `need`. El salto 2 es tan ancho porque `organization` y `vt_identity` son madres de casi todo: " +
      "estar a dos saltos por esa vía no dice que la tabla tenga que ver con la necesidad. La lectura útil es la del apartado 3.\n",
  );

  // primer anillo
  const anillo1 = ["need", ...tablas.filter((t) => dist.get(t) === 1)];
  o.push("## 2. La necesidad y su primer anillo\n");
  o.push(diagrama(anillo1).texto + "\n");
  o.push("| Hija | Columnas | Madre | ¿Nulable? | ¿Única? | Al borrar la madre | Cardinalidad |\n|---|---|---|---|---|---|---|");
  for (const f of fks.filter((f) => f.from === "need" || f.to === "need"))
    o.push(`| \`${f.from}\` | \`${f.columns}\` | \`${f.to}\` | ${f.nullable ? "sí" : "no"} | ${f.unique ? "sí" : "no"} | ${f.on_delete} | ${f.cardinality} |`);
  o.push("\n### Lo que apunta a la necesidad **sin** clave foránea\n");
  o.push("| Tabla | Par de columnas | Tipos que admite el CHECK | ¿Admite `need`? |\n|---|---|---|---|");
  for (const t of tablas)
    for (const p of polimorficas(t))
      o.push(`| \`${t}\` | \`${p.tipo}\` / \`${p.id}\` | ${p.valores ? p.valores.join(" · ") : "**sin CHECK: cualquier texto**"} | ${p.valores ? (p.valores.includes("need") ? "sí" : "no") : "por convención del código"} |`);
  o.push("\nNinguna de estas filas tiene integridad referencial: si la necesidad se borra, la fila queda apuntando a nada, y el motor no impide escribir un `subject_id` que no exista o que sea de otro tipo.\n");

  // cadena de valor
  const cadena = ["need", "challenge", "challenge_taxonomy", "capability_taxonomy", "match_candidate", "capability", "collaboration_invitation", "project", "project_organization", "funding_application", "agreement_project", "agreement"].filter((t) => objetos.has(t));
  o.push("## 3. De la necesidad al proyecto: la cadena que sí sostiene el esquema\n");
  o.push(diagrama(cadena).texto + "\n");
  o.push("| Hija | Columnas | Madre | ¿Nulable? | Al borrar la madre |\n|---|---|---|---|---|");
  for (const f of fks.filter((f) => cadena.includes(f.from) && cadena.includes(f.to)))
    o.push(`| \`${f.from}\` | \`${f.columns}\` | \`${f.to}\` | ${f.nullable ? "sí" : "no"} | ${f.on_delete} |`);
  o.push("");

  // por clúster
  o.push("## 4. Por clúster (los 12 de `docs/architecture/clusters.json`)\n");
  for (const c of clusters) {
    const d = diagrama(c.tablas);
    o.push(`### ${c.id} — ${c.nombre} (${c.tablas.length} tablas)\n`);
    o.push(d.texto + "\n");
    if (d.puentes.length) o.push(`Puentes N:M: ${d.puentes.map((t) => `\`${t}\``).join(", ")}.`);
    if (d.sueltos.length) o.push(`Sin relación dentro del clúster: ${d.sueltos.map((t) => `\`${t}\``).join(", ")}.`);
    const fuera = fks.filter((f) => c.tablas.includes(f.from) && !c.tablas.includes(f.to));
    const resumenFuera = new Map();
    for (const f of fuera) resumenFuera.set(f.to, (resumenFuera.get(f.to) || 0) + 1);
    o.push(`Claves hacia otros clústeres: ${fuera.length ? [...resumenFuera].sort((a, b) => b[1] - a[1]).map(([t, n]) => `\`${t}\` ×${n}`).join(", ") : "ninguna"}.\n`);
  }
  return o.join("\n") + "\n";
}

// ─────────────────────────────────────────────── MR_REAL.md
function mr() {
  const o = [CABECERA("MR real — esquema relacional físico, tabla por tabla")];
  o.push("Orden: saltos de clave foránea desde `need`, luego alfabético. Cada tabla trae columnas, claves, restricciones, RLS y filas medidas.\n");
  o.push(`**Denominador:** ${tablas.length} tablas · ${db.columns.length} columnas · ${fks.length} claves foráneas · ${db.constraints.filter((c) => c.type === "c").length} CHECK · ${rls.summary.rls_enabled} con RLS (${rls.summary.force_rls} con FORCE) · ${rls.summary.policies} políticas · ${db.triggers.length} triggers · ${vistas.length} vistas.\n`);
  for (const t of porDistancia) {
    const cons = consDe.get(t) || [];
    const pk = cons.find((c) => c.type === "p");
    o.push(`## \`${t}\`\n`);
    o.push(`Saltos desde \`need\`: ${saltos(t)} · clúster ${clusterDe.get(t)?.id ?? "sin clasificar"} · **${base.filas[t]} filas** · ${base.indices[t] ?? 0} índices · RLS: ${rlsTexto(t)}\n`);
    o.push("| Columna | Tipo | Nulo | Por defecto |\n|---|---|---|---|");
    for (const c of colsDe.get(t)) o.push(`| \`${c.column}\` | ${c.type} | ${c.nullable ? "sí" : "no"} | ${c.default ? "`" + c.default.replace(/\|/g, "\\|").slice(0, 90) + (c.default.length > 90 ? "…" : "") + "`" : ""} |`);
    o.push("");
    o.push(`- **PK:** ${pk ? "`" + pk.def.replace("PRIMARY KEY ", "") + "`" : "**no tiene**"}`);
    const uq = [...cons.filter((c) => c.type === "u").map((c) => `\`${c.name}\` ${c.def.replace("UNIQUE ", "")}`), ...db.unique_indexes.filter((u) => u.table === t && !cons.some((c) => c.name === u.index)).map((u) => `\`${u.index}\` (${u.cols.join(", ")})${u.partial ? " parcial" : ""}${u.has_expr ? " con expresión" : ""}`)];
    if (uq.length) o.push(`- **Únicas:** ${uq.join(" · ")}`);
    const out = cons.filter((c) => c.type === "f");
    if (out.length) { o.push("- **FK salientes:**"); for (const c of out) o.push(`  - \`${c.name}\`: ${c.def.replace("FOREIGN KEY ", "")}`); }
    const ent = fks.filter((f) => f.to === t);
    if (ent.length) o.push(`- **FK entrantes (${ent.length}):** ${ent.map((f) => `\`${f.from}.${f.columns}\``).join(", ")}`);
    const chk = cons.filter((c) => c.type === "c");
    if (chk.length) { o.push(`- **CHECK (${chk.length}):**`); for (const c of chk) o.push(`  - \`${c.name}\`: \`${c.def.replace(/^CHECK /, "").replace(/\|/g, "\\|")}\``); }
    const tr = trgDe.get(t) || [];
    if (tr.length) o.push(`- **Triggers:** ${tr.map((g) => `\`${g.name}\` → \`${g.function}()\``).join(", ")}`);
    const r = rlsDe.get(t);
    if (r?.policies?.length) { o.push("- **Políticas:**"); for (const p of r.policies) o.push(`  - \`${p.name}\` (${p.cmd}) USING \`${(p.using ?? "—").replace(/\s+/g, " ")}\`${p.with_check ? ` WITH CHECK \`${p.with_check.replace(/\s+/g, " ")}\`` : ""}`); }
    o.push(`- **Privilegios de \`vt_app_runtime\`:** ${r?.runtime_grants || "ninguno"}\n`);
  }
  o.push("## Vistas\n");
  for (const v of vistas) {
    const opt = db.views.find((x) => x.name === v).options;
    o.push(`### \`${v}\`\n\n${base.filas[v]} filas · opciones: ${opt ? opt.join(", ") : "ninguna (**sin `security_invoker`**: se evalúa con los privilegios de su dueño)"}\n\n\`\`\`sql\n${base.vistas[v].trim()}\n\`\`\`\n`);
  }
  return o.join("\n") + "\n";
}

// ─────────────────────────────────────────────── INVENTARIO_TABLAS.md
function inventario() {
  const o = [CABECERA("Inventario de tablas y vistas con veredicto")];
  const cuenta = (v) => [...objetos].filter((x) => curado[x]?.veredicto === v).length;
  o.push(`**Cobertura: ${cubiertas} de ${tablas.length} tablas y ${vistasCubiertas} de ${vistas.length} vistas con veredicto.** ` + VEREDICTOS.map((v) => `${v}: ${cuenta(v)}`).join(" · ") + ".\n");
  o.push(`Tablas con cero filas en la base local: ${tablas.filter((t) => base.filas[t] === 0).length} de ${tablas.length}. Una tabla vacía en local no está «sin uso»: «sin uso» es que ningún código de \`apps/api\` ni de \`packages\` la escribe ni la lee.\n`);
  o.push("Propósito, veredicto, reparo e issue son **curados** (`tablas.json`). Todo lo demás sale del catálogo, del recuento y de una búsqueda de `INSERT INTO` / `UPDATE … SET` / `DELETE FROM` / `FROM` / `JOIN` sobre el código que no es de prueba. La búsqueda es estática: no ve SQL cuyo nombre de tabla se arma en tiempo de ejecución (esas menciones van en «nombra»).\n");
  o.push("| Tabla | Clúster | Saltos | Filas | PK | RLS | Rutas que escriben / leen | Veredicto | Issue |\n|---|---|---|---|---|---|---|---|---|");
  for (const t of porDistancia) {
    const r = rlsDe.get(t), tr = trazaDe.get(t), c = curado[t] || {};
    o.push(`| \`${t}\` | ${clusterDe.get(t)?.id ?? "?"} | ${saltos(t)} | ${base.filas[t]} | ${T.get(t).pk ? "`" + T.get(t).pk + "`" : "**sin PK**"} | ${r?.rls_enabled ? (r.force_rls ? "FORCE" : "ENABLE") + ` · ${r.policies.length}` : "no"} | ${tr?.writers.length ?? 0} / ${tr?.readers.length ?? 0} | ${c.veredicto ?? "**SIN VEREDICTO**"} | ${c.issue ?? "—"} |`);
  }
  for (const v of vistas) o.push(`| \`${v}\` (vista) | — | — | ${base.filas[v]} | — | ${db.views.find((x) => x.name === v).options ? "security_invoker" : "**sin security_invoker**"} | — | ${curado[v]?.veredicto ?? "**SIN VEREDICTO**"} | ${curado[v]?.issue ?? "—"} |`);
  o.push("\n## Fichas\n");
  for (const t of [...porDistancia, ...vistas]) {
    const c = curado[t] || {}, u = uso.get(t), tr = trazaDe.get(t), esVista = vistas.includes(t);
    o.push(`### \`${t}\`${esVista ? " (vista)" : ""} — ${c.veredicto ?? "SIN VEREDICTO"}\n`);
    o.push(`- **Propósito:** ${c.proposito ?? "—"}`);
    if (!esVista) {
      const cons = consDe.get(t) || [];
      o.push(`- **Claves:** PK ${T.get(t).pk ? "`" + T.get(t).pk + "`" : "**no tiene**"} · ${cons.filter((x) => x.type === "f").length} FK salientes (${fks.filter((f) => f.from === t).map((f) => `\`${f.columns}\`→\`${f.to}\``).join(", ") || "ninguna"}) · ${fks.filter((f) => f.to === t).length} entrantes`);
      o.push(`- **RLS:** ${rlsTexto(t)} · privilegios de \`vt_app_runtime\`: ${rlsDe.get(t)?.runtime_grants || "ninguno"}`);
    }
    o.push(`- **Filas (local):** ${base.filas[t]}`);
    o.push(`- **Escribe (\`apps/api\`):** ${lista(enApi(u.escribe))}${u.escribe.length > enApi(u.escribe).length ? ` · en \`packages\`: ${lista(u.escribe.filter((x) => !x.sitio.startsWith("apps/api/")), 3)}` : ""}`);
    o.push(`- **Lee (\`apps/api\`):** ${lista(enApi(u.lee))}${u.lee.length > enApi(u.lee).length ? ` · en \`packages\`: ${lista(u.lee.filter((x) => !x.sitio.startsWith("apps/api/")), 3)}` : ""}`);
    if (!u.escribe.length && !u.lee.length) o.push(`- **Nombra (SQL armado o listas):** ${lista(u.nombra, 4)}`);
    if (tr) o.push(`- **Rutas:** ${tr.writers.length} escriben, ${tr.readers.length} leen, ${tr.pages.length} páginas la alcanzan`);
    if (c.reparo) o.push(`- **Reparo:** ${c.reparo}`);
    o.push(`- **Issue:** ${c.issue ?? "—"}\n`);
  }
  return o.join("\n") + "\n";
}

// ─────────────────────────────────────────────── salida
const salidas = { "MER_REAL.md": mer(), "MR_REAL.md": mr(), "INVENTARIO_TABLAS.md": inventario() };
let desfasados = [];
for (const [n, texto] of Object.entries(salidas)) {
  const p = path.join(AQUI, n);
  if (COMPROBAR) {
    const actual = fs.existsSync(p) ? fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n") : "";
    if (actual !== texto) desfasados.push(n);
  } else fs.writeFileSync(p, texto);
}
const sinCodigo = tablas.filter((t) => !uso.get(t).escribe.length && !uso.get(t).lee.length);
console.log(JSON.stringify({
  base: base.base, servidor: base.servidor, solo_lectura: base.solo_lectura,
  tablas: tablas.length, vistas: vistas.length, claves_foraneas: fks.length,
  cobertura_tablas: `${cubiertas} de ${tablas.length}`, cobertura_vistas: `${vistasCubiertas} de ${vistas.length}`,
  veredictos: Object.fromEntries(VEREDICTOS.map((v) => [v, [...objetos].filter((x) => curado[x]?.veredicto === v).length])),
  sin_veredicto: faltan, en_tablas_json_y_no_en_la_base: sobran, veredicto_fuera_de_vocabulario: malos,
  tablas_vacias_en_local: tablas.filter((t) => base.filas[t] === 0).length,
  tablas_sin_sql_estatico_en_el_codigo: sinCodigo,
  ficheros_de_codigo_leidos: fuentes.length,
  desfasados_respecto_del_catalogo: COMPROBAR ? desfasados : "no comprobado (modo escritura)",
}, null, 2));
process.exit(faltan.length || sobran.length || malos.length || desfasados.length ? 1 : 0);
