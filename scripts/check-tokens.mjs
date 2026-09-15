#!/usr/bin/env node
/**
 * Todo `var(--vt-…)` que el CSS consume existe en `tokens.css` — o el sistema
 * de diseño miente por omisión.
 *
 * ─────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Un token referenciado y no definido NO da error: la propiedad cae al
 * respaldo si lo hay, o a `initial`/heredado si no. El componente se pinta, se
 * ve razonable, y lo que de verdad está pasando es que ese trozo de interfaz
 * quedó FUERA del sistema —el tema oscuro no lo alcanza, la densidad no lo
 * alcanza, `check:contrast` no lo ve porque sólo mide `tokens.css`—. Es
 * deriva visual con el disfraz de un verde.
 *
 * Medido el 14-09-2026 al escribir este guion: había referencias a tokens
 * inexistentes repartidas por los CSS de `@vt/ui` y de la aplicación, con la
 * dirección ya firmada en L-074 (cero literales, todo por token) y sin ningún
 * control que la ejecutara sobre los CONSUMIDORES de los tokens.
 *
 * ──────────────────────────────────────────────────────────────── QUÉ COMPRUEBA
 *
 * Definiciones: cada `--vt-…:` de `packages/ui/src/styles/tokens.css`, en
 * todos sus bloques (temas y densidades incluidos). Consumo: cada
 * `var(--vt-…)` en los CSS de `apps/[*]/src` y `packages/[*]/src` — el universo
 * sale de `git ls-files -co --exclude-standard`, la misma lección que el
 * barrido de trazabilidad: lo que el `.gitignore` llama artefacto no cuenta.
 * Un token definido LOCALMENTE en el mismo archivo que lo consume también
 * vale: definirlo es tenerlo, esté donde esté.
 *
 * Los mockups de `specs/…/design` quedan fuera a propósito: definen sus
 * propios tokens en línea y son diseño, no producto.
 */
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const TOKENS = join(RAIZ, "packages", "ui", "src", "styles", "tokens.css");

const RE_DEFINE = /(--vt-[a-z0-9-]+)\s*:/g;
const RE_CONSUME = /var\(\s*(--vt-[a-z0-9-]+)/g;

/** Los tokens que un texto CSS define (en cualquier bloque). */
export function definidosEn(css) {
  return new Set([...css.matchAll(RE_DEFINE)].map((m) => m[1]));
}

/**
 * Referencias a tokens que ni `definidos` ni el propio archivo definen.
 * Pura: se prueba con CSS sintético, sin tocar el árbol.
 */
export function referenciasHuerfanas(css, definidos) {
  const locales = definidosEn(css);
  const fuera = [];
  const lineas = css.split("\n");
  for (let i = 0; i < lineas.length; i++) {
    for (const m of lineas[i].matchAll(RE_CONSUME)) {
      const token = m[1];
      // Un token real nunca acaba en guión: `--vt-sem-` así es un PREFIJO, no un
      // token —aparece en prosa como `var(--vt-sem-*)` para nombrar la familia—.
      // Descartarlo evita el falso positivo sin tener que parsear comentarios.
      if (token.endsWith("-")) continue;
      if (!definidos.has(token) && !locales.has(token)) {
        fuera.push({ linea: i + 1, token });
      }
    }
  }
  return fuera;
}

function principal() {
  const definidos = definidosEn(readFileSync(TOKENS, "utf8"));
  if (definidos.size < 50) {
    console.error(`tokens.css define ${definidos.size} tokens: o se movió, o el parser dejó de leerlo.`);
    process.exit(1);
  }

  // .css Y .tsx/.ts: un `var(--vt-…)` en un estilo inline (fill de un SVG, un
  // `style={{}}`) queda igual de fuera del sistema que en una hoja, y el barrido
  // sólo-CSS no lo veía. Lo demostraron `--vt-sem-int-primary` (coropleta) y
  // `--vt-sem-text-danger` (SubstituteMembership), dos tokens inexistentes que
  // pasaron los tests —jsdom no computa color— y esta puerta, por vivir en TSX.
  const salida = execFileSync(
    "git",
    ["ls-files", "-co", "--exclude-standard", "-z", "--",
      "apps/*/src/**/*.css", "packages/*/src/**/*.css",
      "apps/*/src/**/*.tsx", "apps/*/src/**/*.ts",
      "packages/*/src/**/*.tsx", "packages/*/src/**/*.ts"],
    { cwd: RAIZ, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const archivos = salida.split("\0").filter(Boolean).filter((r) => existsSync(join(RAIZ, r)));
  if (archivos.length < 10) {
    console.error(`solo ${archivos.length} CSS en el universo: el barrido no midió nada.`);
    process.exit(1);
  }

  const problemas = [];
  for (const rel of archivos) {
    const css = readFileSync(join(RAIZ, rel), "utf8");
    for (const { linea, token } of referenciasHuerfanas(css, definidos)) {
      problemas.push(`${rel}:${linea} — var(${token}) no está definido en tokens.css`);
    }
  }

  if (problemas.length > 0) {
    console.error("Tokens consumidos que no existen — esa parte de la interfaz quedó fuera del sistema:\n");
    for (const p of problemas) console.error(`  ✗ ${p}`);
    console.error(`\n${problemas.length} referencia(s) huérfana(s).`);
    process.exit(1);
  }

  console.log(
    `Tokens verificados: ${definidos.size} definidos · ${archivos.length} CSS revisados · 0 referencias huérfanas.`,
  );
}

// Corre como guion y calla como módulo, igual que check-boundaries.
import { basename } from "node:path";
if (basename(process.argv[1] ?? "") === "check-tokens.mjs") {
  principal();
}
