/**
 * Auditoría de seguridad #005 — capturas web del canal con Chrome instalado
 * (lanzado a mano con --remote-debugging-port=9222, SIN --enable-automation).
 *
 * Sesiones acuñadas por fuera (acunar-sesion.cli.ts, base vt):
 *   node capturas-web.mjs <sid-gestor> <sid-validador> <sid-universidad> <sid-estado>
 *
 * Deja en VT_EVIDENCIA_DIR:
 *   01-form-gestor-guardar-no-publica.png
 *   02-ficha-validador-deseo-como-nota.png
 *   03-nueva-vista-universidad-404.png
 *   04-nueva-vista-estado-404.png
 *   05-carga-estado-404.png
 */
'use strict';

const { chromium } = require(process.env.VT_PLAYWRIGHT_CORE);
const { writeFileSync } = require('fs');
const { join } = require('path');

const [SID_GESTOR, SID_VALIDADOR, SID_UNIVERSIDAD, SID_ESTADO] = process.argv.slice(2);
const DIR = process.env.VT_EVIDENCIA_DIR || __dirname;
const URL_WEB = 'http://localhost:3000';
const resultado = { pasos: [] };
function paso(nombre, ok, detalle) {
  resultado.pasos.push({ nombre, ok, detalle });
  console.log(`${ok ? 'ok' : 'FALLA'} · ${nombre}${detalle ? ` — ${detalle}` : ''}`);
  if (!ok) resultado.fallo = true;
}

async function conSesion(browser, sid, fn) {
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: 'vt_sid', value: sid, domain: 'localhost', path: '/' }]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30_000);
  try {
    await fn(page);
  } finally {
    await ctx.close();
  }
}

async function api(sid, metodo, ruta, cuerpo) {
  const res = await fetch(`http://localhost:3001/api/v1${ruta}`, {
    method: metodo,
    headers: { 'content-type': 'application/json', cookie: `vt_sid=${sid}` },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

(async () => {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');

  // 0 · el gestor deja un borrador con deseo de visibilidad para la ficha
  const creado = await api(SID_GESTOR, 'POST', '/needs', {
    title: 'auditoria deseo como nota',
    description: 'Borrador de la auditoría de seguridad: el deseo no es la vigente.',
    communeCut: '16101', sectorCode: 'salud', beneficiaryKind: 'personas', urgency: 'media',
    contactEmail: 'gestion@corporacionchillan.cl', consent: true, desiredVisibility: 'ecosystem',
  });
  paso('el gestor deja un borrador con deseo de visibilidad', creado.status === 201, `status=${creado.status}`);

  // 1 · gestor territorial: el formulario se ofrece y dice que guardar no publica
  await conSesion(browser, SID_GESTOR, async (page) => {
    await page.goto(`${URL_WEB}/canal-territorial/nueva`, { waitUntil: 'networkidle' });
    const titulo = await page.getByRole('heading', { name: /registrar necesidad territorial/i }).textContent().catch(() => null);
    const cuerpo = await page.locator('body').innerText();
    paso('el formulario se ofrece al gestor territorial', Boolean(titulo));
    paso('la pantalla dice que guardar no publica', /Guardar no publica/i.test(cuerpo));
    await page.screenshot({ path: join(DIR, '01-form-gestor-guardar-no-publica.png'), fullPage: true });
  });

  // 2 · validador: el deseo del gestor viaja como nota, no como vigente
  await conSesion(browser, SID_VALIDADOR, async (page) => {
    await page.goto(`${URL_WEB}/canal-territorial/validacion`, { waitUntil: 'networkidle' });
    const conDeseo = page.locator('ul li button', { hasText: 'Deseo del gestor:' }).first();
    await conDeseo.waitFor({ state: 'visible' });
    await conDeseo.click();
    await page.getByText('El gestor pidió que se viera:').first().waitFor({ state: 'visible' });
    const ficha = await page.locator('section[aria-labelledby="ficha-titulo"]').innerText().catch(() => '');
    paso('la ficha muestra el deseo como nota (FR-003)', /El gestor pidió que se viera:[\s\S]*deseo, no la visibilidad vigente/.test(ficha));
    paso('la vigente que se fija es decisión de quien valida', /Visibilidad al admitir/.test(ficha));
    await page.locator('section[aria-labelledby="ficha-titulo"]').screenshot({ path: join(DIR, '02-ficha-validador-deseo-como-nota.png') }).catch(async () => {
      await page.screenshot({ path: join(DIR, '02-ficha-validador-deseo-como-nota.png'), fullPage: true });
    });
  });

  // 3 · universidad (no territorial): la ruta no se ofrece
  await conSesion(browser, SID_UNIVERSIDAD, async (page) => {
    await page.goto(`${URL_WEB}/canal-territorial/nueva`, { waitUntil: 'networkidle' });
    await page.getByText('Cargando tu sesión…').waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(500);
    const cuerpo = await page.locator('body').innerText();
    paso('la ruta del canal no se ofrece a la universidad', !/registrar necesidad territorial/i.test(cuerpo), `texto="${cuerpo.replace(/\s+/g, ' ').slice(0, 90)}"`);
    await page.screenshot({ path: join(DIR, '03-nueva-vista-universidad-404.png'), fullPage: true });
  });

  // 4 · estado (observador): la ruta no se ofrece
  await conSesion(browser, SID_ESTADO, async (page) => {
    await page.goto(`${URL_WEB}/canal-territorial/nueva`, { waitUntil: 'networkidle' });
    await page.getByText('Cargando tu sesión…').waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(500);
    const cuerpo = await page.locator('body').innerText();
    paso('la ruta del canal no se ofrece al observador', !/registrar necesidad territorial/i.test(cuerpo), `texto="${cuerpo.replace(/\s+/g, ' ').slice(0, 90)}"`);
    await page.screenshot({ path: join(DIR, '04-nueva-vista-estado-404.png'), fullPage: true });

    await page.goto(`${URL_WEB}/canal-territorial/carga`, { waitUntil: 'networkidle' });
    await page.getByText('Cargando tu sesión…').waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(500);
    const cuerpo2 = await page.locator('body').innerText();
    paso('la carga tampoco se ofrece al observador', !/carga por archivo del canal/i.test(cuerpo2), `texto="${cuerpo2.replace(/\s+/g, ' ').slice(0, 90)}"`);
    await page.screenshot({ path: join(DIR, '05-carga-estado-404.png'), fullPage: true });
  });

  writeFileSync(join(DIR, 'capturas-recibo.json'), JSON.stringify(resultado, null, 2));
  console.log(resultado.fallo ? 'CAPTURAS EN ROJO' : 'CAPTURAS EN VERDE');
  process.exit(resultado.fallo ? 1 : 0);
})().catch((e) => {
  console.error('abortado:', e.message);
  process.exit(1);
});
