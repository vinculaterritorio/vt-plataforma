/**
 * T017 (#005) — recorrido en navegador del VALIDADOR por la página de
 * validación del canal (`/canal-territorial/validacion`).
 *
 * Acredita la verificación de T017 (#446): la cola con el deseo del gestor
 * como nota (FR-003), la ficha individual con el contacto, el selector de
 * visibilidad en la admisión (defecto «Del ecosistema», pública sólo
 * explícita) y los tres actos (admitir / pedir antecedentes / archivar) con
 * sus efectos medidos contra el API en la misma sesión.
 *
 * Chrome real lanzado a mano con `--remote-debugging-port=9222`, SIN
 * `--enable-automation`. Las sesiones se acuñan por fuera con
 * `acunar-sesion.cli.ts` (la identidad la pone la base, no el cliente):
 *
 *   node recorrido-t017.cjs <sid-maría> <sid-carla>
 *
 * María Fuentes (…031) es gestor_institucional de UNACH (…001), la
 * organización con mandato en `canal_validador`; Carla Muñoz (…033) es
 * gestor_regional de la Corporación Territorial de Chillán (…006) y deja
 * los borradores por el canal, como en el quickstart.
 */
'use strict';

const { chromium } = require(process.env.VT_PLAYWRIGHT_CORE);
const { writeFileSync } = require('fs');
const { join } = require('path');

const SID_MARIA = process.argv[2];
const SID_CARLA = process.argv[3];
if (!SID_MARIA || !SID_CARLA) {
  console.error('uso: node recorrido-t017.cjs <sid de María (validador)> <sid de Carla (gestor)>');
  process.exit(2);
}

const DIR = process.env.VT_EVIDENCIA_DIR || __dirname;
const URL_WEB = 'http://localhost:3000';
const URL_API = 'http://localhost:3001/api/v1';

const RUN = `r017-${Date.now().toString(36)}`;
const CUT_CHILLAN = '16101';
const CORREO_DEL_CASO = 'gestion@corporacionchillan.cl';

const resultado = { pasos: [], medidas: { run: RUN } };
function paso(nombre, ok, detalle) {
  resultado.pasos.push({ nombre, ok, detalle });
  console.log(`${ok ? 'ok' : 'FALLA'} · ${nombre}${detalle ? ` — ${detalle}` : ''}`);
  if (!ok) resultado.fallo = true;
}

async function api(sid, metodo, ruta, cuerpo) {
  const res = await fetch(`${URL_API}${ruta}`, {
    method: metodo,
    headers: { 'content-type': 'application/json', ...(sid ? { cookie: `vt_sid=${sid}` } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

(async () => {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const ctx = browser.contexts()[0];
  await ctx.addCookies([{ name: 'vt_sid', value: SID_MARIA, domain: 'localhost', path: '/' }]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(45_000);

  // ——— Preparación: cuatro borradores del canal, uno por acto ———
  const nombres = ['admitir-defecto', 'admitir-publica', 'antecedentes', 'archivar'];
  const ids = {};
  for (const nombre of nombres) {
    const r = await api(SID_CARLA, 'POST', '/needs', {
      title: `${RUN} ${nombre}`,
      description: `Texto del caso «${nombre}».`,
      communeCut: CUT_CHILLAN,
      sectorCode: 'salud',
      contactEmail: CORREO_DEL_CASO,
      desiredVisibility: 'public',
    });
    paso(`el gestor deja el borrador «${nombre}»`, r.status === 201, `status=${r.status}`);
    ids[nombre] = r.json.id;
  }
  resultado.medidas.ids = ids;

  // ——— La cola del validador ———
  await page.goto(`${URL_WEB}/canal-territorial/validacion`, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: /validación del canal territorial/i }).waitFor();
  const recuento = await page.locator('span.recuento').first().textContent().catch(() => null);
  paso('la cola se ofrece a la sesión con mandato', true, recuento?.trim());
  await page.screenshot({ path: join(DIR, '01-cola-del-validador.png'), fullPage: true });

  const filaDe = (marcador) => page.locator('ul li button').filter({ hasText: marcador }).first();
  const fila = filaDe(`${RUN} admitir-defecto`);
  await fila.waitFor({ state: 'visible' });
  const textoFila = await fila.innerText();
  paso('la fila lleva el deseo del gestor como nota', /Deseo del gestor:/.test(textoFila));
  paso('la fila NO lleva el contacto (sólo la ficha individual)', !textoFila.includes(CORREO_DEL_CASO));

  // ——— La ficha: deseo como nota, contacto aquí, selector con defecto ———
  await fila.click();
  await page.getByText('Texto del caso').first().waitFor({ state: 'visible' });
  const tituloFicha = await page.locator('#ficha-titulo').textContent();
  paso('la ficha del borrador elegido se abre', tituloFicha.includes(`${RUN} admitir-defecto`), tituloFicha.trim());
  await page.waitForTimeout(400);
  await page.locator('section[aria-labelledby="ficha-titulo"]').screenshot({ path: join(DIR, '02-ficha-con-deseo-y-selector.png') });
  const notaDeseo = await page.getByText(/El gestor pidió que se viera:/).first().textContent().catch(() => '');
  paso('la ficha muestra el deseo como nota, no como vigente (FR-003)', /deseo/i.test(notaDeseo), notaDeseo?.trim().slice(0, 90));
  const contacto = await page.getByText(/Contacto del registro:/).first().textContent().catch(() => '');
  paso('el contacto sale en la ficha individual', contacto.includes(CORREO_DEL_CASO), contacto.trim().slice(0, 90));
  const defectoEcosystem = await page.locator('#visibilidad-ecosystem').isChecked();
  paso('el selector de visibilidad arranca en «Del ecosistema»', defectoEcosystem);

  // ——— Acto 1: admitir con el defecto ———
  await page.getByRole('button', { name: 'Admitir', exact: true }).click();
  await page.getByRole('status').first().waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(600);
  let f = await api(SID_MARIA, 'GET', `/canal-territorial/borradores/${ids['admitir-defecto']}`);
  paso(
    'admitir con el defecto: draft → structured, visibility=ecosystem',
    f.json?.status === 'structured' && f.json?.visibility === 'ecosystem',
    `status=${f.json?.status} visibility=${f.json?.visibility}`,
  );
  resultado.medidas.admitirDefecto = { status: f.json?.status, visibility: f.json?.visibility };

  // ——— Acto 2: admitir marcando «Pública» (sólo explícita) ———
  await filaDe(`${RUN} admitir-publica`).click();
  await page.getByText('Texto del caso').first().waitFor({ state: 'visible' });
  await page.locator('#visibilidad-public').check();
  await page.getByRole('button', { name: 'Admitir', exact: true }).click();
  await page.waitForTimeout(800);
  f = await api(SID_MARIA, 'GET', `/canal-territorial/borradores/${ids['admitir-publica']}`);
  paso('admitir marcando «Pública»: visibility=public', f.json?.visibility === 'public', `visibility=${f.json?.visibility}`);
  resultado.medidas.admitirPublica = { visibility: f.json?.visibility };

  // ——— Acto 3: pedir antecedentes (sigue draft) ———
  await filaDe(`${RUN} antecedentes`).click();
  await page.getByText('Texto del caso').first().waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Pedir antecedentes' }).click();
  await page.waitForTimeout(800);
  f = await api(SID_MARIA, 'GET', `/canal-territorial/borradores/${ids['antecedentes']}`);
  paso('pedir antecedentes: el borrador sigue draft', f.json?.status === 'draft', `status=${f.json?.status}`);
  resultado.medidas.antecedentes = { status: f.json?.status };

  // ——— Acto 4: archivar (sale de la cola, entra a archivados) ———
  await filaDe(`${RUN} archivar`).click();
  await page.getByText('Texto del caso').first().waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Archivar', exact: true }).click();
  const dialogo = page.getByRole('dialog');
  await dialogo.getByRole('button', { name: 'Archivar', exact: true }).click();
  await page.waitForTimeout(800);
  const archivados = await api(SID_MARIA, 'GET', '/canal-territorial/borradores?estado=archivados');
  const estaArchivado = (archivados.json?.items ?? archivados.json ?? []).some((n) => n.id === ids['archivar']);
  paso('archivar: sale de la cola y aparece en «Archivados»', archivados.status === 200 && estaArchivado);
  resultado.medidas.archivado = { enArchivados: estaArchivado };
  await page.getByRole('radio', { name: 'Archivados' }).check().catch(() => {});
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(DIR, '03-archivados.png'), fullPage: true }).catch(() => {
    resultado.pasos.push({ nombre: 'captura de archivados (decorativa)', ok: true, detalle: 'no disponible' });
  });

  writeFileSync(join(DIR, 'recibo.json'), JSON.stringify(resultado, null, 2));
  await page.close();
  console.log(resultado.fallo ? 'RECORRIDO EN ROJO' : 'RECORRIDO EN VERDE');
  process.exit(resultado.fallo ? 1 : 0);
})().catch((error) => {
  console.error('recorrido abortado:', error.message);
  try {
    resultado.error = error.message;
    writeFileSync(join(DIR, 'recibo.json'), JSON.stringify(resultado, null, 2));
  } catch {}
  process.exit(1);
});
