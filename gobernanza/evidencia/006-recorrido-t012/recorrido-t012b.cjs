/**
 * T012 (#006) — fase B: los cuatro criterios SC en el Chrome real.
 *
 * Con la sesión de Rodrigo Pérez (representante empresarial de la empresa de
 * Ñuble creada en la fase A):
 *   SC-001/SC-002 · dos recorridos (predio y empresa grande) producen dos
 *                    textos distintos, en palabras de ella.
 *   SC-003          · convertir no publica: el desafío nace draft+private, y el
 *                    objetivo se pre-rellena con su «resultado que busca».
 * Con la sesión universitaria (María Fuentes, UNACH, gestor institucional):
 *   SC-004          · la universidad de la región lee la necesidad convertida.
 *
 * Uso: node recorrido-t012b.cjs <sid empresa> <sid universidad>
 */
'use strict';

const { chromium } = require(process.env.VT_PLAYWRIGHT_CORE);
const { writeFileSync } = require('fs');
const { join } = require('path');

const [SID_EMPRESA, SID_UNIVERSIDAD] = process.argv.slice(2);
if (!SID_EMPRESA || !SID_UNIVERSIDAD) {
  console.error('uso: node recorrido-t012b.cjs <sid empresa> <sid universidad>');
  process.exit(2);
}

const DIR = process.env.VT_EVIDENCIA_DIR || __dirname;
const URL_WEB = 'http://localhost:3000';
const URL_API = 'http://localhost:3001/api/v1';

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

  async function recorrido(perfil, captura) {
    await page.goto(`${URL_WEB}/needs/new`, { waitUntil: 'networkidle' });
    await page.getByText('Antes de escribir el párrafo, respóndete esto').waitFor();
    for (const [label, texto] of Object.entries(perfil)) {
      await page.getByLabel(label).fill(texto);
    }
    await page.screenshot({ path: join(DIR, captura), fullPage: true });
    await page.getByRole('button', { name: 'Guardar borrador' }).click();
    await page.waitForURL(/\/needs\/[0-9a-f-]+$/, { timeout: 45_000 });
    const id = page.url().match(/\/needs\/([0-9a-f-]+)$/)[1];
    await page.waitForLoadState('networkidle');
    return id;
  }

  async function descripcionDe(id) {
    const res = await ctx.request.get(`${URL_API}/needs/${id}`);
    if (res.status() !== 200) return null;
    const ficha = await res.json();
    return ficha.description ?? null;
  }

  // ═══ SC-001 · SC-002 · dos perfiles, dos textos, en palabras de ella ═══
  await entrarComo(SID_EMPRESA, '/needs/new');
  const delPredio = await recorrido(
    {
      'Qué produce o vende': 'Un predio: dos hectáreas de hortalizas para la feria',
      'A quién vende hoy y a quién no llega': 'Sólo a la feria de Chillán; no llego a mayoristas',
      'Resultado que busca': 'Vender la cosecha entera en la comuna',
    },
    '04-cuestionario-predio.png',
  );
  const textoPredio = await descripcionDe(delPredio);
  resultado.medidas.needPredio = delPredio;
  paso(
    'SC-002 · el borrador del predio se lee en sus palabras',
    Boolean(textoPredio) && textoPredio.includes('dos hectáreas') && textoPredio.includes('no llego a mayoristas'),
    textoPredio?.replace(/\n+/g, ' · '),
  );
  await page.screenshot({ path: join(DIR, '05-borrador-predio.png'), fullPage: true });

  const deLaGrande = await recorrido(
    {
      'Qué produce o vende': 'Planta procesadora con tres líneas de envasado',
      'A quién vende hoy y a quién no llega': 'Exporto a tres países; no vendo en línea',
      'Resultado que busca': 'Abrir canal digital en un año',
    },
    '06-cuestionario-empresa-grande.png',
  );
  const textoGrande = await descripcionDe(deLaGrande);
  resultado.medidas.needEmpresaGrande = deLaGrande;
  paso(
    'SC-001 · un predio y una empresa grande no terminan en el mismo párrafo',
    Boolean(textoGrande) && textoGrande !== textoPredio && textoGrande.includes('tres líneas'),
    textoGrande?.replace(/\n+/g, ' · '),
  );

  // ═══ SC-003 · convertir no publica; la semilla es el objetivo ═══
  await page.goto(`${URL_WEB}/needs/${deLaGrande}`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Empezar la conversión' }).click();
  await page.getByLabel('Problema (título del desafío)').waitFor();
  await page.getByRole('button', { name: 'Continuar' }).click();
  const objetivo = page.locator('#conv-objective');
  await objetivo.waitFor();
  const valorObjetivo = await objetivo.inputValue();
  paso(
    'SC-003a · el objetivo se pre-rellena con su «resultado que busca», editable',
    valorObjetivo === 'Abrir canal digital en un año',
    valorObjetivo,
  );
  await page.screenshot({ path: join(DIR, '07-objetivo-semilla.png'), fullPage: true });
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('button', { name: 'Revisar y confirmar' }).click();
  await page.getByRole('button', { name: 'Crear desafío en borrador' }).click();
  await page.getByText('Desafío creado en borrador. No está publicado.').waitFor();
  paso('SC-003b · convertir no publica: el desafío nace en borrador', true);
  await page.screenshot({ path: join(DIR, '08-desafio-creado.png'), fullPage: true });

  // ═══ SC-004 · la universidad de la región lee la convertida ═══
  await entrarComo(SID_UNIVERSIDAD, '/');
  const res = await ctx.request.get(`${URL_API}/needs/${deLaGrande}`);
  const ficha = res.status() === 200 ? await res.json() : null;
  paso(
    'SC-004 · la universidad de la región lee la necesidad convertida',
    res.status() === 200 && Boolean(ficha?.description?.includes('tres líneas')),
    `status=${res.status()}`,
  );
  if (res.status() === 200) {
    await page.goto(`${URL_WEB}/needs/${deLaGrande}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(DIR, '09-universidad-lee.png'), fullPage: true });
  }

  writeFileSync(join(DIR, 'recibo.json'), JSON.stringify(resultado, null, 2));
  await page.close();
  console.log(resultado.fallo ? 'FASE B EN ROJO' : 'FASE B EN VERDE');
  process.exit(resultado.fallo ? 1 : 0);
})().catch((error) => {
  console.error('fase B abortada:', error.message);
  try {
    resultado.error = error.message;
    writeFileSync(join(DIR, 'recibo.json'), JSON.stringify(resultado, null, 2));
  } catch {}
  process.exit(1);
});
