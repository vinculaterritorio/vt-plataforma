/**
 * Captura la referencia visual del mockup 40, sección por sección.
 *
 * ────────────────────────────────────────────── POR QUÉ HACE FALTA UN ARNÉS
 *
 * `40-direccion-saas-calida.html` no es una página: es un documento de Claude
 * Design. Su cuerpo va dentro de `<x-dc>` con plantillas `{{ }}`, y quien lo
 * convierte en DOM es `support.js`, que a su vez espera `window.React` y
 * `window.ReactDOM` ya cargados —los inyecta el visor de Claude Design, no el
 * propio archivo—. Abrirlo a pelo en un navegador da una página en blanco.
 *
 * Así que aquí se inyectan las dos UMD antes de `support.js`, interceptando el
 * HTML. No se modifica el archivo en disco: es la fuente de verdad y tiene que
 * seguir siendo byte a byte lo que devuelve el proyecto de diseño.
 *
 * Uso:  node specs/001-vs01-ui/design/capturar-referencia.mjs
 * Salida: specs/001-vs01-ui/design/ref/*.png  (claro y -dark)
 */
import { chromium } from '../../../apps/web/node_modules/@playwright/test/index.mjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const FUENTE = path.join(AQUI, '40-direccion-saas-calida.html');
const DESTINO = path.join(AQUI, 'ref');

/** React 18 UMD. El runtime de Claude Design las espera en `window`. */
const REACT = `
<script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
<script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
`;

/**
 * Qué sección va en qué archivo. Los nombres los fija la orden de trabajo; el
 * selector sale del `data-screen-label` que el propio mockup pone en cada una.
 */
const SECCIONES = [
  ['s1-landing', '01 Landing 1440'],
  ['s2-login', '02 Ingreso'],
  ['s3-shell', '03 Shell 1440 Mi trabajo'],
  ['s3b-shell-1024', '03b Shell 1024 vacío y 390'],
  ['s5-menu', '05 Menú y jerarquía'],
  ['s6-lista', '06 Lista y detalle'],
  ['s7-botones', '07 Botones y controles'],
  ['s8-error', '08 Error accionable'],
];

fs.mkdirSync(DESTINO, { recursive: true });

const navegador = await chromium.launch();
const contexto = await navegador.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
});

// Se inyecta React justo antes de support.js, sin tocar el archivo en disco.
await contexto.route('**/40-direccion-saas-calida.html', async (ruta) => {
  const original = fs.readFileSync(FUENTE, 'utf8');
  await ruta.fulfill({
    status: 200,
    contentType: 'text/html; charset=utf-8',
    body: original.replace('<script src="./support.js"></script>', REACT + '<script src="./support.js"></script>'),
  });
});

const pagina = await contexto.newPage();
const errores = [];
pagina.on('pageerror', (e) => errores.push(String(e).slice(0, 160)));

const url = 'file:///' + FUENTE.replace(/\\/g, '/');
await pagina.goto(url, { waitUntil: 'networkidle' });
// Las fuentes de Google y el montaje de React tardan; sin esta espera se
// capturan cajas sin texto y el ancho de todo cambia al llegar la tipografía.
await pagina.waitForTimeout(4000);

const montado = await pagina.locator('[data-screen-label]').count();
if (montado === 0) {
  console.error('El mockup NO montó. Errores de página:', errores);
  console.error('Sin referencia no se continúa: capturar una página en blanco y compararla contra el producto es peor que no comparar.');
  await navegador.close();
  process.exit(1);
}
console.log(`montado: ${montado} secciones · errores de página: ${errores.length}`);

for (const tema of ['light', 'dark']) {
  await pagina.evaluate((t) => {
    document.documentElement.setAttribute('data-vt-theme', t);
    document.querySelectorAll('[data-vt-theme]').forEach((n) => {
      if (n !== document.documentElement) n.setAttribute('data-vt-theme', t);
    });
  }, tema);
  await pagina.waitForTimeout(600);

  for (const [nombre, etiqueta] of SECCIONES) {
    const seccion = pagina.locator(`[data-screen-label="${etiqueta}"]`);
    if ((await seccion.count()) === 0) {
      console.warn(`  · ${etiqueta}: no existe en el mockup`);
      continue;
    }
    const archivo = path.join(DESTINO, `${nombre}${tema === 'dark' ? '-dark' : ''}.png`);
    await seccion.first().screenshot({ path: archivo });
    const { width, height } = (await seccion.first().boundingBox()) ?? { width: 0, height: 0 };
    console.log(`  ✓ ${path.basename(archivo)}  ${Math.round(width)}×${Math.round(height)}`);
  }
}

await navegador.close();
