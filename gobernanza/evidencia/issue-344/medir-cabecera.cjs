// Medición focalizada de TopBar real renderizada, sin API ni datos de producto.
// Uso: node gobernanza/evidencia/issue-344/medir-cabecera.cjs [--antes]
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright-core');
const requireVite = createRequire(require.resolve('vite', { paths: [path.dirname(require.resolve('vitest'))] }));
const esbuild = requireVite('esbuild');

(async () => {
  const antes = process.argv.includes('--antes');
  const css = [];
  const root = process.cwd();
  const result = await esbuild.build({
    stdin: { contents: `import React from 'react'; import {renderToStaticMarkup} from 'react-dom/server'; import {TopBar} from './apps/web/src/components/TopBar'; exports.html=renderToStaticMarkup(<div className="shell"><TopBar/><main className="main">Contenido</main></div>);`, resolveDir: root, loader: 'tsx' },
    bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic',
    nodePaths: [path.resolve(root, 'apps/web/node_modules')],
    plugins: [{ name: 'cabecera-aislada', setup(build) {
      build.onResolve({ filter: /(?:\/|^)SessionContext$/ }, () => ({ path: 'session-fixture', namespace: 'fixture' }));
      build.onResolve({ filter: /^@\// }, args => {
        if (args.path === '@/contexts/SessionContext') return { path: 'session-fixture', namespace: 'fixture' };
        return { path: path.resolve(root, 'apps/web/src', args.path.slice(2) + '.ts') };
      });
      build.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `export const useSession=()=>({session:{displayName:'Persona de prueba con nombre largo',activeContext:{organizationId:'fixture',organizationName:'Universidad de prueba con nombre institucional largo',role:'gestor_institucional'}}});`, loader: 'js' }));
      build.onResolve({ filter: /^next\/link$/ }, () => ({ path: 'link', namespace: 'next-fixture' }));
      build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: 'navigation', namespace: 'next-fixture' }));
      build.onLoad({ filter: /.*/, namespace: 'next-fixture' }, args => ({ contents: args.path === 'link' ? `import React from 'react'; export default ({children,...props})=>React.createElement('a',props,children);` : `export const useRouter=()=>({push:()=>{}});`, resolveDir: path.resolve(root, 'apps/web'), loader: 'js' }));
      build.onLoad({ filter: /\.module\.css$/ }, args => {
        let text = fs.readFileSync(args.path, 'utf8');
        if (antes && /(?:TopBar|Shell)\.module\.css$/.test(args.path)) text = execFileSync('git', ['show', '94c1135:' + path.relative(root, args.path).replaceAll('\\', '/')], { encoding: 'utf8' });
        const names = [...new Set([...text.matchAll(/\.([A-Za-z_][\w-]*)/g)].map(m => m[1]))];
        const prefix = `m${css.length}_`;
        css.push(text.replace(/\.([A-Za-z_][\w-]*)/g, (_, name) => '.' + prefix + name));
        return { contents: 'export default ' + JSON.stringify(Object.fromEntries(names.map(n => [n, prefix + n]))), loader: 'js' };
      });
    } }],
  });
  // Sólo evalúa el bundle local de este árbol; no carga variables ni credenciales.
  const moduleFixture = { exports: {} };
  new Function('module', 'exports', 'require', result.outputFiles[0].text)(moduleFixture, moduleFixture.exports, require);
  css.push(fs.readFileSync('apps/web/src/components/Shell.module.css', 'utf8'));
  if (antes) css[css.length - 1] = execFileSync('git', ['show', '94c1135:apps/web/src/components/Shell.module.css'], { encoding: 'utf8' });
  const browser = await chromium.launch({ channel: 'chrome', headless: true, ignoreDefaultArgs: ['--enable-automation'] });
  const resultados = [];
  try {
    const page = await browser.newPage();
    const tokens = fs.readFileSync('packages/ui/src/styles/tokens.css', 'utf8');
    await page.setContent(`<html lang="es"><style>${tokens}\n*{box-sizing:border-box}body{margin:0}${css.join('\n')}</style>${moduleFixture.exports.html}</html>`);
    for (const width of [1440, 1024, 859, 820, 768, 767, 414, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const medida = await page.evaluate(() => {
        const barra = document.querySelector('header').getBoundingClientRect();
        const controls = [...document.querySelectorAll('header button')].filter(b => /Contexto activo|Cerrar sesión/.test(b.getAttribute('aria-label') || b.textContent));
        return controls.map(b => {
          const r = b.getBoundingClientRect();
          b.focus();
          return { nombre: b.getAttribute('aria-label') ? 'contexto' : 'salir', completo: r.left >= 0 && r.right <= innerWidth && r.top >= barra.top && r.bottom <= barra.bottom, ancho: r.width, alto: r.height, barraAlto: barra.height, top: r.top, bottom: r.bottom, enfocable: document.activeElement === b };
        });
      });
      resultados.push({ width, controls: medida, pasa: medida.length === 2 && medida.every(c => c.completo && c.enfocable && (width >= 768 || c.alto >= 44)) });
      if ([1440, 390].includes(width)) await page.screenshot({ path: path.join(__dirname, `cabecera-${antes ? 'antes' : 'despues'}-${width}.png`) });
    }
  } finally { await browser.close(); }
  fs.writeFileSync(path.join(__dirname, `cabecera-${antes ? 'antes' : 'despues'}.json`), JSON.stringify(resultados, null, 2));
  console.log(JSON.stringify(resultados));
  if (!antes && resultados.some(r => !r.pasa)) process.exitCode = 1;
})().catch(e => { console.error(e.message); process.exitCode = 1; });
