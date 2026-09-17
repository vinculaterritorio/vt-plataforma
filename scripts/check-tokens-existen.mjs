#!/usr/bin/env node
/**
 * Comprueba que cada `var(--…)` de una hoja de estilos apunte a un token que
 * EXISTE en `packages/ui/src/styles/tokens.css`.
 *
 * ──────────────────────────────────────────────── POR QUE HACIA FALTA
 *
 * `OtroContextoLoPermite.module.css` vivio meses con trece `var()` apuntando a
 * un espacio de nombres inventado —`--color-border`, `--space-4`, `--radius-sm`—
 * que no existe en este producto. CSS no falla por eso: se queda con el valor de
 * reserva. Y los valores de reserva eran literales de modo claro, asi que en
 * tema oscuro ese aviso era una caja blanca sobre el lienzo negro.
 *
 * Nada lo cazaba, y conviene entender por que, porque el hueco es estructural:
 *
 *   · `check:contrast` mide `tokens.css`. Un componente que no usa tokens es
 *     justo el que ese script no puede ver.
 *   · El linter de CSS no sabe que tokens existen en este proyecto.
 *   · Las pruebas de `packages/ui` prohiben literales de color en los ficheros
 *     de `packages/ui`. `apps/web` no tenia esa red.
 *
 * Un `var()` roto es invisible en el tema en el que se escribio y solo se ve en
 * el otro. Esta puerta lo vuelve un fallo de build.
 *
 * Un valor de reserva NO exime: `var(--x, #fff)` con `--x` inexistente sigue
 * siendo un color literal fuera de tokens, que es lo que CLAUDE.md prohibe.
 */
import { readFileSync, existsSync } from 'node:fs';
import { globSync } from 'node:fs';
import { execSync } from 'node:child_process';

const RAIZ = process.cwd();
const TOKENS = `${RAIZ}/packages/ui/src/styles/tokens.css`;

const fuente = readFileSync(TOKENS, 'utf8');
const declarados = new Set(
  [...fuente.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1]),
);

// Variables que define el propio consumidor dentro de su hoja (p. ej. una
// `--vt-cmp-*` local o una variable de animacion) tambien valen: se recogen por
// archivo.
const ficheros = execSync('git ls-files "*.css"', { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)
  .filter((f) => !f.endsWith('packages/ui/src/styles/tokens.css'));

let rotos = 0;
for (const f of ficheros) {
  /*
   * `git ls-files` lista lo VERSIONADO, y eso incluye un fichero borrado en el
   * arbol de trabajo cuyo borrado todavia no se ha preparado. Sin esta linea el
   * guion moria con un `ENOENT` y una traza de Node en mitad de la puerta: un
   * mensaje que no dice ni que se estaba comprobando ni que hay que hacer, que
   * es justo lo que este repositorio no acepta de un error.
   *
   * Un fichero que ya no esta no tiene `var()` que revisar. Se salta.
   */
  if (!existsSync(`${RAIZ}/${f}`)) continue;
  const css = readFileSync(`${RAIZ}/${f}`, 'utf8');
  const locales = new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1]));
  const usados = [...css.matchAll(/var\(\s*(--[a-z0-9-]+)/gi)];
  for (const u of usados) {
    const nombre = u[1];
    if (declarados.has(nombre) || locales.has(nombre)) continue;
    const linea = css.slice(0, u.index).split('\n').length;
    console.error(`  ✗ ${f}:${linea}  var(${nombre}) no existe en tokens.css`);
    rotos += 1;
  }
}

if (rotos > 0) {
  console.error(`\n✗ ${rotos} referencia(s) a tokens inexistentes.`);
  console.error('  Un var() que no resuelve cae a su valor de reserva y solo se');
  console.error('  nota en el otro tema. Usa un token de tokens.css.');
  process.exit(1);
}
console.log(`✓ Tokens: ${ficheros.length} hojas, cero referencias rotas.`);
