/**
 * T023 (#005) — recorrido en navegador del VALIDADOR por la página de carga
 * del canal (`/canal-territorial/carga`).
 *
 * Acredita la verificación de T023 (#452): la subida del archivo (pegar el
 * CSV), la elección explícita ensayo/aplicar y el informe fila a fila que
 * cuadra (SC-004). El CSV es el de tres filas de `contracts/carga.md`:
 * válida, sin comuna, repetida en comuna+sector contra un borrador que Carla
 * deja antes por el formulario.
 *
 * Chrome real lanzado a mano con `--remote-debugging-port=9222`, SIN
 * `--enable-automation`. Sesiones acuñadas por fuera con `acunar-sesion.cli.ts`
 * (la identidad la pone la base):
 *
 *   node recorrido-t023.cjs <sid-maría> <sid-carla>
 */
'use strict';

const { chromium } = require(process.env.VT_PLAYWRIGHT_CORE);
const { writeFileSync } = require('fs');
const { join } = require('path');

const SID_MARIA = process.argv[2];
const SID_CARLA = process.argv[3];
if (!SID_MARIA || !SID_CARLA) {
  console.error('uso: node recorrido-t023.cjs <sid de María (validador)> <sid de Carla (gestor)>');
  process.exit(2);
}

const DIR = process.env.VT_EVIDENCIA_DIR || __dirname;
const URL_WEB = 'http://localhost:3000';
const URL_API = 'http://localhost:3001/api/v1';

const RUN = `r023-${Date.now().toString(36)}`;
const CUT_CHILLAN = '16101';

/** El CSV de tres filas del contrato: válida / sin comuna / repetida.
 * La válida va en sector «vivienda» para no colisionar con el borrador
 * preexistente (salud), igual que la suite T022 usa educación. */
const CSV_DEL_CASO =
  'communeCut;sectorCode;title;description;contactEmail;consent\n' +
  `${CUT_CHILLAN};vivienda;${RUN} válida;"Texto de la fila válida «${RUN}».";gestion@corporacionchillan.cl;true\n` +
  `;salud;${RUN} sin comuna;"Texto sin comuna «${RUN}».";gestion@corporacionchillan.cl;true\n` +
  `${CUT_CHILLAN};salud;${RUN} repetida;"Texto de la fila repetida «${RUN}».";gestion@corporacionchillan.cl;true`;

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

/** Borra los fixtures de corridas de este driver (títulos «r023-*»): la base
 * es scratch y el dedup comuna+sector exige que no queden borradores ajenos
 * al lote, igual que la suite T022 limpia las suyas en su afterAll. Como el
 * preflight (scripts/preflight-entorno.mjs), entra por `docker exec psql -U
 * postgres`: el RLS es FORZADA y el superusuario la atraviesa. */
async function limpiarRestos() {
  const { execFile } = require('child_process');
  const { promisify } = require('util');
  const ejecutar = promisify(execFile);
  const sql = [
    "DELETE FROM canal_carga_fila WHERE need_id IN (SELECT id FROM need WHERE title LIKE 'r023-%') OR candidata_de IN (SELECT id FROM need WHERE title LIKE 'r023-%')",
    "DELETE FROM canal_carga_fila WHERE columnas::text LIKE '%r023-%'",
    "DELETE FROM field_origin WHERE subject_id IN (SELECT id FROM need WHERE title LIKE 'r023-%')",
    "DELETE FROM audit_event WHERE subject_id IN (SELECT id FROM need WHERE title LIKE 'r023-%')",
    "DELETE FROM need_idempotencia WHERE need_id IN (SELECT id FROM need WHERE title LIKE 'r023-%')",
    "DELETE FROM need WHERE title LIKE 'r023-%'",
  ].join('; ');
  await ejecutar('docker', ['exec', '-i', 'vt_postgres', 'psql', '-U', 'postgres', '-d', 'vt', '-c', sql]);
}

(async () => {
  await limpiarRestos();
  // ——— Preparación: Carla deja el borrador contra el que choca la fila 3 ———
  const previo = await api(SID_CARLA, 'GET', '/needs?status=draft&limit=100');
  const base = (Array.isArray(previo.json) ? previo.json : []).length;
  const r = await api(SID_CARLA, 'POST', '/needs', {
    title: `${RUN} preexistente`,
    description: 'Borrador contra el que choca la fila repetida.',
    communeCut: CUT_CHILLAN,
    sectorCode: 'salud',
    contactEmail: 'gestion@corporacionchillan.cl',
  });
  paso('el gestor deja el borrador preexistente', r.status === 201, `status=${r.status}`);

  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const ctx = browser.contexts()[0];
  await ctx.addCookies([{ name: 'vt_sid', value: SID_MARIA, domain: 'localhost', path: '/' }]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(45_000);

  await page.goto(`${URL_WEB}/canal-territorial/carga`, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: /carga del canal|canal territorial/i }).first().waitFor();
  paso('la página de carga se ofrece a la sesión con mandato', true);
  await page.screenshot({ path: join(DIR, '01-pagina-de-carga.png'), fullPage: true });

  // ——— Ensayo: valida y reporta sin escribir ———
  await page.locator('#csv-del-canal').fill(CSV_DEL_CASO);
  const modoEnsayo = await page.locator('#modo-ensayo').isChecked();
  paso('el modo por defecto es ensayo (no escribe)', modoEnsayo);
  await page.getByRole('button', { name: 'Ensayar la carga' }).click();
  await page.locator('#informe-titulo').waitFor({ state: 'visible' });
  const tituloInforme = await page.locator('#informe-titulo').textContent();
  paso('el informe del ensayo aparece marcado como ensayo', /ensayo/.test(tituloInforme), tituloInforme.trim());
  const totales = await page.locator('p[role="status"]').first().textContent();
  paso('los totales cuadran (SC-004)', /el informe cuadra/.test(totales), totales.trim());
  await page.locator('section[aria-labelledby="informe-titulo"]').screenshot({ path: join(DIR, '02-informe-del-ensayo.png') });

  const itemsEnsayo = await page.locator('#informe-titulo').locator('..').locator('li, [class*="item"], tr').allInnerTexts().catch(() => []);
  paso('el informe va fila a fila', itemsEnsayo.length >= 3, `${itemsEnsayo.length} filas listadas`);

  const trasEnsayo = await api(SID_CARLA, 'GET', '/needs?status=draft&limit=100');
  const draftTrasEnsayo = (Array.isArray(trasEnsayo.json) ? trasEnsayo.json : []).filter((n) =>
    JSON.stringify(n).includes(RUN),
  ).length;
  paso('el ensayo no escribió nada', draftTrasEnsayo === 1, `borradores del run: ${draftTrasEnsayo} (sólo el preexistente)`);

  // ——— Aplicar: crea los borradores ———
  await page.locator('#modo-aplicar').check();
  await page.getByRole('button', { name: 'Cargar y crear borradores' }).click();
  await page.locator('#informe-titulo').waitFor({ state: 'visible' });
  await page.waitForTimeout(600);
  const tituloAplicado = await page.locator('#informe-titulo').textContent();
  paso('el informe de la carga aplicada aparece (sin marca de ensayo)', !/ensayo/.test(tituloAplicado), tituloAplicado.trim());
  const totalesAplicado = await page.locator('p[role="status"]').first().textContent();
  paso('los totales del aplicado cuadran (SC-004)', /el informe cuadra/.test(totalesAplicado), totalesAplicado.trim());
  await page.locator('section[aria-labelledby="informe-titulo"]').screenshot({ path: join(DIR, '03-informe-aplicado.png') });

  const itemsAplicado = await page.locator('#informe-titulo').locator('..').locator('li, [class*="item"], tr').allInnerTexts().catch(() => []);
  const hayCreada = itemsAplicado.some((t) => /creada/i.test(t));
  const hayRechazada = itemsAplicado.some((t) => /rechazad/i.test(t) && /comuna/i.test(t));
  const hayCandidata = itemsAplicado.some((t) => /candidata/i.test(t));
  paso('fila a fila: 1 creada + 1 rechazada (motivo) + 1 candidata', hayCreada && hayRechazada && hayCandidata,
    `creada=${hayCreada} rechazada=${hayRechazada} candidata=${hayCandidata}`);

  const finales = await api(SID_CARLA, 'GET', '/needs?status=draft&limit=100');
  const delRun = (Array.isArray(finales.json) ? finales.json : []).filter((n) => JSON.stringify(n).includes(RUN));
  const creadoPorLaCarga = delRun.filter((n) => n.title !== `${RUN} preexistente`);
  paso('aplicar creó exactamente un borrador nuevo (la fila válida)', creadoPorLaCarga.length === 1,
    `nuevos del run: ${creadoPorLaCarga.length}`);
  resultado.medidas.creadoPorLaCarga = creadoPorLaCarga.map((n) => n.id);

  writeFileSync(join(DIR, 'recibo.json'), JSON.stringify(resultado, null, 2));
  await page.close();
  await limpiarRestos();
  console.log(resultado.fallo ? 'RECORRIDO EN ROJO' : 'RECORRIDO EN VERDE');
  process.exit(resultado.fallo ? 1 : 0);
})().catch((error) => {
  console.error('recorrido abortado:', error.message);
  try {
    resultado.error = error.message;
    writeFileSync(join(DIR, 'recibo.json'), JSON.stringify(resultado, null, 2));
  } catch {}
  limpiarRestos().finally(() => process.exit(1));
});
