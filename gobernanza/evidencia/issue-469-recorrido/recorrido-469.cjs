/**
 * #469 — recorrido en navegador: el tipo territorial se da de alta y se ve.
 *
 * Acredita el criterio 1 en Chrome real (Windows, sin --enable-automation) y
 * recorre los criterios 3 y 5 en pantallas reales. Se corre con el node de
 * WINDOWS contra la instancia de Chrome que ya escucha en 127.0.0.1:9222:
 *
 *   "C:\Program Files\nodejs\node.exe" \\
 *     \\wsl.localhost\Ubuntu-24.04\home\herre\projects\vt\gobernanza\evidencia\issue-469-recorrido\recorrido-469.cjs
 *
 * Las sesiones se acuñan por fuera con `acunar-sesion.cli.ts` contra la base
 * que sirve vt_api (la del compose) y se inyectan como vt_sid: la identidad la
 * pone la base, no el cliente.
 *
 *   node recorrido-469.cjs <sid administración> <sid gestor territorial>
 */
'use strict';

const { chromium } = require(process.env.VT_PLAYWRIGHT_CORE);
const { writeFileSync } = require('fs');
const { join } = require('path');

const [SID_ADMIN, SID_GESTOR] = process.argv.slice(2);
if (!SID_ADMIN || !SID_GESTOR) {
  console.error('uso: node recorrido-469.cjs <sid administración> <sid gestor>');
  process.exit(2);
}

const DIR = process.env.VT_EVIDENCIA_DIR || __dirname;
const URL_WEB = 'http://localhost:3000';

const NUEVA_ORG = 'Corporación Territorial de Prueba 469';

const resultado = { pasos: [], medidas: {} };
function paso(nombre, ok, detalle) {
  resultado.pasos.push({ nombre, ok, detalle: detalle ?? null });
  console.log(`${ok ? 'ok' : 'FALLA'} · ${nombre}${detalle ? ` — ${detalle}` : ''}`);
  if (!ok) resultado.fallo = true;
}

(async () => {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const ctx = browser.contexts()[0];
  const page = await ctx.newPage();
  page.setDefaultTimeout(90_000);

  async function entrarComo(sid, ruta) {
    await ctx.clearCookies();
    await ctx.addCookies([{ name: 'vt_sid', value: sid, domain: 'localhost', path: '/' }]);
    await page.goto(`${URL_WEB}${ruta}`, { waitUntil: 'networkidle' });
  }

  /** Los textos de las opciones de un <select> (sin la de placeholder vacío). */
  async function opcionesDelSelect(id) {
    return page.locator(`#${id} option`).evaluateAll((ops) =>
      ops.map((o) => ({ valor: o.value, texto: o.textContent.trim() })).filter((o) => o.valor !== ''),
    );
  }

  // ═══ 1 · El alta ofrece el tipo territorial, y el alta crea la organización ═══
  await entrarComo(SID_ADMIN, '/admin/organizations');
  await page.locator('#org-kind').waitFor();

  const opcionesTipo = await opcionesDelSelect('org-kind');
  resultado.medidas.tiposDelAlta = opcionesTipo;
  paso(
    'el alta ofrece «Organización territorial» con su etiqueta',
    opcionesTipo.some((o) => o.valor === 'territorial' && o.texto === 'Organización territorial'),
    JSON.stringify(opcionesTipo),
  );
  await page.screenshot({ path: join(DIR, '01-alta-ofrece-territorial.png'), fullPage: true });

  await page.locator('#org-legal-name').fill(NUEVA_ORG);
  await page.locator('#org-kind').selectOption('territorial');
  await page.getByRole('button', { name: 'Dar de alta organización' }).click();
  await page.getByRole('status').filter({ hasText: 'quedó dada de alta' }).waitFor();
  await page.waitForLoadState('networkidle');

  const fila = page.locator('tbody tr', { hasText: NUEVA_ORG });
  const tipoEnTabla = (await fila.locator('td[data-label="Tipo"]').textContent()).trim();
  paso('el alta crea la organización territorial y la tabla dice su tipo', tipoEnTabla === 'Organización territorial', tipoEnTabla);
  resultado.medidas.tipoEnTabla = tipoEnTabla;
  await page.screenshot({ path: join(DIR, '02-alta-creada.png'), fullPage: true });

  // ═══ 3 · El diálogo de asignación, con la territorial elegida, ofrece sólo gestor_regional ═══
  await page.goto(`${URL_WEB}/admin/users`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /^Asignar organización/ }).first().click();
  await page.locator('#asignar-org').waitFor();
  await page.locator('#asignar-org').selectOption({ label: NUEVA_ORG });
  await page.waitForTimeout(300);

  const opcionesRol = await opcionesDelSelect('asignar-rol');
  resultado.medidas.rolesParaLaTerritorial = opcionesRol;
  paso(
    'con la territorial elegida el diálogo ofrece sólo «Gestor regional»',
    opcionesRol.length === 1 && opcionesRol[0].valor === 'gestor_regional' && opcionesRol[0].texto === 'Gestor regional',
    JSON.stringify(opcionesRol),
  );
  await page.screenshot({ path: join(DIR, '03-asignacion-solo-gestor-regional.png'), fullPage: true });
  await page.getByRole('button', { name: 'Cancelar' }).click();

  // ═══ 5 · El chip y el conmutador dicen el tipo junto al rol ═══
  await entrarComo(SID_GESTOR, '/');
  await page.locator('header').getByText('Gestor regional · Organización territorial').waitFor();
  paso('el chip del gestor territorial se lee «Gestor regional · Organización territorial»', true);
  await page.screenshot({ path: join(DIR, '04-chip-gestor-territorial.png'), fullPage: true });

  await page.getByRole('button', { name: /Contexto activo/ }).click();
  await page.getByRole('heading', { name: 'Cambiar contexto' }).waitFor();
  const opcionTerritorial = page.getByRole('button', {
    name: /Corporación Territorial de Chillán, Gestor regional · Organización territorial/,
  });
  paso('el conmutador distingue la territorial de la Secretaría Técnica por el tipo', await opcionTerritorial.count() > 0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(DIR, '05-conmutador.png'), fullPage: true });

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
