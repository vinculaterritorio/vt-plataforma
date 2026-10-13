// check-contrast.mjs — VinculaTerritorio VS-01
// Recalcula las razones de contraste WCAG 2.2 sobre los valores reales de tokens.css.
// Uso:  node check-contrast.mjs [ruta/a/tokens.css]
// Sale con código 1 si algún par cae bajo su umbral. Pensado para CI.
// Origen: design_handoff_vinculaterritorio/scripts/check-contrast.mjs (proyecto Claude Design 840550c6).

import { readFileSync } from 'node:fs';

const file = process.argv[2] ?? new URL('./tokens.css', import.meta.url).pathname;
const css = readFileSync(file, 'utf8');

// ── Resolución de variables ────────────────────────────────────────────────
// Se leen dos ámbitos: :root (claro) y [data-vt-theme="dark"] (oscuro).
function scope(selector) {
  const i = css.indexOf(selector);
  if (i < 0) throw new Error(`No se encontró el selector ${selector}`);
  const open = css.indexOf('{', i);
  const close = css.indexOf('\n}', open);
  return css.slice(open + 1, close);
}
function parse(block) {
  const map = {};
  for (const [, name, value] of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    map[name] = value.trim();
  }
  return map;
}
const light = parse(scope(':root{'));
const dark = { ...light, ...parse(scope('[data-vt-theme="dark"]{')) };

function resolve(map, token, depth = 0) {
  if (depth > 10) throw new Error(`Ciclo de variables en ${token}`);
  const raw = map[token];
  if (!raw) throw new Error(`Token inexistente: ${token}`);
  const ref = raw.match(/^var\((--[\w-]+)\)$/);
  return ref ? resolve(map, ref[1], depth + 1) : raw;
}

// ── Contraste WCAG 2.2 ─────────────────────────────────────────────────────
function luminance(hex) {
  const h = hex.trim().replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const n = parseInt(full, 16);
  const srgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => v / 255);
  const lin = srgb.map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}
function ratio(a, b) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// ── Pares críticos ─────────────────────────────────────────────────────────
// [token de primer plano, token de fondo, umbral, descripción]
const PAIRS = [
  ['--vt-sem-text-primary',   '--vt-sem-bg-surface', 4.5, 'texto primario sobre superficie'],
  ['--vt-sem-text-primary',   '--vt-sem-bg-canvas',  4.5, 'texto primario sobre lienzo'],
  ['--vt-sem-text-primary',   '--vt-sem-bg-raised',  4.5, 'texto primario sobre elevado'],
  ['--vt-sem-text-secondary', '--vt-sem-bg-surface', 4.5, 'texto secundario'],
  ['--vt-sem-text-secondary', '--vt-sem-bg-canvas',  4.5, 'texto secundario sobre lienzo (Badge neutral, CU11-3)'],
  // Texto sobre el fondo HUNDIDO, añadido el 13-10-2026 (H-03 de ui-ux, #343)
  // con el razonamiento de los de abajo: el fondo se usaba para texto y aquí
  // sólo estaba medido para el anillo de foco. Sobre hundido van los avisos
  // que NO pueden quedar ilegibles —«Quién verá tu respuesta», «Quién leerá la
  // nota», la nota de «Borrador guardado»— y la etiqueta de urgencia de la
  // bandeja. Cumplían —6.66 y 12.13 en claro, 11.74 y 17.58 en oscuro—, pero
  // eso sólo se sabía calculándolo a mano. Un par que no se comprueba es un
  // par que no cumple.
  ['--vt-sem-text-secondary', '--vt-sem-bg-sunken',  4.5, 'texto secundario sobre hundido (avisos de quién ve qué)'],
  ['--vt-sem-text-primary',   '--vt-sem-bg-sunken',  4.5, 'texto primario sobre hundido'],
  ['--vt-sem-text-tertiary',  '--vt-sem-bg-surface', 4.5, 'texto terciario (mínimo permitido)'],
  // Los tres pares que FALTABAN, y con ellos el fallo que este guion no vio.
  //
  // El texto terciario se pinta en la migaja y el subtítulo de CADA pantalla, y
  // esas viven sobre el LIENZO, no sobre la superficie. Aquí sólo estaba el par
  // contra superficie: #6B707B sobre #fff da 4.97 y pasaba, mientras que sobre
  // el lienzo #EFF0F3 daba 4.36 y no llega al 4.5. Medido con axe sobre las
  // páginas montadas el 06-09-2026: quince de dieciséis pantallas incumplían
  // «color-contrast» con este guion en verde.
  //
  // La lección es del método, no del color: un par que no se comprueba es un par
  // que no cumple. Si un token se usa sobre un fondo, ese fondo entra aquí.
  ['--vt-sem-text-tertiary',  '--vt-sem-bg-canvas',  4.5, 'texto terciario sobre lienzo (migaja y subtítulo de cada pantalla)'],
  ['--vt-sem-text-tertiary',  '--vt-sem-bg-raised',  4.5, 'texto terciario sobre elevado'],
  ['--vt-sem-text-link',      '--vt-sem-bg-canvas',  4.5, 'enlace sobre lienzo'],
  ['--vt-sem-text-link',      '--vt-sem-bg-surface', 4.5, 'enlace'],
  ['--vt-sem-int-on-fill',    '--vt-sem-int-rest',   4.5, 'etiqueta sobre relleno interactivo'],
  ['--vt-sem-int-on-fill',    '--vt-sem-int-hover',  4.5, 'etiqueta sobre relleno hover'],
  ['--vt-sem-int-on-fill',    '--vt-sem-int-active', 4.5, 'etiqueta sobre relleno active'],
  ['--vt-sem-border-control', '--vt-sem-bg-surface', 3.0, 'borde de control sobre superficie'],
  ['--vt-sem-border-control', '--vt-sem-bg-raised',  3.0, 'borde de control sobre elevado'],
  ['--vt-sem-focus-ring',     '--vt-sem-bg-surface', 3.0, 'anillo de foco sobre superficie'],
  ['--vt-sem-focus-ring',     '--vt-sem-bg-canvas',  3.0, 'anillo de foco sobre lienzo'],
  ['--vt-sem-focus-ring',     '--vt-sem-bg-sunken',  3.0, 'anillo de foco sobre hundido'],
  ['--vt-sem-focus-ring',     '--vt-sem-bg-overlay', 3.0, 'anillo de foco sobre capa'],
  ['--vt-sem-fb-success-text', '--vt-sem-fb-success-surface', 4.5, 'feedback éxito'],
  ['--vt-sem-fb-warning-text', '--vt-sem-fb-warning-surface', 4.5, 'feedback advertencia'],
  ['--vt-sem-fb-danger-text',  '--vt-sem-fb-danger-surface',  4.5, 'feedback peligro'],
  ['--vt-sem-fb-info-text',    '--vt-sem-fb-info-surface',    4.5, 'feedback informativo'],
  ['--vt-sem-ai-text',         '--vt-sem-ai-surface',         4.5, 'panel de IA'],
  // La entrada ACTIVA de la navegacion, anadida el 13-09-2026 con el mismo
  // razonamiento que los tres de arriba: existia en la hoja de estilos
  // (`SideNav.module.css`, `.link.active` pinta `--vt-sem-int-rest` sobre
  // `--vt-sem-int-selected-bg`) y no estaba aqui. Cumplia —4.80 claro, 9.49
  // oscuro— pero eso solo se sabia midiendolo a mano, que es exactamente lo que
  // este guion existe para no tener que hacer. Un par que no se comprueba es un
  // par que no cumple: cumple hoy, por casualidad, hasta que alguien retoque la
  // rampa de marca.
  ['--vt-sem-int-rest',       '--vt-sem-int-selected-bg', 4.5, 'entrada activa de la navegacion'],
  // Y su barra lateral, que es la FORMA que acompana al color para que el
  // estado no dependa solo del tono. Umbral 3.0 porque es un borde, no texto.
  ['--vt-sem-int-selected-border', '--vt-sem-int-selected-bg', 3.0, 'barra de la entrada activa'],
];

// Contrato de admisión de una rampa de tenant.
const TENANT = [
  ['--vt-tenant-brand-600', '#FFFFFF', 4.5, 'marca 600 contra blanco (relleno claro)'],
  ['--vt-tenant-brand-300', '#111316', 4.5, 'marca 300 contra lienzo oscuro'],
  ['--vt-tenant-brand-500', '#FFFFFF', 3.0, 'marca 500 (anillo) contra blanco'],
  ['--vt-tenant-brand-500', '#111316', 3.0, 'marca 500 (anillo) contra lienzo oscuro'],
];

let failures = 0;
function run(label, map, pairs) {
  console.log(`\n── ${label} ${'─'.repeat(Math.max(0, 56 - label.length))}`);
  for (const [fg, bg, min, desc] of pairs) {
    const fgHex = fg.startsWith('#') ? fg : resolve(map, fg);
    const bgHex = bg.startsWith('#') ? bg : resolve(map, bg);
    const r = ratio(fgHex, bgHex);
    const ok = r >= min;
    if (!ok) failures++;
    console.log(
      `${ok ? '  ✓' : '  ✗'} ${r.toFixed(2).padStart(6)} : 1  (mín ${min})  ${desc}` +
      `${ok ? '' : `   ${fgHex} sobre ${bgHex}`}`
    );
  }
}

run('MODO CLARO', light, PAIRS);
run('MODO OSCURO', dark, PAIRS);
run('CONTRATO DE RAMPA DE TENANT', light, TENANT);

console.log('');
if (failures) {
  console.error(`✗ ${failures} par(es) bajo el umbral. El sistema no cumple WCAG 2.2 AA.`);
  process.exit(1);
}
console.log('✓ Todos los pares críticos cumplen WCAG 2.2 AA.');
