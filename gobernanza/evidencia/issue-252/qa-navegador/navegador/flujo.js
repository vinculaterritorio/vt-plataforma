async (page) => {
  // QA #252 — flujo de navegador reproducible. Requiere sesión de María Fuentes (…031)
  // en contexto UAC · Gestor institucional (membresía …011). FASE = 'antes' | 'despues'.
  const FASE = globalThis.__QA252_FASE || 'antes';
  const DIR = '.playwright-mcp/qa252/';
  const B = 'http://127.0.0.1:3100';
  const res = { fase: FASE, pasos: [] };
  await page.goto(B + '/memberships');
  await page.getByRole('heading', { name: 'Membresías', level: 1 }).waitFor();
  await page.getByRole('button', { name: 'Revocar membresía de Carla Muñoz' }).or(page.getByRole('button', { name: 'Reactivar membresía de Carla Muñoz' })).first().waitFor();
  res.contexto = await page.evaluate(async () => (await (await fetch('/api/v1/session')).json()).activeContext);
  await page.evaluate(() => {
    window.__insertados = [];
    new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { const el = n.matches('[role=alert],[role=status]') ? n : n.querySelector && n.querySelector('[role=alert],[role=status]'); if (el) window.__insertados.push({ role: el.getAttribute('role'), text: el.textContent.trim().slice(0, 200), t: Date.now() }); } })
      .observe(document.body, { childList: true, subtree: true });
  });
  const paso = async (nombre, boton, patron) => {
    await page.evaluate(() => { window.__insertados = []; });
    const esperaResp = page.waitForResponse(r => patron.test(r.url()) && r.request().method() === 'POST');
    await page.getByRole('button', { name: boton }).click();
    const r = await esperaResp;
    let cuerpo = ''; try { cuerpo = (await r.text()).slice(0, 400); } catch {}
    await page.waitForTimeout(1500);
    const ui = await page.evaluate(() => {
      const vivos = [...document.querySelectorAll('main [role=alert], main [role=status], main [aria-live]')].map(e => { const b = e.getBoundingClientRect(); return { role: e.getAttribute('role'), live: e.getAttribute('aria-live'), text: e.textContent.trim().slice(0, 200), visibleEnViewport: b.bottom > 0 && b.top < innerHeight, top: Math.round(b.top) }; });
      const ae = document.activeElement;
      return { vivos, insertados: window.__insertados, foco: { tag: ae.tagName, aria: ae.getAttribute('aria-label'), text: (ae.textContent || '').trim().slice(0, 60) } };
    });
    await page.screenshot({ path: DIR + FASE + '-' + nombre + '.png' });
    res.pasos.push({ nombre, url: r.url().replace(B, ''), status: r.status(), cuerpo, ...ui });
  };
  await paso('C1-revocar', 'Revocar membresía de Carla Muñoz', /43458d90-e506-4837-bcd9-bebfc51663b6\/actions\/revoke/);
  if (await page.getByRole('button', { name: 'Reactivar membresía de Carla Muñoz' }).count())
    await paso('C2a-reactivar-carla', 'Reactivar membresía de Carla Muñoz', /43458d90-e506-4837-bcd9-bebfc51663b6\/actions\/reactivate/);
  await paso('C2b-reactivar-operadora-saliente', 'Reactivar membresía de Operadora Saliente', /00000000-0000-4000-8000-000000000903\/actions\/reactivate/);
  // C3 control: cambio de rol (UPDATE membership sin cambio de status -> el trigger no inserta)
  const esperaRol = page.waitForResponse(r => /43458d90.*\/role$/.test(r.url()));
  await page.getByLabel('Cambiar rol de Carla Muñoz').selectOption('Gestor regional');
  const rr = await esperaRol; await page.waitForTimeout(1200);
  res.pasos.push({ nombre: 'C3-control-rol', status: rr.status(), vivos: await page.evaluate(() => [...document.querySelectorAll('main [role=alert], main [role=status]')].map(e => e.textContent.trim())) });
  const esperaRol2 = page.waitForResponse(r => /43458d90.*\/role$/.test(r.url()));
  await page.getByLabel('Cambiar rol de Carla Muñoz').selectOption('Representante empresarial');
  res.pasos.push({ nombre: 'C3-control-rol-vuelta', status: (await esperaRol2).status() });
  await page.screenshot({ path: DIR + FASE + '-C3-control-rol.png' });
  return JSON.stringify(res, null, 1);
}
