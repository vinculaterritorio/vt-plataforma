#!/usr/bin/env node
/**
 * Vigilancia de producción — a mano, desde tu máquina.
 *
 *   pnpm vigilar
 *
 * ─────────────────────────────────────────────────────────────── DE DÓNDE SALE
 *
 * Esto era `.github/workflows/vigilancia-produccion.yml`, que corría cada media
 * hora. Se retiró el 15-09-2026 con los otros cuatro workflows: un `schedule`
 * consume minutos de Actions 48 veces al día aunque no pase nada, y la cuota se
 * agotó.
 *
 * El guion es el mismo, palabra por palabra, y la razón por la que existe
 * también: el 11-09-2026 producción estuvo NUEVE HORAS sin recibir despliegues
 * y nadie se enteró. Cinco PR entraron a `main` y ninguno llegó al aire.
 *
 * LO QUE SE PIERDE AL TRAERLO AQUÍ, y hay que decirlo: esto ya no se ejecuta
 * solo. Si nadie lo corre, nadie se entera. Córrelo después de cada merge a
 * `main` y cuando algo huela raro; está en la lista de comprobación de
 * `docs/operaciones/CI-LOCAL.md`.
 *
 * No necesita secretos. Usa `gh` y `railway`, que ya están autenticados en la
 * máquina de quien mantiene el repositorio; si no lo están, lo dice.
 *
 * ──────────────────────────────────────── TRES ESTADOS Y UN SOLO VERDE (#236)
 *
 * Cada comprobación termina en uno de tres estados:
 *
 *   ACREDITADO  se midió y está bien
 *   FALLA       se midió y está mal
 *   NO MEDIDO   no se pudo medir (sin CLI, sin sesión, sin red, sin marca…)
 *
 * Hasta el 28-09-2026 NO MEDIDO no cambiaba el veredicto: con `railway` sin
 * sesión, este guion imprimía «Producción responde y está al día» y salía con
 * 0 sin haber mirado el commit del API. Es exactamente el defecto que el bloque
 * 3 dice haber costado veinte horas, reintroducido por la puerta de atrás.
 *
 * Ahora «al día» sólo se dice si TODAS las comprobaciones están ACREDITADAS.
 * Códigos de salida:
 *
 *   0  todo ACREDITADO
 *   1  alguna FALLA (aunque además haya NO MEDIDO)
 *   2  ninguna FALLA, pero algo NO MEDIDO
 *
 * Con cualquier NO MEDIDO la última línea es «NO ACREDITADO: <qué y por qué>».
 * Un vigía que se pone rojo por una herramienta ausente es incómodo; uno que se
 * pone verde sin haber mirado es peor, porque enseña a creerle.
 *
 * La lógica vive en `comprobar()` y `veredicto()`, que reciben las consultas
 * inyectadas: las pruebas (`scripts/pruebas/vigilar-produccion.test.mjs`) la
 * ejercitan sin red.
 */

import { execFile, exec } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ACREDITADO = 'ACREDITADO';
export const FALLA = 'FALLA';
export const NO_MEDIDO = 'NO MEDIDO';

export const PORTADA = 'https://plataforma.vinculaterritorio.cl/';
export const SESION = 'https://plataforma.vinculaterritorio.cl/api/v1/session';
const API = 'https://plataforma.vinculaterritorio.cl/api/v1';
const REPO = 'vinculaterritorio/vt-plataforma';

const RUTAS_DE_LA_IMAGEN = [
  'apps/api', 'packages', 'Dockerfile',
  'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.base.json',
];

/**
 * La primera línea de un error, sin nada que parezca una credencial.
 *
 * `gh` y `railway` no suelen poner el token en el mensaje, pero el vigía se
 * copia en issues y actas: no se confía en «no suelen».
 */
export function motivoDe(err) {
  const texto = err instanceof Error ? err.message : String(err);
  return texto
    .split('\n')[0]
    .replace(/\b(gh[pousr]_|github_pat_)[A-Za-z0-9_]+/g, '$1[oculto]')
    .replace(/(Bearer|token)\s+\S+/gi, '$1 [oculto]')
    .slice(0, 200);
}

/**
 * Ejecuta las cuatro comprobaciones con las consultas que se le pasen.
 *
 * Cada consulta puede lanzar: una excepción es NO MEDIDO, nunca verde.
 * Devuelve la lista de `{ fuente, estado, detalle }`; `escribir` recibe las
 * líneas de diagnóstico a medida que salen.
 */
export async function comprobar(c, escribir = () => {}) {
  const resultados = [];
  const anotar = (fuente, estado, detalle) => {
    const icono = estado === ACREDITADO ? '✓' : estado === FALLA ? '✗' : '~';
    escribir(`${icono} ${detalle}${estado === NO_MEDIDO ? ': NO MEDIDO' : ''}`);
    resultados.push({ fuente, estado, detalle });
  };

  // ── 1. ¿responde producción? ──────────────────────────────────────────────
  /*
   * La raíz se mide por ADÓNDE LLEVA, no por si responde 200 — 21-09-2026.
   *
   * Esto exigía un 200 y pasaba en verde mientras la raíz pintaba «Aquí no hay
   * nada»: desde `6549b24` la portada vive en `apps/landing`, `/` no tiene
   * página en la plataforma, y el 404 de producto salía PRERENDERIZADO con 200.
   * Lo correcto, y lo que se exige ahora, es la redirección del middleware:
   * sin sesión, un 3xx a /login. Un 200 aquí es la firma del defecto viejo.
   *
   * Sin respuesta (red caída, tiempo agotado) no es un fallo de producción ni
   * un acierto: es NO MEDIDO.
   */
  try {
    const raiz = await c.pedir(PORTADA);
    escribir(`portada=${raiz.status}`);
    const llevaAEntrar =
      raiz.status >= 300 && raiz.status < 400 &&
      new URL(raiz.location ?? '', PORTADA).pathname === '/login';
    if (llevaAEntrar) anotar('portada', ACREDITADO, 'la raíz lleva a entrar (/login)');
    else if (raiz.status === 200) {
      anotar('portada', FALLA, 'la raíz responde 200: es el 404 de producto («Aquí no hay nada») servido como página');
    } else {
      anotar('portada', FALLA, `la raíz devuelve ${raiz.status}${raiz.location ? ` hacia ${raiz.location}` : ''}, se esperaba un 3xx a /login`);
    }
  } catch (err) {
    anotar('portada', NO_MEDIDO, `la portada no contestó (${motivoDe(err)})`);
  }

  /*
   * 401 y no 404: el 404 es la firma de que el proxy del front no resuelve el
   * API, que es como se veía el fallo de configuración del 10-09.
   */
  try {
    const sesion = (await c.pedir(SESION)).status;
    escribir(`sesion=${sesion}`);
    if (sesion === 401) anotar('proxy', ACREDITADO, 'el API responde por el proxy del front');
    else anotar('proxy', FALLA, `/api/v1/session devuelve ${sesion}, se esperaba 401`);
  } catch (err) {
    anotar('proxy', NO_MEDIDO, `/api/v1/session no contestó (${motivoDe(err)})`);
  }

  // ── 2. ¿el commit que encabeza main está desplegado en la web? ─────────────
  /*
   * `main` se pregunta una sola vez: si no se obtiene, ni la web ni el API se
   * pueden comparar con él, y las dos quedan NO MEDIDAS.
   */
  let cabeza = null;
  let porQueSinMain = null;
  try {
    cabeza = String(await c.shaMain()).trim();
    if (!/^[0-9a-f]{40}$/.test(cabeza)) {
      porQueSinMain = `respuesta inesperada al pedir main («${cabeza.slice(0, 20)}»)`;
      cabeza = null;
    }
  } catch (err) {
    porQueSinMain = `no se obtuvo el SHA de main: ${motivoDe(err)} — hace falta \`gh\` autenticado`;
  }

  if (!cabeza) {
    anotar('sha-web', NO_MEDIDO, `el despliegue de la web (${porQueSinMain})`);
  } else {
    try {
      const estado = String(await c.estadoVercel(cabeza)).trim();
      escribir(`main=${cabeza}  vercel=${estado}`);
      if (estado === 'success') {
        anotar('sha-web', ACREDITADO, 'el HEAD de main está desplegado');
      } else if (estado === 'sin-estado' || estado === '') {
        // Vercel no publicó estado para ese commit: no hay nada que acreditar.
        anotar('sha-web', NO_MEDIDO, `el HEAD de main (${cabeza.slice(0, 8)}) no tiene estado de Vercel`);
      } else {
        anotar('sha-web', FALLA, `el HEAD de main (${cabeza.slice(0, 8)}) tiene Vercel en «${estado}»: producción NO está al día`);
        escribir('  Se arregla dando acceso al proyecto en Vercel a la cuenta que firma los');
        escribir('  commits. Mientras tanto hace falta un despliegue manual desde el panel.');
      }
    } catch (err) {
      anotar('sha-web', NO_MEDIDO, `no se pudo preguntar por el despliegue de la web (${motivoDe(err)})`);
    }
  }

  // ── 3. ¿y el API? Vercel sirve la web; el API va aparte ───────────────────
  /*
   * ESTE BLOQUE FALTABA, Y COSTÓ VEINTE HORAS.
   *
   * Los dos controles de arriba miran Vercel. El API vive en Railway y **no se
   * despliega desde git** (#70): mezclar a `main` actualiza la web y deja el API
   * donde estaba. El 17-09-2026 este vigía dio verde con el API veinte horas por
   * detrás y ocho merges sin desplegar, uno de ellos un arreglo de datos.
   *
   * Se lee de los logs de Railway y no de una ruta pública a propósito: el commit
   * desplegado es información de operación, no de producto, y
   * `health.controller.ts` tiene escrito que no publica versiones.
   *
   * Si `railway` no está o no hay sesión, esto es NO MEDIDO — y desde #236 eso
   * ya NO deja el veredicto en verde.
   */
  let desplegado = null;
  try {
    const logs = String(await c.logsApi());
    const marcas = [...logs.matchAll(/\[build\] commit=([0-9a-f]{7,40}|desconocido)/g)];
    desplegado = marcas.length > 0 ? marcas[marcas.length - 1][1] : null;
    if (!desplegado) {
      anotar('sha-api', NO_MEDIDO, 'el API no anuncia su commit al arrancar');
      escribir('  La imagen se construyó sin `VT_COMMIT`, es anterior a #173, o el log');
      escribir('  ya no conserva el arranque. Despliega con `bash scripts/desplegar-api.sh`.');
    }
  } catch (err) {
    anotar('sha-api', NO_MEDIDO, `no se pudo leer el commit del API (${motivoDe(err)}) — hace falta \`railway\` autenticado`);
  }

  if (desplegado === 'desconocido') {
    anotar('sha-api', FALLA, 'el API corre una imagen SIN identidad de commit');
    escribir('  No hay forma de saber qué código está sirviendo. Vuelve a desplegar con');
    escribir('  scripts/desplegar-api.sh.');
  } else if (desplegado && !cabeza) {
    escribir(`api=${desplegado.slice(0, 8)}`);
    anotar('sha-api', NO_MEDIDO, `el API corre ${desplegado.slice(0, 8)}, pero no hay main con qué compararlo (${porQueSinMain})`);
  } else if (desplegado) {
    escribir(`api=${desplegado.slice(0, 8)}  main=${cabeza.slice(0, 8)}`);
    if (cabeza.startsWith(desplegado)) {
      anotar('sha-api', ACREDITADO, 'el API corre el HEAD de main');
    } else {
      /*
       * NO BASTA CON QUE LOS COMMITS DIFIERAN.
       *
       * La primera versión comparaba los SHA a secas y se ponía roja en cuanto
       * `main` avanzaba — incluso por un cambio de documentación. Lo que importa
       * no es que los commits difieran, sino que haya **código del API sin
       * desplegar**. La imagen la construye el `Dockerfile` con estas rutas y
       * nada más; si entre lo desplegado y `main` no cambió ninguna, el API está
       * al día aunque el SHA no coincida.
       */
      let cambiados = null;
      try {
        cambiados = await c.diffImagen(desplegado, cabeza, RUTAS_DE_LA_IMAGEN);
      } catch {
        // El commit desplegado no está en el historial local: se trata como
        // divergencia, que es el lado seguro.
        cambiados = null;
      }
      if (cambiados === null) {
        anotar('sha-api', FALLA, `el API corre ${desplegado.slice(0, 8)}, que no está en el historial local`);
        escribir('  No se puede saber si hay código del API sin desplegar. Haz `git fetch`');
        escribir('  y vuelve a mirar; si sigue, despliega para dejarlo en un punto conocido.');
      } else if (cambiados.length === 0) {
        anotar('sha-api', ACREDITADO, 'el API está al día: entre lo desplegado y main no cambió código suyo');
        escribir(`  (main avanzó a ${cabeza.slice(0, 8)}, pero sólo fuera de la imagen del API)`);
      } else {
        anotar('sha-api', FALLA, `hay ${cambiados.length} fichero(s) del API sin desplegar`);
        for (const f of cambiados.slice(0, 5)) escribir(`    ${f}`);
        if (cambiados.length > 5) escribir(`    … y ${cambiados.length - 5} más`);
        escribir('  Mezclar a main NO despliega el API (#70). Corre:');
        escribir('    bash scripts/desplegar-api.sh');
      }
    }
  }

  // ── 4. ¿sirve producción las rutas que `main` declara? ────────────────────
  /*
   * Mide la edad del API por otro camino y sin credenciales: **le pregunta a
   * las rutas** (`scripts/sonda-de-rutas.mjs`). No sustituye al commit: el
   * commit dice QUÉ corre, esto dice QUÉ FALTA. Por eso, desde #236, que esta
   * sonda salga bien NO acredita el commit del API.
   *
   * Una ruta que no contesta no es una ausencia, pero tampoco una presencia:
   * si alguna calla, la sonda queda NO MEDIDA. Y cero rutas sondeadas no
   * acredita nada.
   */
  try {
    const { ausentesEnProduccion, rutasSondeables } = await import('./sonda-de-rutas.mjs');
    const caminos = rutasSondeables(await c.rutasDeclaradas());
    const resultados = [];
    /*
     * De ocho en ocho: cincuenta peticiones a la vez parecen un cliente
     * automático —que es lo que son— ante el límite de peticiones del producto.
     */
    for (let i = 0; i < caminos.length; i += 8) {
      const tanda = caminos.slice(i, i + 8);
      resultados.push(
        ...(await Promise.all(
          tanda.map(async (camino) => {
            try {
              const r = await c.pedirRuta(camino);
              return { camino, estado: r.estado, cuerpo: r.cuerpo };
            } catch {
              return { camino, estado: 0, cuerpo: '' };
            }
          }),
        )),
      );
    }
    const mudas = resultados.filter((r) => !r.estado).length;
    const ausentes = ausentesEnProduccion(resultados);

    if (ausentes.length > 0) {
      anotar('rutas', FALLA, `producción NO sirve ${ausentes.length} de las ${caminos.length} rutas de main`);
      for (const ruta of ausentes.slice(0, 6)) escribir(`    ${ruta}`);
      if (ausentes.length > 6) escribir(`    … y ${ausentes.length - 6} más`);
      escribir('  Hay código del API sin desplegar (#70). Corre:');
      escribir('    bash scripts/desplegar-api.sh');
      escribir('  Y comprueba antes si faltan migraciones: una ruta nueva sobre un');
      escribir('  esquema viejo cambia el 404 por un 500, que es peor.');
    } else if (caminos.length === 0) {
      anotar('rutas', NO_MEDIDO, 'no se encontró ninguna ruta sondeable en los controladores');
    } else if (mudas > 0) {
      anotar('rutas', NO_MEDIDO, `${mudas} de las ${caminos.length} rutas de main no contestaron`);
    } else {
      anotar('rutas', ACREDITADO, `producción sirve las ${caminos.length} rutas que main declara`);
    }
  } catch (err) {
    anotar('rutas', NO_MEDIDO, `no se pudieron sondear las rutas (${motivoDe(err)})`);
  }

  return resultados;
}

/**
 * El veredicto, puro: de la lista de comprobaciones al código de salida y las
 * líneas finales. «Al día» sólo si todas están ACREDITADAS.
 */
export function veredicto(resultados) {
  const fallas = resultados.filter((r) => r.estado === FALLA);
  const sinMedir = resultados.filter((r) => r.estado !== ACREDITADO && r.estado !== FALLA);
  const lineas = [];

  if (resultados.length === 0) {
    return { codigo: 2, lineas: ['NO ACREDITADO: no se ejecutó ninguna comprobación'] };
  }
  if (fallas.length > 0) lineas.push(`════ ${fallas.length} comprobación(es) en rojo ════`);
  if (sinMedir.length > 0) {
    lineas.push(`NO ACREDITADO: ${sinMedir.map((r) => `${r.fuente} — ${r.detalle}`).join('; ')}`);
  }
  if (lineas.length === 0) lineas.push('════ Producción responde y está al día ════');

  const codigo = fallas.length > 0 ? 1 : sinMedir.length > 0 ? 2 : 0;
  return { codigo, lineas };
}

// ─────────────────────────────────────────── las consultas reales (con red)

const ejecutar = promisify(execFile);
const ejecutarOrden = promisify(exec);

async function conPlazo(url, opciones = {}) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), 25_000);
  try {
    return await fetch(url, { ...opciones, signal: control.signal });
  } finally {
    clearTimeout(reloj);
  }
}

export const consultasReales = {
  // Lanza si no hay respuesta: eso es NO MEDIDO, no un «0» que parezca un estado.
  async pedir(url) {
    const r = await conPlazo(url, { redirect: 'manual' });
    return { status: r.status, location: r.headers.get('location') };
  },
  async shaMain() {
    const { stdout } = await ejecutar('gh', ['api', `repos/${REPO}/commits/main`, '--jq', '.sha']);
    return stdout;
  },
  async estadoVercel(sha) {
    const { stdout } = await ejecutar('gh', [
      'api',
      `repos/${REPO}/commits/${sha}/status`,
      '--jq',
      '[.statuses[] | select(.context=="Vercel")][0].state // "sin-estado"',
    ]);
    return stdout;
  },
  /*
   * `exec` con una orden en texto, y no `execFile` con argumentos: el CLI de
   * Railway se instala en Windows como shim `.cmd`, que `execFile` no resuelve
   * (`spawn railway ENOENT`) y Node 22 se niega a ejecutar sin shell desde el
   * arreglo de CVE-2024-27980. La orden es una constante sin nada interpolado.
   */
  async logsApi() {
    const { stdout } = await ejecutarOrden(
      'railway logs --service vinculaterritorio-api --lines 500',
      { maxBuffer: 20 * 1024 * 1024 },
    );
    return stdout;
  },
  async diffImagen(desde, hasta, rutas) {
    const { stdout } = await ejecutar('git', ['diff', '--name-only', `${desde}..${hasta}`, '--', ...rutas]);
    return stdout.split('\n').map((l) => l.trim()).filter(Boolean);
  },
  async rutasDeclaradas() {
    const { readdirSync, readFileSync, statSync } = await import('node:fs');
    const { rutasDe } = await import('./check-rutas-huerfanas.mjs');
    const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
    const declaradas = [];
    const recorrer = (dir) => {
      for (const entrada of readdirSync(dir)) {
        const ruta = join(dir, entrada);
        if (statSync(ruta).isDirectory()) recorrer(ruta);
        else if (ruta.endsWith('.ts') && !ruta.endsWith('.test.ts')) {
          declaradas.push(...rutasDe(readFileSync(ruta, 'utf8')));
        }
      }
    };
    recorrer(join(raiz, 'apps', 'api', 'src', 'controllers'));
    return declaradas;
  },
  async pedirRuta(camino) {
    const r = await conPlazo(`${API}${camino}`);
    return { estado: r.status, cuerpo: await r.text() };
  },
};

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const resultados = await comprobar(consultasReales, (l) => console.log(l));
  const { codigo, lineas } = veredicto(resultados);
  console.log('');
  for (const l of lineas) console.log(l);
  process.exit(codigo);
}
