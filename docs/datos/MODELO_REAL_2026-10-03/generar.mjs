#!/usr/bin/env node
// Genera MER_REAL.md y MR_REAL.md desde el CATÁLOGO de PostgreSQL (#298).
//
// No lee migraciones ni documentos: sólo pg_catalog de la base que se le dé. Lo
// único curado que usa es docs/architecture/clusters.json, para poner nombre a
// los grupos. Si una tabla del catálogo no sale en los dos archivos, falla: la
// cobertura se comprueba, no se declara.
//
//   node docs/datos/MODELO_REAL_2026-10-03/generar.mjs
//   MODELO_PSQL="psql <url>" node docs/datos/MODELO_REAL_2026-10-03/generar.mjs   (otra base)

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, "..", "..", "..");
const orden = (process.env.MODELO_PSQL ?? "docker exec -i vt_postgres psql -U postgres -d vt_modelo_298").split(" ");

const consulta = (sql) => {
  const salida = execFileSync(orden[0], [...orden.slice(1), "-X", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(salida.trim() || "null") ?? [];
};

const NS = "'public'::regnamespace";

const base = consulta(`SELECT json_build_object('nombre', current_database(), 'version', current_setting('server_version'),
  'esquemas', (SELECT json_agg(nspname ORDER BY nspname) FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema'))`);

const tablas = consulta(`SELECT json_agg(t ORDER BY t.nombre) FROM (
  SELECT c.relname AS nombre, c.relrowsecurity AS rls, c.relforcerowsecurity AS force,
         (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS politicas,
         (SELECT json_agg(json_build_object('nombre', a.attname, 'tipo', format_type(a.atttypid, a.atttypmod),
                   'nulable', NOT a.attnotnull, 'generada', a.attgenerated <> '') ORDER BY a.attnum)
            FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped) AS columnas,
         (SELECT json_agg(a.attname ORDER BY u.ord) FROM pg_constraint k
            CROSS JOIN LATERAL unnest(k.conkey) WITH ORDINALITY u(n, ord)
            JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.n
           WHERE k.conrelid = c.oid AND k.contype = 'p') AS pk,
         (SELECT json_agg(json_build_object('nombre', k.conname, 'def', pg_get_constraintdef(k.oid)) ORDER BY k.conname)
            FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'u') AS unicas,
         (SELECT json_agg(json_build_object('nombre', k.conname, 'def', pg_get_constraintdef(k.oid)) ORDER BY k.conname)
            FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'c') AS checks
    FROM pg_class c WHERE c.relkind = 'r' AND c.relnamespace = ${NS}) t`);

const fks = consulta(`SELECT json_agg(f ORDER BY f.desde, f.nombre) FROM (
  SELECT k.conname AS nombre, k.conrelid::regclass::text AS desde, k.confrelid::regclass::text AS hacia,
         (SELECT json_agg(a.attname ORDER BY u.ord) FROM unnest(k.conkey) WITH ORDINALITY u(n, ord)
            JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.n) AS columnas,
         (SELECT json_agg(a.attname ORDER BY u.ord) FROM unnest(k.confkey) WITH ORDINALITY u(n, ord)
            JOIN pg_attribute a ON a.attrelid = k.confrelid AND a.attnum = u.n) AS destino,
         (SELECT bool_or(NOT a.attnotnull) FROM pg_attribute a WHERE a.attrelid = k.conrelid AND a.attnum = ANY (k.conkey)) AS nulable,
         EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = k.conrelid AND i.indisunique AND i.indpred IS NULL
                    AND i.indkey::int2[] <@ k.conkey AND k.conkey <@ i.indkey::int2[]) AS unica,
         CASE k.confdeltype WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' WHEN 'r' THEN 'RESTRICT' ELSE 'NO ACTION' END AS al_borrar
    FROM pg_constraint k WHERE k.contype = 'f' AND k.connamespace = ${NS}) f`);

const vistas = consulta(`SELECT json_agg(relname ORDER BY relname) FROM pg_class WHERE relkind = 'v' AND relnamespace = ${NS}`);

// ── Distancia a `need` ────────────────────────────────────────────────────────
// Dos recorridos, porque responden preguntas distintas. Por TENENCIA casi todo
// queda a dos saltos (todo cuelga de organization) y eso no dice nada del
// negocio. Por NEGOCIO se quitan organization, vt_identity y person del grafo.
const EJES_DE_TENENCIA = new Set(["organization", "vt_identity", "person"]);
const distancias = (sinTenencia) => {
  const vecinos = new Map(tablas.map((t) => [t.nombre, new Set()]));
  for (const f of fks) {
    if (f.desde === f.hacia) continue;
    if (sinTenencia && (EJES_DE_TENENCIA.has(f.desde) || EJES_DE_TENENCIA.has(f.hacia))) continue;
    vecinos.get(f.desde).add(f.hacia);
    vecinos.get(f.hacia).add(f.desde);
  }
  const d = new Map([["need", 0]]);
  const cola = ["need"];
  while (cola.length) {
    const actual = cola.shift();
    for (const v of vecinos.get(actual)) if (!d.has(v)) (d.set(v, d.get(actual) + 1), cola.push(v));
  }
  return d;
};
const porTenencia = distancias(false);
const porNegocio = distancias(true);

// ── Referencias polimórficas ──────────────────────────────────────────────────
// Un par (subject_type, subject_id) nombra otra fila sin clave foránea. Los
// tipos admitidos salen del CHECK; sin CHECK, la columna admite cualquier texto.
const polimorficas = tablas
  .filter((t) => t.columnas.some((c) => c.nombre === "subject_id"))
  .map((t) => {
    const check = (t.checks ?? []).find((k) => /subject_type = ANY/.test(k.def));
    const tipos = check ? [...check.def.matchAll(/'([a-z_]+)'::text/g)].map((m) => m[1]) : null;
    return { tabla: t.nombre, tipos };
  });

const clusters = JSON.parse(readFileSync(join(raiz, "docs/architecture/clusters.json"), "utf8")).clusters;
const clusterDe = new Map(clusters.flatMap((c) => c.tablas.map((t) => [t, `${c.id} ${c.nombre}`])));

const cabecera = (titulo) =>
  `# ${titulo}\n\n> **GENERADO** por \`generar.mjs\` desde el catálogo de la base \`${base.nombre}\` ` +
  `(PostgreSQL ${base.version}), construida desde cero con \`db/migrations\`. No se edita a mano.\n` +
  `> Esquemas que no son del sistema: ${base.esquemas.map((e) => `\`${e}\``).join(", ")}. ` +
  `Tablas: **${tablas.length}** · vistas: ${vistas.length} · claves foráneas: ${fks.length}.\n`;

// ── MER ───────────────────────────────────────────────────────────────────────
const cardinalidad = (f) => `${f.nulable ? "|o" : "||"}--${f.unica ? "o|" : "o{"}`;
const etiqueta = (f) => f.columnas.join(", ") + (f.columnas.length > 1 ? " (compuesta)" : "");
const erDiagram = (nombres, extra = []) => {
  const dentro = new Set(nombres);
  const lineas = fks
    .filter((f) => dentro.has(f.desde) && dentro.has(f.hacia))
    .map((f) => `  ${f.hacia} ${cardinalidad(f)} ${f.desde} : "${etiqueta(f)}"`);
  return ["```mermaid", "erDiagram", ...lineas, ...extra, "```"].join("\n");
};

const vecindad = tablas.map((t) => t.nombre).filter((n) => (porTenencia.get(n) ?? 99) <= 1);
const sueltas = polimorficas
  .filter((p) => p.tipos === null || p.tipos.includes("need"))
  .filter((p) => !fks.some((f) => f.desde === p.tabla && f.hacia === "need"))
  .map((p) => `  need ||..o{ ${p.tabla} : "subject_id SIN clave foránea${p.tipos ? "" : " y sin CHECK de tipo"}"`);
const cadena = tablas.map((t) => t.nombre).filter((n) => (porNegocio.get(n) ?? 99) <= 3);

const grupos = (mapa) => {
  const g = new Map();
  for (const t of tablas) {
    const d = mapa.has(t.nombre) ? mapa.get(t.nombre) : "sin camino";
    g.set(d, [...(g.get(d) ?? []), t.nombre]);
  }
  return [...g.entries()].sort((a, b) => (a[0] === "sin camino" ? 99 : a[0]) - (b[0] === "sin camino" ? 99 : b[0]));
};
const tablaDeDistancias = (mapa) =>
  ["| Saltos desde `need` | Tablas | Cuáles |", "|---|---|---|",
    ...grupos(mapa).map(([d, ts]) => `| ${d} | ${ts.length} | ${ts.map((t) => `\`${t}\``).join(", ")} |`)].join("\n");

const mer = [
  cabecera("MER real — de la necesidad hacia afuera"),
  "Cómo leerlo: cada línea es una clave foránea del catálogo. `||--o{` es uno a muchos obligatorio; `|o--o{` es uno a muchos con la hija nulable; `o|` al final es uno a uno (la columna es única). Las líneas punteadas **no** son claves foráneas: son pares `(subject_type, subject_id)` que nombran una necesidad sin que el motor lo compruebe.",
  "",
  "## 1. La necesidad y lo que la toca directamente",
  "",
  erDiagram(vecindad, sueltas),
  "",
  "## 2. Cadena de negocio hasta tres saltos (sin pasar por organización, identidad ni persona)",
  "",
  "Sin esos tres ejes, lo que queda es por dónde avanza de verdad una necesidad: desafío, clasificación, candidatos, proyecto.",
  "",
  erDiagram(cadena),
  "",
  "## 3. Distancia de cada tabla a `need`",
  "",
  `### Por cualquier clave foránea (${[...porTenencia.keys()].length} de ${tablas.length} con camino)`,
  "",
  tablaDeDistancias(porTenencia),
  "",
  `### Por la cadena de negocio (${[...porNegocio.keys()].length} de ${tablas.length} con camino)`,
  "",
  tablaDeDistancias(porNegocio),
  "",
  "## 4. Referencias sin clave foránea que pueden nombrar una necesidad",
  "",
  "| Tabla | Tipos que admite el CHECK | ¿Clave foránea a `need`? |",
  "|---|---|---|",
  ...polimorficas.map((p) =>
    `| \`${p.tabla}\` | ${p.tipos ? p.tipos.map((x) => `\`${x}\``).join(", ") : "**sin CHECK: cualquier texto**"} | ${
      fks.some((f) => f.desde === p.tabla && f.hacia === "need") ? "sí, además (`need_id`)" : "no"} |`),
  "",
  "## 5. Vistas",
  "",
  vistas.map((v) => `- \`${v}\``).join("\n"),
  "",
].join("\n");

// ── MR ────────────────────────────────────────────────────────────────────────
const fkDe = (tabla, columna) => fks.filter((f) => f.desde === tabla && f.columnas.includes(columna));
const ficha = (t) => {
  const filas = t.columnas.map((c) => {
    const marcas = [];
    if ((t.pk ?? []).includes(c.nombre)) marcas.push("PK");
    for (const f of fkDe(t.nombre, c.nombre))
      marcas.push(`FK→\`${f.hacia}\`(${f.destino.join(", ")})${f.columnas.length > 1 ? " compuesta" : ""}${f.al_borrar !== "NO ACTION" ? ` ${f.al_borrar}` : ""}`);
    if (c.generada) marcas.push("generada");
    return `| \`${c.nombre}\` | ${c.tipo} | ${c.nulable ? "sí" : "no"} | ${marcas.join(" · ")} |`;
  });
  const rls = t.rls ? `RLS${t.force ? " FORCE" : " sin FORCE"}, ${t.politicas} política(s)` : "sin RLS";
  const tn = porTenencia.has(t.nombre) ? porTenencia.get(t.nombre) : "—";
  const ng = porNegocio.has(t.nombre) ? porNegocio.get(t.nombre) : "—";
  return [
    `### \`${t.nombre}\``,
    "",
    `${clusterDe.get(t.nombre) ?? "**sin clúster**"} · ${rls} · saltos a \`need\`: ${tn} (cualquier FK), ${ng} (negocio) · ` +
      `${(t.unicas ?? []).length} UNIQUE, ${(t.checks ?? []).length} CHECK${t.pk ? "" : " · **sin clave primaria**"}`,
    "",
    "| Columna | Tipo | Nulable | Claves |",
    "|---|---|---|---|",
    ...filas,
    ...((t.unicas ?? []).length ? ["", ...(t.unicas ?? []).map((u) => `- \`${u.nombre}\`: ${u.def}`)] : []),
    "",
  ].join("\n");
};

const ordenMr = [...tablas].sort((a, b) => {
  const da = porNegocio.get(a.nombre) ?? 50 + (porTenencia.get(a.nombre) ?? 40);
  const db = porNegocio.get(b.nombre) ?? 50 + (porTenencia.get(b.nombre) ?? 40);
  return da - db || a.nombre.localeCompare(b.nombre);
});

const mr = [
  cabecera(`MR real — las ${tablas.length} tablas, ordenadas por cercanía a la necesidad`),
  "Orden: primero la cadena de negocio (saltos desde `need` sin pasar por organización, identidad ni persona), después lo que sólo se alcanza por tenencia, al final lo que no tiene camino. Los CHECK completos están en el catálogo (`consultas.sql`, Q03 y Q16); aquí va su número.",
  "",
  ...ordenMr.map(ficha),
].join("\n");

// ── Cobertura: se comprueba, no se declara ────────────────────────────────────
const enMr = new Set([...mr.matchAll(/^### `([a-z_]+)`$/gm)].map((m) => m[1]));
const enMer = new Set(grupos(porTenencia).flatMap(([, ts]) => ts));
const faltan = tablas.map((t) => t.nombre).filter((n) => !enMr.has(n) || !enMer.has(n));
if (faltan.length) {
  console.error(`✗ cobertura incompleta: faltan ${faltan.join(", ")}`);
  process.exit(1);
}

writeFileSync(join(aqui, "MER_REAL.md"), mer);
writeFileSync(join(aqui, "MR_REAL.md"), mr);
console.log(`✓ MER_REAL.md y MR_REAL.md · ${enMr.size} de ${tablas.length} tablas · ${fks.length} claves foráneas · base ${base.nombre}`);
