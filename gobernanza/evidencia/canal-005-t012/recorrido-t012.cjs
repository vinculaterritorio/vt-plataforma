/**
 * T012 (#005) — recorrido en navegador del gestor por el formulario del canal.
 *
 * Acredita SC-001 (alta en menos de tres minutos con los datos a mano) y
 * SC-002 (el texto guardado es el enviado, verbatim), con Chrome real sin
 * --enable-automation. Se corre con el node de WINDOWS contra la instancia de
 * Chrome que ya escucha en 127.0.0.1:9222 (la base vt local va por el API):
 *
 *   "C:\Program Files\nodejs\node.exe" \\
 *     \\wsl.localhost\Ubuntu-24.04\home\herre\projects\vt\gobernanza\evidencia\canal-005-t012\recorrido-t012.cjs
 *
 * La sesión del gestor (Carla Muñoz, Corporación Territorial de Chillán …006)
 * se acuña por fuera con `acunar-sesion.cli.ts` y se inyecta como vt_sid:
 * quien presta identidad es la base, no el cliente (FR-006).
 */
'use strict';

const { chromium } = require(process.env.VT_PLAYWRIGHT_CORE);
const { writeFileSync } = require('fs');
const { join } = require('path');

const SID = process.argv[2];
if (!SID) {
  console.error('uso: node recorrido-t012.cjs <sid de la sesión del gestor>');
  process.exit(2);
}

const DIR = process.env.VT_EVIDENCIA_DIR || __dirname;
const URL_WEB = 'http://localhost:3000';
const URL_API = 'http://localhost:3001/api/v1';

const TEXTO_DEL_CASO =
  'Escasez de agua potable en el sector norte de Chillán.\n\n' +
  '«El estanque de Las Toscas» abastece a 40 familias y desde marzo falla la bomba. ' +
  '¡Urge coordinar con la empresa sanitaria!';

const resultado = { pasos: [], medidas: {} };
function paso(nombre, ok, detalle) {
  resultado.pasos.push({ nombre, ok, detalle });
  console.log(`${ok ? 'ok' : 'FALLA'} · ${nombre}${detalle ? ` — ${detalle}` : ''}`);
  if (!ok) resultado.fallo = true;
}

/** Elige una opción del Combobox de @vt/ui: click, filtra, click en la opción. */
async function elegirCombobox(page, id, textoOpcion) {
  const caja = page.locator(`#${id}`);
  await caja.click();
  await caja.fill('');
  await page.keyboard.type(textoOpcion, { delay: 25 });
  await page.waitForTimeout(400);
  const normaliza = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const opcion = page
    .getByRole('option', { name: new RegExp(normaliza(textoOpcion), 'i') })
    .first();
  try {
    await opcion.click({ timeout: 5000 });
  } catch {
    // Respaldo: navegar la lista con teclado.
    await caja.press('ArrowDown');
    await page.waitForTimeout(200);
    await caja.press('Enter');
  }
  await page.waitForTimeout(200);
}

(async () => {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const ctx = browser.contexts()[0];
  await ctx.addCookies([
    { name: 'vt_sid', value: SID, domain: 'localhost', path: '/' },
  ]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(45_000);

  // ——— ANTES: el formulario, con la sesión del gestor ———
  await page.goto(`${URL_WEB}/canal-territorial/nueva`, { waitUntil: 'networkidle' });
  const titulo = page.getByRole('heading', { name: /registrar necesidad territorial/i });
  await titulo.waitFor();
  await page.screenshot({ path: join(DIR, '01-formulario-del-gestor.png'), fullPage: true });
  paso('el formulario del canal se ofrece a la sesión territorial', true);

  // ——— SC-001: el alta con los datos a mano, cronometrada ———
  const t0 = Date.now();
  await elegirCombobox(page, 'canal-region', 'uble');
  await elegirCombobox(page, 'canal-commune', 'chill');
  await elegirCombobox(page, 'canal-sector', 'salu');
  await page.locator('#canal-texto').fill(TEXTO_DEL_CASO);
  await page.locator('#canal-correo').fill('gestion@corporacionchillan.cl');
  await elegirCombobox(page, 'canal-visibilidad', 'ecosistema');

  const declara = page.locator('#canal-declaracion, label:has(#canal-declaracion)');
  await declara.first().click();
  await page.waitForTimeout(150);

  const boton = page.getByRole('button', { name: /enviar borrador/i });
  await boton.click();

  // El envío redirige a la ficha del borrador.
  await page.waitForURL(/\/needs\/[0-9a-f-]+$/, { timeout: 45_000 });
  const t1 = Date.now();
  const segundos = (t1 - t0) / 1000;
  resultado.medidas.sc001_segundos = segundos;
  paso('SC-001: alta cronometrada con los datos a mano', segundos < 180, `${segundos.toFixed(1)} s (< 180 s)`);

  const urlFicha = page.url();
  const needId = urlFicha.match(/\/needs\/([0-9a-f-]+)$/)[1];
  resultado.medidas.needId = needId;
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(DIR, '02-borrador-creado.png'), fullPage: true });

  // ——— SC-002: el texto guardado es el enviado, verbatim ———
  const api = ctx.request;
  const ficha = await (await api.get(`${URL_API}/needs/${needId}`)).json();
  const igualTexto = ficha.originalText === TEXTO_DEL_CASO;
  paso(
    'SC-002: GET /needs/:id devuelve el texto original verbatim',
    igualTexto,
    igualTexto ? 'byte a byte' : 'difiere',
  );
  paso(
    'FR-021: la visibilidad vigente nace privada aunque el deseo fue «ecosistema»',
    ficha.visibility === 'private' && ficha.status === 'draft',
    `visibility=${ficha.visibility} status=${ficha.status}`,
  );
  paso('FR-001: comuna de catálogo guardada', ficha.communeCut === '16101', `communeCut=${ficha.communeCut}`);

  // El listado «sus necesidades» muestra el borrador sin el texto crudo.
  const lista = await (await api.get(`${URL_API}/needs?status=draft&limit=50`)).json();
  const fila = (Array.isArray(lista) ? lista : []).find((n) => n.id === needId);
  paso(
    'el borrador aparece en el listado del gestor, como suyo',
    Boolean(fila) && fila.ownedByActiveOrganization === true,
    fila ? `status=${fila.status}` : 'no aparece',
  );

  resultado.medidas.ficha = {
    status: ficha.status,
    visibility: ficha.visibility,
    communeCut: ficha.communeCut,
    organizationName: ficha.organizationName ?? null,
    ownedByActiveOrganization: ficha.ownedByActiveOrganization ?? null,
  };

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
