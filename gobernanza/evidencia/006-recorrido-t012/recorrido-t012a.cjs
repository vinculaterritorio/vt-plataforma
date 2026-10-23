/**
 * T012 (#006) — fase A: la administración deja listo el escenario del recorrido.
 *
 * En el Chrome real (Windows, sin --enable-automation), con la sesión acuñada
 * de la administración de plataforma: da de alta «Agro Recorrido T012 Ñuble
 * SpA» (empresa, comuna Chillán 16101) y le asigna a Rodrigo Pérez una
 * membresía de representante empresarial, para que la lectura regional de
 * SC-004 (UNACH, Ñuble) tenga una empresa de su región.
 *
 * Uso (node de Windows, VT_PLAYWRIGHT_CORE apuntando a playwright-core):
 *   node recorrido-t012a.cjs <sid administración> <orgId universidad lectora>
 */
'use strict';

const { chromium } = require(process.env.VT_PLAYWRIGHT_CORE);
const { writeFileSync } = require('fs');
const { join } = require('path');

const [SID_ADMIN, ORG_UNIVERSIDAD] = process.argv.slice(2);
if (!SID_ADMIN || !ORG_UNIVERSIDAD) {
  console.error('uso: node recorrido-t012a.cjs <sid administración> <orgId universidad>');
  process.exit(2);
}

const DIR = process.env.VT_EVIDENCIA_DIR || __dirname;
const URL_WEB = 'http://localhost:3000';
const URL_API = 'http://localhost:3001/api/v1';
const NUEVA_ORG = 'Agro Recorrido T012 Ñuble SpA';

const resultado = { pasos: [] };
function paso(nombre, ok, detalle) {
  resultado.pasos.push({ nombre, ok, detalle: detalle ?? null });
  console.log(`${ok ? 'ok' : 'FALLA'} · ${nombre}${detalle ? ` — ${detalle}` : ''}`);
  if (!ok) resultado.fallo = true;
}

async function elegirCombobox(page, id, textoOpcion) {
  const caja = page.locator(`#${id}`);
  await caja.click();
  await caja.fill('');
  await page.keyboard.type(textoOpcion, { delay: 25 });
  await page.waitForTimeout(400);
  const normaliza = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const opcion = page.getByRole('option', { name: new RegExp(normaliza(textoOpcion), 'i') }).first();
  try {
    await opcion.click({ timeout: 5000 });
  } catch {
    await caja.press('ArrowDown');
    await page.waitForTimeout(200);
    await caja.press('Enter');
  }
  await page.waitForTimeout(200);
}

(async () => {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const ctx = browser.contexts()[0];
  const page = await ctx.newPage();
  page.setDefaultTimeout(90_000);

  await ctx.clearCookies();
  await ctx.addCookies([{ name: 'vt_sid', value: SID_ADMIN, domain: 'localhost', path: '/' }]);

  // 1 · Alta de la empresa en Chillán (idempotente: una corrida anterior pudo
  // dejarla creada; el recorrido no depende de repetir el alta).
  let creada = null;
  try {
    const orgsPrevias = await (await ctx.request.get(`${URL_API}/admin/organizations`)).json();
    creada = (Array.isArray(orgsPrevias) ? orgsPrevias : []).find(
      (o) => o.organizationName === NUEVA_ORG,
    );
  } catch {}
  if (creada) {
    paso('la empresa de Ñuble ya estaba dada de alta (corrida anterior)', true, creada.organizationId);
  } else {
    await page.goto(`${URL_WEB}/admin/organizations`, { waitUntil: 'networkidle' });
    await page.locator('#org-kind').waitFor();
    await page.locator('#org-legal-name').fill(NUEVA_ORG);
    await page.locator('#org-kind').selectOption('empresa');
    await elegirCombobox(page, 'org-comuna', 'chill');
    await page.getByRole('button', { name: 'Dar de alta organización' }).click();
    await page.getByRole('status').filter({ hasText: 'quedó dada de alta' }).waitFor();
    paso('la administración da de alta la empresa de Ñuble', true);
    await page.screenshot({ path: join(DIR, '01-alta-empresa.png'), fullPage: true });
  }

  // El id de la organización, como lo ve el API.
  const orgs = await (await ctx.request.get(`${URL_API}/admin/organizations`)).json();
  creada = (Array.isArray(orgs) ? orgs : []).find((o) => o.organizationName === NUEVA_ORG);
  paso('la organización nueva responde en el API', Boolean(creada), creada?.organizationId);
  resultado.organizationId = creada?.organizationId ?? null;

  // 2 · Membresía de Rodrigo Pérez en ella (rol del tipo: representante empresarial).
  await page.goto(`${URL_WEB}/admin/users`, { waitUntil: 'networkidle' });
  await page
    .locator('tr', { hasText: 'Rodrigo Pérez' })
    .getByRole('button', { name: /^(Asignar|Añadir) organización/ })
    .click();
  await page.locator('#asignar-org').waitFor();
  await page.locator('#asignar-org').selectOption({ label: NUEVA_ORG });
  await page.waitForTimeout(300);
  const roles = await page
    .locator('#asignar-rol option')
    .evaluateAll((ops) =>
      ops.map((o) => ({ value: o.value, texto: o.textContent.trim() })).filter((o) => o.value !== ''),
    );  paso(
    'para la empresa, el diálogo ofrece sólo el rol de su tipo',
    roles.length === 1 && roles[0].value === 'representante_empresarial',
    JSON.stringify(roles),
  );
  await page.screenshot({ path: join(DIR, '02-asignacion-rol.png'), fullPage: true });
  // El rol hay elegirlo aunque sea el único: el botón pide los dos campos.
  await page.locator('#asignar-rol').selectOption('representante_empresarial');
  await page.getByRole('button', { name: 'Asignar', exact: true }).click();
  await page.waitForLoadState('networkidle');
  paso('la membresía de Rodrigo quedó asignada', true);
  await page.screenshot({ path: join(DIR, '03-membresia-asignada.png'), fullPage: true });

  resultado.orgUniversidad = ORG_UNIVERSIDAD;
  writeFileSync(join(DIR, 'recibo-fase-a.json'), JSON.stringify(resultado, null, 2));
  await page.close();
  console.log(resultado.fallo ? 'FASE A EN ROJO' : 'FASE A EN VERDE');
  process.exit(resultado.fallo ? 1 : 0);
})().catch((error) => {
  console.error('fase A abortada:', error.message);
  try {
    resultado.error = error.message;
    writeFileSync(join(DIR, 'recibo-fase-a.json'), JSON.stringify(resultado, null, 2));
  } catch {}
  process.exit(1);
});
