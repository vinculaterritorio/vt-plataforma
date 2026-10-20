/**
 * Denominador del humo autenticado (#348).
 *
 * Cuenta las rutas que construye `apps/web/src/services` y cuántas de ellas
 * aparecen en `docs/api/smoke-prod-burp-set.json`. No llama a la red.
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Plantilla comparable: sin consulta, con `{id}` en el lugar del parámetro. */
export function plantillaDeRuta(ruta) {
  let p = String(ruta).split("?")[0];
  p = p.replace(/\$\{[^}]+\}/g, "{id}").replace(/:[A-Za-z_][A-Za-z0-9_]*/g, "{id}");
  if (p.startsWith("/api/v1")) p = p.slice("/api/v1".length);
  if (!p.startsWith("/")) p = `/${p}`;
  p = p.replace(/\/+/g, "/").replace(/\/$/, "");
  return p || "/";
}

const NO_ES_API = [/^\/login/, /^\/mi-trabajo/, /\[/];

/** Rutas distintas que la web arma en sus servicios. */
export function rutasDeLaWeb(textos) {
  const rutas = new Set();
  for (const texto of textos) {
    for (const coincidencia of texto.matchAll(/[`'"](\/[A-Za-z][^`'"]*)[`'"]/g)) {
      const cruda = coincidencia[1];
      if (NO_ES_API.some((re) => re.test(cruda))) continue;
      if (/[$\s<]/.test(cruda)) continue;
      const plantilla = plantillaDeRuta(cruda);
      if (!/^\/[a-z0-9./{}-]+$/.test(plantilla) || plantilla === "/") continue;
      rutas.add(plantilla);
    }
  }
  return [...rutas].sort();
}

/** ¿El set sondea esta plantilla, aunque sea con una consulta distinta? */
export function elSetCubre(plantilla, filas) {
  return filas.some((fila) => plantillaDeRuta(fila.path) === plantilla);
}

export function denominador({ textos, filas }) {
  const web = rutasDeLaWeb(textos);
  const cubiertas = web.filter((ruta) => elSetCubre(ruta, filas));
  const sinCubrir = web.filter((ruta) => !elSetCubre(ruta, filas));
  return {
    rutasDistintasQueLlamaLaWeb: web.length,
    rutasDelSet: filas.length,
    cubiertas: cubiertas.length,
    sinCubrir,
  };
}

function textosDeLosServicios() {
  const dir = join(RAIZ, "apps/web/src/services");
  return readdirSync(dir)
    .filter((nombre) => nombre.endsWith(".ts"))
    .map((nombre) => readFileSync(join(dir, nombre), "utf8"));
}

function filasDelSet(set) {
  return [...set.core_vs01, ...set.diseno_skew_404, ...(set.web_main ?? []), ...(set.aislamiento ?? [])];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const set = JSON.parse(readFileSync(join(RAIZ, "docs/api/smoke-prod-burp-set.json"), "utf8"));
  const d = denominador({ textos: textosDeLosServicios(), filas: filasDelSet(set) });
  console.log(
    `web=${d.rutasDistintasQueLlamaLaWeb} set=${d.rutasDelSet} cubiertas=${d.cubiertas} sin_cubrir=${d.sinCubrir.length}`,
  );
  for (const ruta of d.sinCubrir) console.log(`  ${ruta}`);
}
