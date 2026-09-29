#!/usr/bin/env node
/**
 * Retrieval Script — adaptador de compatibilidad sobre scripts/memoria.mjs.
 *
 * Hasta el 2026-09-29 buscaba la consulta entera como subcadena literal y su
 * parser no leía listas YAML: veía 9 de 41 lecciones y devolvía 0/10 en el golden
 * set. Ahora delega en la memoria asociativa y conserva las opciones y la forma de
 * la salida, más `estado` (RECUERDO / NO_ENCUENTRO / NO_RECUERDO).
 *
 * Uso:
 *   node scripts/retrieve.mjs --component TopBar --tags responsive,breakpoints
 *   node scripts/retrieve.mjs --vt S-004 --files "apps/web/src/components/TopBar.tsx"
 *   node scripts/retrieve.mjs --text "GUC postgres pool"
 * Preferible: pnpm memoria buscar "<pistas>"
 */
import { loadMemory, search } from "./memoria.mjs";

const args = process.argv.slice(2);
const parts = [];
const queries = [];
for (let i = 0; i < args.length; i++) {
  const [flag, value] = [args[i], args[i + 1] ?? ""];
  if (!["--component", "--tags", "--vt", "--files", "--text"].includes(flag)) continue;
  i++;
  queries.push(`${flag.slice(2)}:${value}`);
  parts.push(flag === "--text" ? value : value.split(",").join(" "));
}

const r = search(loadMemory(), parts.join(" "), { k: 10 });
console.log(JSON.stringify({
  estado: r.estado,
  queries,
  retrieved_lessons: r.results.map(x => ({ id: x.id, title: x.title, score: x.score, pistas: x.pistas, via: x.via, path: x.path })),
  retrieved_count: r.results.length,
  total_lessons: r.total,
  leidas: r.leidos,
  sugerencias: r.sugerencias,
}, null, 2));
