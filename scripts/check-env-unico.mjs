#!/usr/bin/env node
/**
 * Un solo .env, y vive en la raíz.
 *
 * ───────────────────────────────────────────────────────── POR QUÉ EXISTE ESTO
 *
 * Porque ya pasó, y pasó dos veces. `apps/api/.env` sobrevivió a #72 —que quitó
 * la contradicción de la DOCUMENTACIÓN pero dejó el fichero— y siguió mandando
 * seis días más: `process.loadEnvFile()` leía el del directorio actual, la API
 * se arranca desde `apps/api`, y ese fichero divergía del de la raíz en siete
 * claves. La misma orden daba IA simulada o IA de pago según desde dónde la
 * lanzaras. Nada lo decía, porque el fichero está gitignorado: no lo ve la
 * revisión, no lo ve `check-secretos.mjs` y no lo ve un `git diff` (#122).
 *
 * Un fichero invisible que gana la precedencia es la peor combinación posible.
 * Esta puerta lo hace visible el día que reaparezca, no seis días después.
 *
 * ──────────────────────────────────────────────────────────── QUÉ MIRA
 *
 * El DISCO, no `git ls-files` — al revés que `check-secretos.mjs`, y por la
 * razón opuesta: aquí el problema es justamente lo que git no ve.
 *
 * Se recorren `apps/*` y `packages/*` buscando cualquier `.env`, `.env.local`,
 * `.env.docker`, `.env.production`... `.env.example` pasa: es documentación, no
 * configuración, y no lo carga nadie.
 *
 * Y se mira TAMBIÉN la raíz, donde sólo valen `.env` y `.env.example`. Antes
 * quedaba exenta entera, y por ahí se colaron cuatro: `.env.docker`,
 * `.env.production.template`, `.env.vercel.check` y `.vercel/.env.production.local`,
 * retirados el 16-09-2026. Era el mismo defecto que este guion describe, un
 * directorio más arriba: gitignorados por `.env.*`, invisibles a la revisión y
 * con valores que ya no eran ciertos —uno declaraba un `api.vinculaterritorio.cl`
 * que no existe—. Un fichero que nadie ve y que alguien puede copiar a mano es
 * una fuente de verdad paralela, aunque `loadEnvFile` no lo lea solo.
 */
import { readdirSync, existsSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CONTENEDORES = ["apps", "packages"];

/** `.env.example` es documentación; todo lo demás con forma de .env, no. */
function esConfiguracion(nombre) {
  return (nombre === ".env" || nombre.startsWith(".env.")) && !nombre.endsWith(".example");
}

const intrusos = [];

/** En la raíz sólo viven el .env de verdad y su plantilla de documentación. */
for (const fichero of readdirSync(RAIZ)) {
  if (!esConfiguracion(fichero) || fichero === ".env") continue;
  if (statSync(join(RAIZ, fichero)).isDirectory()) continue;
  intrusos.push(fichero);
}

/**
 * `.vercel/` lo escribe la CLI, no una persona, y ahí apareció uno de los cuatro
 * intrusos del 16-09-2026: `.vercel/.env.production.local`, que `vercel env pull`
 * deja sin preguntar. El barrido de la raíz de arriba no lo veía —`.vercel` no
 * tiene forma de `.env`, así que no entra por `esConfiguracion`— de modo que el
 * agujero por el que entró ese fichero seguía abierto después de retirarlo.
 */
for (const herramienta of [".vercel"]) {
  const base = join(RAIZ, herramienta);
  if (!existsSync(base)) continue;
  for (const fichero of readdirSync(base)) {
    const ruta = join(base, fichero);
    if (!esConfiguracion(fichero) || statSync(ruta).isDirectory()) continue;
    intrusos.push(relative(RAIZ, ruta));
  }
}

for (const contenedor of CONTENEDORES) {
  const base = join(RAIZ, contenedor);
  if (!existsSync(base)) continue;
  for (const entrada of readdirSync(base)) {
    const paquete = join(base, entrada);
    if (!statSync(paquete).isDirectory()) continue;
    for (const fichero of readdirSync(paquete)) {
      if (esConfiguracion(fichero)) intrusos.push(relative(RAIZ, join(paquete, fichero)));
    }
  }
}

if (intrusos.length > 0) {
  console.error("✗ Hay configuración de entorno que no debería existir:\n");
  for (const intruso of intrusos) console.error(`    ${intruso}`);
  console.error(
    [
      "",
      "El .env vive SÓLO en la raíz del repositorio (CLAUDE.md, #72, #122).",
      "Cualquier otro .env está gitignorado: no lo ve la revisión ni",
      "check-secretos.mjs. Si está dentro de un paquete gana la precedencia sobre",
      "el de la raíz sin decirlo; si está en la raíz, es una copia paralela que",
      "envejece en silencio y que alguien acabará leyendo como si fuera cierta.",
      "",
      "Mueve las claves que falten al .env de la raíz y borra el otro.",
    ].join("\n"),
  );
  process.exit(1);
}

console.log("✓ Un solo .env, en la raíz.");
