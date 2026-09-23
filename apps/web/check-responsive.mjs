/** S-003 / VT-UX-NAV-001: browser component contract, not authenticated API E2E.
 * Compiles actual Shell, TopBar, SideNav and styles. Only session and Next router
 * are fixture adapters. No server, network, production state or generated files.
 * Run: node apps/web/check-responsive.mjs
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const require = createRequire(import.meta.url);
const viteRequire = createRequire(require.resolve('vitest/package.json'));
const { build } = await import(pathToFileURL(viteRequire.resolve('vite')).href);
const { chromium, expect } = require('@playwright/test');
const uiRequire=createRequire(new URL('../../packages/ui/package.json',import.meta.url));
const axeRequire=createRequire(uiRequire.resolve('jest-axe'));
const axe=axeRequire('axe-core');
const root = fileURLToPath(new URL('.', import.meta.url));
const virtual = '\0responsive-fixture:';
const result = await build({
  root, configFile: false, logLevel: 'error',
  define: {'process.env.NODE_ENV':JSON.stringify('test'), 'process.env':JSON.stringify({})},
  resolve: { alias: { '@': path.join(root, 'src') } },
  esbuild: { jsx: 'automatic' },
  plugins: [{
    name: 'responsive-fixture',
    enforce: 'pre',
    resolveId(id) {
      if (id.replaceAll('\\', '/').endsWith('/responsive-entry')) return virtual + 'entry';
      if (id === 'next/link') return virtual + 'link';
      if (id === 'next/navigation') return virtual + 'router';
      if (/\/contexts\/SessionContext(?:\.tsx)?$/.test(id.replaceAll('\\', '/'))) return virtual + 'session';
    },
    load(id) {
      if (/\/contexts\/SessionContext(?:\.tsx)?$/.test(id.replaceAll('\\', '/'))) id=virtual+'session';
      if (id === virtual + 'entry') return `
        import React from 'react'; import {createRoot} from 'react-dom/client';
        import '@vt/ui/styles/tokens.css'; import '@/styles/globals.css';
        import {Shell} from '@/components/Shell';
        createRoot(document.getElementById('root')).render(React.createElement(Shell,null,
          React.createElement('h1',null,'Contenido de prueba'), React.createElement('button',null,'Acción de prueba')));`;
      if (id === virtual + 'link') return `import React from 'react'; export default function Link({children,...props}) {return React.createElement('a',props,children)}`;
      if (id === virtual + 'router') return `export const usePathname=()=>'/mi-trabajo'; export const useRouter=()=>({push(){},replace(){}});`;
      if (id === virtual + 'session') return `export const useSession=()=>({loading:false,session:{displayName:'Persona de prueba',platformAdmin:true,activeContext:{organizationId:'fixture',organizationName:'Organización de prueba',role:'representante_empresarial'}},activateContext:async()=>{},actAsOrganization:async()=>{}});`;
    },
  }],
  build: { write: false, minify: false, cssMinify: false,
    lib: {entry:'responsive-entry',formats:['iife'],name:'ResponsiveFixture'},
    rollupOptions: {output:{inlineDynamicImports:true}}, },
});
const output = (Array.isArray(result)?result:[result]).flatMap(item=>item.output);
const css = output.filter(x => x.type === 'asset' && x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
const js = output.filter(x=>x.type === 'chunk').map(x=>x.code).join('\n');
const browser = await chromium.launch(process.env.VT_BROWSER_CHANNEL ? {channel:process.env.VT_BROWSER_CHANNEL} : (process.platform === 'win32' ? {channel:'msedge'} : {}));
try {
  const page = await browser.newPage();
  await page.route('**/*', route => route.abort());
  const errors=[]; page.on('pageerror', error=>{errors.push(error.message);console.error(error.message);});
  async function mount(width, theme='light', density='comfortable', stylesheet=css) {
    await page.setViewportSize({width,height:900});
    await page.setContent(`<html data-vt-theme="${theme}" data-vt-density="${density}"><body><div id="root"></div></body></html>`);
    await page.addStyleTag({content:stylesheet});
    await page.addScriptTag({content:js});
    await expect(page.getByRole('heading',{name:'Contenido de prueba'})).toBeVisible();
  }
  async function navigation(width) {
    const side=page.getByRole('navigation',{name:'Principal',exact:true});
    const bottom=page.getByRole('navigation',{name:'Principal móvil',exact:true});
    if(width<768) {await expect(side).toBeHidden();await expect(bottom).toBeVisible();}
    else {await expect(side).toBeVisible();await expect(bottom).toBeHidden();}
    const main=await page.locator('main').boundingBox();
    assert.equal(main.x,width<768?0:width<1280?64:256,'Shell column follows actual navigation');
  }
  let cases=0;
  for(const theme of ['light','dark']) for(const density of ['comfortable','compact']) {
    for(const width of [390,767,768,1023,1024,1279,1280]) {
      await mount(width,theme,density);
      await navigation(width);
      const logout=page.getByRole('button',{name:'Cerrar sesión',exact:true});
      await expect(logout).toHaveCount(1);
      await expect(logout).toBeVisible();
      const visibleText=await logout.innerText();
      assert.equal(Boolean(visibleText.trim()),width>=768,'logout label switches at 768');
      const overflow=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,items:[...document.querySelector('header').children].map(el=>({text:el.textContent, x:el.getBoundingClientRect().x,width:el.getBoundingClientRect().width}))}));
      assert(overflow.scroll<=width,`document must not overflow: ${JSON.stringify(overflow)}`);
      const box=await logout.boundingBox();
      assert(box.x>=0 && box.x+box.width<=width && box.y+box.height<=56,'logout remains inside TopBar');
      if(width<768) assert(box.height>=44 && box.width>=44,'mobile touch target >=44');
      await page.keyboard.press('Tab');
      await expect(page.getByRole('link',{name:'Saltar al contenido'})).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.locator('main')).toBeFocused();
      const nav=page.getByRole('navigation',{name:width<768?'Principal móvil':'Principal',exact:true});
      const links=nav.getByRole('link');
      await links.first().focus();
      await page.keyboard.press('Tab');
      await expect(links.nth(1)).toBeFocused();
      const ring=await links.nth(1).evaluate(el=>getComputedStyle(el).outlineStyle);
      assert.notEqual(ring,'none','keyboard focus ring remains visible');
      await page.addScriptTag({content:axe.source});
      const accessibility=await page.evaluate(async()=>window.axe.run(document.querySelector('#root'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}}));
      assert.deepEqual(accessibility.violations.map(item=>item.id),[],`axe at ${width}/${theme}/${density}`);
      cases++;
    }
  }
  for(const width of [767,768,1280,390]) {
    await page.setViewportSize({width,height:900});
    await navigation(width);
  }
  // Restore the historical SideNav threshold IN MEMORY. The same positive
  // navigation assertion must fail; catching any unrelated exception is forbidden.
  const defective=css.replace(/@media\s*\(max-width:\s*767px\)\s*\{\s*(\.[^\s{]*nav[^\s{]*\s*\{)/, '@media (max-width: 1023px) {\n$1');
  assert.notEqual(defective,css,'mutation must change the compiled SideNav rule');
  await mount(768,'light','comfortable',defective);
  let killed=false;
  try {await navigation(768);} catch(error) {
    if(!error.message.includes('toBeVisible')) throw error;
    killed=true;
  }
  assert(killed,'historical breakpoint mutation must fail visible side navigation assertion');
  assert.deepEqual(errors,[],'browser runtime errors');
  console.log(JSON.stringify({status:'PASS',cases,widths:[390,767,768,1023,1024,1279,1280],mutation:'KILLED',scope:'real browser components; session/router fixtures; no API E2E'}));
} finally {await browser.close();}
