/**
 * T026 (#455) — recorrido en navegador del VALIDADOR por la página de
 * candidatas (`/canal-territorial/candidatas`).
 *
 * Acredita: la fila cruda junto al borrador que ya existe, y la decisión
 * humana explícita (fusionar / descartar). Chrome real con depuración, sin
 * `--enable-automation`. Las sesiones se acuñan por fuera.
 *
 *   node recorrido-t026.cjs <fichero-sid-maría> <fichero-sid-carla>
 */
'use strict';

const { readFileSync, writeFileSync } = require('fs');
const { join } = require('path');

function sidDe(archivo) {
  return readFileSync(archivo, 'utf8').trim();
}
const SID_MARIA = sidDe(process.argv[2]);
const SID_CARLA = sidDe(process.argv[3]);
const CDP = process.env.VT_CDP || 'http://127.0.0.1:9223';

const DIR = process.env.VT_EVIDENCIA_DIR || __dirname;
const URL_WEB = 'http://localhost:3000';
const URL_API = 'http://localhost:3001/api/v1';
const RUN = `r026-${Date.now().toString(36)}`;
const CORREO = 'gestion@corporacionchillan.cl';

const resultado = { pasos: [], medidas: { run: RUN } };
function paso(nombre, ok, detalle) {
  resultado.pasos.push({ nombre, ok, detalle: detalle ?? null });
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
  const salud = await api(SID_CARLA, 'POST', '/needs', {
    title: `${RUN} borrador salud`,
    description: 'El borrador de salud que ya está.',
    communeCut: '16101',
    sectorCode: 'salud',
    contactEmail: CORREO,
  });
  paso('Carla deja el borrador de salud', salud.status === 201, `status=${salud.status}`);
  const educacion = await api(SID_CARLA, 'POST', '/needs', {
    title: `${RUN} borrador educacion`,
    description: 'El borrador de educación que ya está.',
    communeCut: '16101',
    sectorCode: 'educacion',
    contactEmail: CORREO,
  });
  paso('Carla deja el borrador de educación', educacion.status === 201, `status=${educacion.status}`);

  const csv = [
    'communeCut;sectorCode;title;description;contactEmail;consent',
    `16101;salud;${RUN} fila salud;La misma comuna y sector que el borrador de salud;${CORREO};true`,
    `16101;educacion;${RUN} fila educacion;La misma comuna y sector que el borrador de educación;${CORREO};true`,
  ].join('\n');
  const carga = await api(SID_MARIA, 'POST', '/canal-territorial/imports?aplicar=1', { csv });
  paso(
    'la carga aplicada deja dos candidatas y nada creado',
    carga.status === 201 && carga.json?.candidatas === 2 && carga.json?.creadas === 0,
    `status=${carga.status} creadas=${carga.json?.creadas} candidatas=${carga.json?.candidatas} ensayo=${carga.json?.ensayo}`,
  );
  const importId = carga.json?.importId;
  resultado.medidas.importId = importId;
  resultado.medidas.borradores = { salud: salud.json?.id, educacion: educacion.json?.id };

  const pagina = await abrirPagina(CDP);
  await pagina.cookie('vt_sid', SID_MARIA);
  await pagina.ir(`${URL_WEB}/canal-territorial/candidatas`);
  const texto = await pagina.esperarTexto('Candidatas a fusionar');
  paso('la fila cruda de salud se ve junto a su borrador', texto.includes(`${RUN} fila salud`) && texto.includes(`${RUN} borrador salud`));
  paso('la fila cruda de educación se ve junto a su borrador', texto.includes(`${RUN} fila educacion`) && texto.includes(`${RUN} borrador educacion`));
  paso('cada fila ofrece fusionar y descartar', texto.includes('Es la misma: fusionar') && texto.includes('No es la misma: descartar'));
  await pagina.captura(join(DIR, '01-cola-de-candidatas.png'));

  await pagina.pulsar('Es la misma: fusionar', `${RUN} fila salud`);
  await pagina.esperarTexto('Quedó vinculada al borrador que ya existía');
  await pagina.pulsar('No es la misma: descartar', `${RUN} fila educacion`);
  await pagina.esperarTexto('La fila quedó descartada');
  await pagina.captura(join(DIR, '02-decisiones-registradas.png'));

  const informe = await api(SID_MARIA, 'GET', `/canal-territorial/imports/${importId}`);
  const items = informe.json?.items ?? [];
  const resueltaSalud = items.find((i) => i.nroFila === 1);
  const resueltaEducacion = items.find((i) => i.nroFila === 2);
  paso(
    'fusionar vincula y no crea otro borrador',
    resueltaSalud?.resolucion === 'fusionada' && resueltaSalud?.needId == null && resueltaSalud?.candidataDe === salud.json?.id,
    `resolucion=${resueltaSalud?.resolucion} needId=${resueltaSalud?.needId} candidataDe=${resueltaSalud?.candidataDe}`,
  );
  paso(
    'descartar cierra la fila y deja el borrador',
    resueltaEducacion?.resolucion === 'descartada' && resueltaEducacion?.candidataDe === educacion.json?.id,
    `resolucion=${resueltaEducacion?.resolucion} candidataDe=${resueltaEducacion?.candidataDe}`,
  );
  const sigueSalud = await api(SID_CARLA, 'GET', `/needs/${salud.json?.id}`);
  const sigueEducacion = await api(SID_CARLA, 'GET', `/needs/${educacion.json?.id}`);
  paso(
    'los dos borradores siguen, sin copia ni borrado',
    sigueSalud.status === 200 && sigueSalud.json?.title === `${RUN} borrador salud` && sigueEducacion.status === 200 && sigueEducacion.json?.title === `${RUN} borrador educacion`,
    `salud=${sigueSalud.status} educacion=${sigueEducacion.status}`,
  );

  const cola = await api(SID_MARIA, 'GET', '/canal-territorial/candidatas');
  const quedan = (cola.json?.items ?? []).filter((i) => JSON.stringify(i).includes(RUN));
  paso('las decididas salen de la cola', quedan.length === 0, `quedan=${quedan.length}`);

  writeFileSync(join(DIR, 'recibo.json'), JSON.stringify(resultado, null, 2));
  await pagina.cerrar();
  if (resultado.fallo) process.exit(1);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

async function abrirPagina(cdp) {
  const version = await (await fetch(`${cdp}/json/version`)).json();
  const navegador = await conectar(version.webSocketDebuggerUrl);
  const creado = await navegador.send('Target.createTarget', { url: 'about:blank' });
  const adjunto = await navegador.send('Target.attachToTarget', { targetId: creado.targetId, flatten: true });
  const sesion = adjunto.sessionId;
  const send = (method, params) => navegador.send(method, params, sesion);
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');

  return {
    async cookie(nombre, valor) {
      await send('Network.setCookie', { name: nombre, value: valor, url: 'http://localhost:3000/', path: '/' });
    },
    async ir(url) {
      await send('Page.navigate', { url });
      await navegador.esperar('Page.loadEventFired', sesion);
    },
    async esperarTexto(fragmento) {
      const limite = Date.now() + 20_000;
      let texto = '';
      while (Date.now() < limite) {
        texto = await this.texto();
        if (texto.includes(fragmento)) return texto;
        await new Promise((r) => setTimeout(r, 250));
      }
      throw new Error(`no apareció «${fragmento}». La página dice: ${texto.slice(0, 400)}`);
    },
    async texto() {
      const r = await send('Runtime.evaluate', { expression: 'document.body ? document.body.innerText : ""', returnByValue: true });
      return r.result?.value ?? '';
    },
    async pulsar(rotulo, dentroDe) {
      const r = await send('Runtime.evaluate', {
        expression: `(() => {
          const tarjeta = [...document.querySelectorAll('li')].find((n) => n.innerText.includes(${JSON.stringify(dentroDe)}));
          const boton = [...(tarjeta ? tarjeta.querySelectorAll('button') : [])].find((b) => b.innerText.trim() === ${JSON.stringify(rotulo)});
          if (!boton) return false;
          boton.click();
          return true;
        })()`,
        returnByValue: true,
      });
      if (r.result?.value !== true) throw new Error(`no está el botón «${rotulo}» en «${dentroDe}»`);
    },
    async captura(ruta) {
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
      writeFileSync(ruta, Buffer.from(shot.data, 'base64'));
    },
    async cerrar() {
      navegador.ws.close();
    },
  };
}

function conectar(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pendientes = new Map();
  const eventos = [];
  const espera = [];
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pendientes.has(msg.id)) {
      const { resolve, reject } = pendientes.get(msg.id);
      pendientes.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
      return;
    }
    if (msg.method) {
      eventos.push(msg);
      for (let i = espera.length - 1; i >= 0; i--) {
        if (espera[i].method === msg.method && (!espera[i].sesion || espera[i].sesion === msg.sessionId)) {
          espera[i].resolve(msg);
          espera.splice(i, 1);
        }
      }
    }
  });
  return new Promise((resolve, reject) => {
    ws.addEventListener('open', () => {
      resolve({
        ws,
        send(method, params = {}, sessionId) {
          const msgId = ++id;
          return new Promise((res, rej) => {
            pendientes.set(msgId, { resolve: res, reject: rej });
            ws.send(JSON.stringify({ id: msgId, method, params, sessionId }));
          });
        },
        esperar(method, sesion) {
          const ya = eventos.find((e) => e.method === method && (!sesion || e.sessionId === sesion));
          if (ya) return Promise.resolve(ya);
          return new Promise((res) => espera.push({ method, sesion, resolve: res }));
        },
      });
    });
    ws.addEventListener('error', () => reject(new Error('no se pudo conectar al Chrome')));
  });
}
