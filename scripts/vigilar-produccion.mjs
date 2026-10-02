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

import { comprobarCierres, issuesCerradas } from './check-cierres.mjs';
import { entornoGh } from './gh-credencial.mjs';
import { execFile, exec } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { realpathSync } from 'node:fs';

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
 * Tapa lo que parezca una credencial.
 *
 * `gh` y `railway` no suelen poner el token en el mensaje, pero el vigía se
 * copia en issues y actas: no se confía en «no suelen».
 */
export function ocultar(texto) {
  return String(texto)
    .replace(/\/\/[^/\s:@]+:[^@\s/]+@/g, '//[oculto]@')
    .replace(/\beyJ[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*/g, '[oculto]')
    .replace(/\b(gh[pousr]_|github_pat_)[A-Za-z0-9_]+/g, '$1[oculto]')
    .replace(/\bsk-\S+/g, 'sk-[oculto]')
    .replace(/\b(Bearer|Basic|token)\s+\S+/gi, '$1 [oculto]')
    .replace(/\b([A-Za-z_]*(?:token|secret|password|key))\s*[=:]\s*\S+/gi, '$1=[oculto]');
}

/**
 * Por qué falló una consulta, en una línea y sin credenciales.
 *
 * De un proceso hijo, `err.message` sólo dice «Command failed: <orden>»; lo que
 * explica el fallo («No linked project found…») viene en stderr. Se añade su
 * última línea no vacía, también pasada por `ocultar`.
 */
export function motivoDe(err) {
  const texto = err instanceof Error ? err.message : String(err);
  let motivo = texto.split('\n')[0];
  if (err && err.killed && err.signal) motivo = `plazo vencido (${motivo})`;
  const stderr = err && typeof err.stderr === 'string'
    ? err.stderr.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).at(-1)
    : undefined;
  if (stderr && !motivo.includes(stderr)) motivo += ` | ${stderr}`;
  return ocultar(motivo).slice(0, 300);
}

/**
 * Una consulta que no contesta a tiempo es NO MEDIDO, no un vigía colgado.
 */
function conLimite(consulta, ms, que) {
  let reloj;
  const plazo = new Promise((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new Error(`${que}: plazo de ${ms} ms vencido`)), ms);
  });
  return Promise.race([Promise.resolve().then(consulta), plazo]).finally(() => clearTimeout(reloj));
}

/**
 * La marca que escribe `apps/api/src/main.ts` al arrancar, completa y anclada:
 *
 *   [build] commit=<sha|desconocido> entorno=<NODE_ENV> arrancado=<ISO>
 *
 * Anclada al principio de línea (admite una fecha ISO delante, por si el CLI la
 * antepone) y hasta el final: una línea que sólo CONTIENE la marca —un mensaje
 * de error que la cita— no cuenta. El SHA termina en espacio: `abc1234-sucio`
 * no es un SHA. Y sólo cuenta `entorno=production`.
 */
const MARCA_DE_ARRANQUE =
  /^(?:\d{4}-\d\d-\d\dT\S+\s+)?\[build\] commit=([0-9a-f]{7,40}|desconocido) entorno=(\S+) arrancado=\S+[ \t]*\r?$/gm;

/**
 * Un SHA como los que publica `/health` (#237): hexadecimal en minúsculas, de 7
 * a 40. El API ya valida antes de publicar; aquí se vuelve a validar porque lo
 * que llega por la red no se cree por venir de nuestro propio servicio.
 */
const SHA_PUBLICADO = /^[0-9a-f]{7,40}$/;

/**
 * Qué dice `/health` del commit: `{ sha }` o `{ sha: null, porque }`.
 *
 * Que falte el campo es un API anterior a #237; que valga null es una imagen
 * que no sabe de qué commit salió. Ninguna de las dos acredita nada.
 */
export function commitDeSalud(cuerpo) {
  if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
    return { sha: null, porque: '/health no devolvió un objeto JSON' };
  }
  if (!Object.hasOwn(cuerpo, 'commit')) {
    return { sha: null, porque: '/health no publica el campo `commit` (API anterior a #237)' };
  }
  if (cuerpo.commit === null) {
    return { sha: null, porque: '/health publica `commit: null` (imagen sin identidad de commit)' };
  }
  if (typeof cuerpo.commit === 'string' && SHA_PUBLICADO.test(cuerpo.commit)) {
    return { sha: cuerpo.commit, porque: null };
  }
  return { sha: null, porque: '/health publica un `commit` que no es un SHA' };
}

/**
 * Los ficheros de prueba viajan en la imagen (`COPY apps/api`) pero no se
 * ejecutan: el proceso arranca `src/main.ts` y ninguna prueba se importa desde
 * el código. Un diff que sólo toca pruebas no deja código del API sin
 * desplegar, y contarlo como tal pone rojo al vigía por nada.
 */
const ES_PRUEBA = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
export function sinPruebas(ficheros) {
  return ficheros.filter((f) => !ES_PRUEBA.test(String(f)));
}

/** El último commit anunciado por un arranque en producción, o null. */
export function commitDesplegado(logs) {
  const marcas = [...String(logs ?? '').matchAll(MARCA_DE_ARRANQUE)].filter((m) => m[2] === 'production');
  return marcas.length > 0 ? marcas[marcas.length - 1][1] : null;
}

/**
 * Ejecuta las cuatro comprobaciones con las consultas que se le pasen.
 *
 * Cada consulta puede lanzar: una excepción es NO MEDIDO, nunca verde.
 * Devuelve la lista de `{ fuente, estado, detalle }`; `escribir` recibe las
 * líneas de diagnóstico a medida que salen.
 */
export async function comprobar(c, escribir = () => {}, { plazoMs = 40_000 } = {}) {
  const resultados = [];
  const anotar = (fuente, estado, detalle) => {
    const icono = estado === ACREDITADO ? '✓' : estado === FALLA ? '✗' : '~';
    escribir(`${icono} ${detalle}${estado === NO_MEDIDO ? ': NO MEDIDO' : ''}`);
    resultados.push({ fuente, estado, detalle });
  };
  // Toda consulta con plazo: una que no vuelve es NO MEDIDO, no un vigía colgado.
  const q = (nombre, ...args) => conLimite(() => c[nombre](...args), plazoMs, nombre);

  // ── 1. ¿responde producción? ──────────────────────────────────────────────
  /*
   * La raíz se mide por ADÓNDE LLEVA, no por si responde 200 — 21-09-2026.
   *
   * Esto exigía un 200 y pasaba en verde mientras la raíz pintaba «Aquí no hay
   * nada»: desde `6549b24` la portada vive en `apps/landing`, `/` no tiene
   * página en la plataforma, y el 404 de producto salía PRERENDERIZADO con 200.
   * Lo correcto, y lo que se exige ahora, es la redirección del middleware:
   * sin sesión, un 3xx a /login **del mismo origen**. Un 3xx a
   * `https://vercel.com/login` es la protección de despliegue de Vercel, no la
   * plataforma. Un 200 aquí es la firma del defecto viejo.
   *
   * Sin respuesta (red caída, tiempo agotado) no es un fallo de producción ni
   * un acierto: es NO MEDIDO.
   */
  try {
    const raiz = await q('pedir', PORTADA);
    escribir(`portada=${raiz.status}`);
    const destino = raiz.location ? new URL(raiz.location, PORTADA) : null;
    const llevaAEntrar =
      raiz.status >= 300 && raiz.status < 400 && destino !== null &&
      destino.origin === new URL(PORTADA).origin && destino.pathname === '/login';
    if (llevaAEntrar) anotar('portada', ACREDITADO, 'la raíz lleva a entrar (/login)');
    else if (raiz.status === 200) {
      anotar('portada', FALLA, 'la raíz responde 200: es el 404 de producto («Aquí no hay nada») servido como página');
    } else {
      anotar('portada', FALLA, `la raíz devuelve ${raiz.status}${raiz.location ? ` hacia ${ocultar(raiz.location)}` : ''}, se esperaba un 3xx a /login del mismo origen`);
    }
  } catch (err) {
    anotar('portada', NO_MEDIDO, `la portada no contestó (${motivoDe(err)})`);
  }

  /*
   * 401 y no 404: el 404 es la firma de que el proxy del front no resuelve el
   * API, que es como se veía el fallo de configuración del 10-09.
   */
  try {
    const sesion = (await q('pedir', SESION)).status;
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
   *
   * LÍMITE CONOCIDO: esto lee el estado que Vercel publicó para el commit en
   * GitHub, no qué despliegue sirve hoy el dominio. Una vuelta atrás desde el
   * panel de Vercel no se ve aquí.
   */
  let cabeza = null;
  let porQueSinMain = null;
  try {
    cabeza = String(await q('shaMain')).trim();
    if (!/^[0-9a-f]{40}$/.test(cabeza)) {
      porQueSinMain = `respuesta inesperada al pedir main («${ocultar(cabeza.slice(0, 20))}»)`;
      cabeza = null;
    }
  } catch (err) {
    porQueSinMain = `no se obtuvo el SHA de main: ${motivoDe(err)}`;
  }

  if (!cabeza) {
    anotar('sha-web', NO_MEDIDO, `el despliegue de la web (${porQueSinMain})`);
  } else {
    try {
      const estado = String(await q('estadoVercel', cabeza)).trim();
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
   * DE DÓNDE SE LEE — #237. Primero `/health`, que desde #237 publica el campo
   * `commit` (sólo el SHA; ver `health.controller.ts`): no necesita CLI ni
   * sesión, y no depende de que la marca siga en el log. El log de Railway
   * queda de RESPALDO, para un API anterior a #237 o para cuando `/health` no
   * contesta: sólo cuenta la marca completa del arranque en `entorno=production`
   * (`commitDesplegado`).
   *
   * Que `/health` no traiga el campo, o lo traiga en null, no acredita nada: se
   * prueba el respaldo, y si tampoco da, NO MEDIDO — que desde #236 ya NO deja
   * el veredicto en verde.
   *
   * LÍMITE, reducido pero no cerrado: desde #237 el commit va horneado en la
   * imagen (`apps/api/.vt-commit`) y manda sobre `VT_COMMIT`, así que una vuelta
   * atrás desde el panel de Railway a una imagen construida DESPUÉS de #237 dice
   * su commit de verdad. A una imagen anterior, o si Railway no entrega
   * `VT_COMMIT` como argumento de construcción, sigue mandando la variable del
   * servicio, que puede apuntar al commit nuevo (CLAUDE.md).
   */
  let desplegado = null;
  let deDonde = null;
  const porQueSinSha = [];
  try {
    const { sha, porque } = commitDeSalud(await q('saludApi'));
    if (sha) { desplegado = sha; deDonde = '/health'; }
    else porQueSinSha.push(porque);
  } catch (err) {
    porQueSinSha.push(`/health no contestó (${motivoDe(err)})`);
  }

  if (!desplegado) {
    try {
      desplegado = commitDesplegado(await q('logsApi'));
      if (desplegado) deDonde = 'log de Railway';
      else porQueSinSha.push('el log de Railway no trae la marca `[build] commit=… entorno=production`');
    } catch (err) {
      porQueSinSha.push(`no se pudo leer el log de Railway (${motivoDe(err)})`);
    }
    if (!desplegado) {
      anotar('sha-api', NO_MEDIDO, `no se sabe qué commit corre el API: ${porQueSinSha.join('; ')}`);
      escribir('  Ni `/health` publica un SHA ni el log de Railway trae la marca de arranque:');
      escribir('  API anterior a #237, imagen sin `VT_COMMIT`, o `railway` sin sesión.');
    }
  }
  if (desplegado) {
    escribir(`commit del API leído de ${deDonde}`);
    // Si se cayó al respaldo, se dice por qué `/health` no sirvió: un API
    // anterior a #237 no es lo mismo que uno que publica `commit: null`.
    if (porQueSinSha.length > 0) escribir(`  (/health no dio SHA: ${porQueSinSha.join('; ')})`);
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
       *
       * Si el diff no se puede calcular, eso es «no pude mirar», no «está mal»:
       * sólo es FALLA si git confirma que el commit desplegado no existe.
       */
      let cambiados = null;
      let porQueSinDiff = null;
      try {
        cambiados = await q('diffImagen', desplegado, cabeza, RUTAS_DE_LA_IMAGEN);
        if (!Array.isArray(cambiados)) throw new Error('el diff no devolvió una lista de ficheros');
        cambiados = sinPruebas(cambiados);
      } catch (err) {
        cambiados = null;
        porQueSinDiff = motivoDe(err);
      }
      if (cambiados === null) {
        let existe = null;
        try { existe = await q('existeCommit', desplegado); } catch { existe = null; }
        if (existe === false) {
          anotar('sha-api', FALLA, `el API corre ${desplegado.slice(0, 8)}, que no existe en el historial local`);
          escribir('  Haz `git fetch origin`; si sigue sin existir, se desplegó algo que no');
          escribir('  está en el repositorio: despliega desde main (bash scripts/desplegar-api.sh).');
        } else {
          anotar('sha-api', NO_MEDIDO, `no se pudo comparar ${desplegado.slice(0, 8)} con main (${porQueSinDiff}) — haz \`git fetch origin\` y vuelve a mirar`);
        }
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
   * Una ruta cuenta como servida sólo si contesta el API (`rutaPresente`): un
   * 5xx, un 401 de la protección de Vercel o una página HTML no prueban que la
   * ruta exista. Esas, y las que no contestan, son rutas mudas: con alguna, la
   * sonda queda NO MEDIDA. Y cero rutas sondeadas no acredita nada.
   */
  try {
    const { ausentesEnProduccion, rutasSondeables, rutaPresente } = await import('./sonda-de-rutas.mjs');
    const caminos = rutasSondeables(await q('rutasDeclaradas'));
    const respuestas = [];
    /*
     * De ocho en ocho: cincuenta peticiones a la vez parecen un cliente
     * automático —que es lo que son— ante el límite de peticiones del producto.
     */
    for (let i = 0; i < caminos.length; i += 8) {
      const tanda = caminos.slice(i, i + 8);
      respuestas.push(
        ...(await Promise.all(
          tanda.map(async (camino) => {
            try {
              const r = await q('pedirRuta', camino);
              return { camino, estado: r?.estado ?? 0, cuerpo: r?.cuerpo ?? '' };
            } catch {
              return { camino, estado: 0, cuerpo: '' };
            }
          }),
        )),
      );
    }
    const ausentes = ausentesEnProduccion(respuestas);
    const mudas = respuestas.filter(
      (r) => !ausentes.includes(r.camino) && !rutaPresente(r.estado, r.cuerpo),
    );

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
    } else if (mudas.length > 0) {
      const muestra = mudas.slice(0, 3).map((r) => `${r.camino}=${r.estado || 'sin respuesta'}`).join(', ');
      anotar('rutas', NO_MEDIDO, `${mudas.length} de las ${caminos.length} rutas de main no contestaron desde el API (${muestra})`);
    } else {
      anotar('rutas', ACREDITADO, `producción sirve las ${caminos.length} rutas que main declara`);
    }
  } catch (err) {
    anotar('rutas', NO_MEDIDO, `no se pudieron sondear las rutas (${motivoDe(err)})`);
  }

  // ── 5. ¿las issues cerradas traen evidencia? (#240) ───────────────────────
  // Una issue cerrada no es evidencia: el acta del 27-09 halló #71 y #67
  // cerradas sin haber eliminado la brecha. Misma regla de tres estados.
  const cierres = await comprobarCierres(() => q('issuesCerradas'));
  anotar('cierres', cierres.estado, cierres.detalle);
  for (const i of cierres.faltan.slice(0, 10)) escribir(`    #${i.number}  ${i.title}`);
  if (cierres.faltan.length > 10) escribir(`    … y ${cierres.faltan.length - 10} más`);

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

/// ─────────────────────────────────────────── las consultas reales (con red)

const ejecutar = promisify(execFile);
const ejecutarOrden = promisify(exec);

/** La raíz del repositorio, venga de donde venga quien corre el vigía. */
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

/*
 * Plazo de los procesos hijos (`gh`, `railway`, `git`). Si vence, el proceso
 * muere, la promesa se rechaza y la comprobación queda NO MEDIDA.
 */
const PLAZO_PROCESO = { timeout: 30_000, killSignal: 'SIGKILL' };

async function conPlazo(url, opciones = {}) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), 25_000);
  try {
    return await fetch(url, { ...opciones, signal: control.signal });
  } finally {
    clearTimeout(reloj);
  }
}

/*
 * La marca que se pide a Railway. `--filter` es la búsqueda de texto de Railway
 * (`railway logs --help`): sin ella, el propio vigía llena el log —cada ruta
 * sondeada deja una línea— y la marca del arranque cae fuera de las últimas N.
 *
 * La frase va ENTRE COMILLAS DOBLES DENTRO del argumento. Medido el 28-09: con
 * `--filter "[build] commit="` Railway lo lee como sintaxis de consulta y
 * devuelve cero líneas —y el vigía decía NO MEDIDO con la marca en el log—;
 * con `--filter "\"[build] commit=\""` devuelve la marca. El escape `\"` vale
 * igual en `cmd.exe` (Windows) y en `sh`.
 */
export const ORDEN_LOGS_API =
  'railway logs --service vinculaterritorio-api --environment production ' +
  '--filter "\\"[build] commit=\\"" --lines 50';

export const consultasReales = {
  issuesCerradas,
  // Lanza si no hay respuesta: eso es NO MEDIDO, no un «0» que parezca un estado.
  async pedir(url) {
    const r = await conPlazo(url, { redirect: 'manual' });
    return { status: r.status, location: r.headers.get('location') };
  },
  async shaMain() {
    const { stdout } = await ejecutar('gh', ['api', `repos/${REPO}/commits/main`, '--jq', '.sha'], { ...PLAZO_PROCESO, env: entornoGh() });
    return stdout;
  },
  async estadoVercel(sha) {
    const { stdout } = await ejecutar('gh', [
      'api',
      `repos/${REPO}/commits/${sha}/status`,
      '--jq',
      '[.statuses[] | select(.context=="Vercel")][0].state // "sin-estado"',
    ], { ...PLAZO_PROCESO, env: entornoGh() });
    return stdout;
  },
  /*
   * `exec` con una orden en texto, y no `execFile` con argumentos: el CLI de
   * Railway se instala en Windows como shim `.cmd`, que `execFile` no resuelve
   * (`spawn railway ENOENT`) y Node 22 se niega a ejecutar sin shell desde el
   * arreglo de CVE-2024-27980. La orden es una constante sin nada interpolado.
   *
   * Sin `cwd`: el enlace de `railway link` es por directorio, y manda el de
   * quien corre el vigía.
   */
  /*
   * El cuerpo de `/health`, sea cual sea el código: un 503 por la base también
   * trae el commit. Lanza si no hay respuesta o no es JSON: eso es «no pude
   * mirar», y el vigía cae al respaldo del log.
   */
  async saludApi() {
    const r = await conPlazo(`${API}/health`);
    return JSON.parse(await r.text());
  },
  async logsApi() {
    const { stdout } = await ejecutarOrden(ORDEN_LOGS_API, { maxBuffer: 20 * 1024 * 1024, ...PLAZO_PROCESO });
    return stdout;
  },
  // `cwd` en la raíz: con rutas relativas, desde `apps/web` el diff sale vacío.
  // El cuarto parámetro existe sólo para probarlo contra un repositorio temporal.
  //
  // `--no-renames` (#237, ataque de QA/CONTRA a af6c259): con la detección de
  // renombres, que git trae activa por defecto, `--name-only` imprime SÓLO el
  // nombre nuevo. Renombrar `reglas.ts` a `reglas.test.ts` dejaba una única
  // línea `*.test.ts`, `sinPruebas` la descartaba y el vigía decía «al día» con
  // el API corriendo un fichero que main ya no tiene. Sin renombres, git nombra
  // el borrado Y el alta, y el borrado es código del API.
  async diffImagen(desde, hasta, rutas, cwd = RAIZ) {
    const { stdout } = await ejecutar(
      'git', ['diff', '--name-only', '--no-renames', `${desde}..${hasta}`, '--', ...rutas],
      { cwd, ...PLAZO_PROCESO },
    );
    return stdout.split('\n').map((l) => l.trim()).filter(Boolean);
  },
  /** true/false si git contesta; lanza si git no se pudo ejecutar. */
  async existeCommit(sha) {
    try {
      await ejecutar('git', ['cat-file', '-e', `${sha}^{commit}`], { cwd: RAIZ, ...PLAZO_PROCESO });
      return true;
    } catch (err) {
      if (typeof err?.code === 'number' && !err.killed) return false;
      throw err;
    }
  },
  async rutasDeclaradas() {
    const { readdirSync, readFileSync, statSync } = await import('node:fs');
    const { rutasDe } = await import('./check-rutas-huerfanas.mjs');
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
    recorrer(join(RAIZ, 'apps', 'api', 'src', 'controllers'));
    return declaradas;
  },
  async pedirRuta(camino) {
    const r = await conPlazo(`${API}${camino}`);
    return { estado: r.status, cuerpo: await r.text() };
  },
};

// realpath y no el texto: bajo un enlace simbólico (macOS: /var → /private/var) las rutas no coinciden y el guion no corría, en silencio.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const resultados = await comprobar(consultasReales, (l) => console.log(l));
  const { codigo, lineas } = veredicto(resultados);
  console.log('');
  for (const l of lineas) console.log(l);
  process.exit(codigo);
}
