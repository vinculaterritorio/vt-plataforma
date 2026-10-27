#!/usr/bin/env node
/**
 * Regla de oro del dueño (29-09, LEARN-050): comprobar la conexión y el entorno
 * ANTES de lanzar pruebas. Probar contra algo caído o saturado no mide el
 * código: mide el entorno, y gasta horas en ruido.
 *
 * Ese día se corrió el e2e durante 73 minutos con la máquina saturada (hasta
 * diez agentes, cada uno con su base y sus servidores): 30 fallos, de los que
 * 28 pasaron al repetirlos aislados. Y el stack de Docker quedó dos horas caído
 * sin que nadie lo comprobara.
 *
 * Modos:
 *   (sin modo)  el stack local de Docker responde: base, API /health y web; y
 *               corre el esquema (`esquema`) y los paquetes (`paquetes`) de
 *               ESTE árbol, no los de cuando se construyó la imagen (#290).
 *   --e2e       base sana y los puertos PROPIOS de la suite libres (3100, 3101
 *               y 9190 por defecto; `scripts/e2e-entorno.mjs`). Desde #301 la
 *               suite no usa 3000/3001 ni la base de uso: el stack de Docker
 *               sigue arriba mientras corre. Un puerto propio ocupado es el
 *               resto de otra corrida, y reutilizarlo mediría su código.
 *   --gate      base sana.
 *   Todos miden además la carga: conexiones de otras corridas de prueba a la
 *   base y CPU ocupada. Una puerta sobre una máquina saturada da falsos rojos.
 *   Y, antes que nada, si el árbol va detrás de `origin/main` (`arbol-al-dia`,
 *   #382): detrás con reglas cambiadas es NO LISTO; sin poder traer el remoto,
 *   NO MEDIDO.
 *
 * Salida: 0 LISTO · 1 NO LISTO (dice qué arreglar) · 2 NO MEDIDO.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createConnection } from 'node:net';
import { cpus } from 'node:os';
import { realpathSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join, resolve, dirname } from 'node:path';
import { resolverEntornoE2e, evaluarPuertosE2e } from './e2e-entorno.mjs';

const RAIZ_REPO = join(dirname(fileURLToPath(import.meta.url)), '..');

const ejecutar = promisify(execFile);

/**
 * `ejecutar` con un tope que de verdad corta. El `timeout` de execFile mata al
 * hijo, pero la promesa espera a que se cierren sus tuberías, y en Windows
 * matar `git.exe` no mata a su nieto `git-remote-http`, que las conserva
 * mientras el servidor no conteste: el tope no cortaba nada (prueba F de
 * preflight-arbol-al-dia-contra, 27-10-2026). Aquí, al vencer, se mata el
 * ÁRBOL —en Windows con `taskkill /T`; el nieto vivo además retenía el
 * directorio del clon— y se sueltan las tuberías propias. El error lleva
 * `killed` como el de execFile.
 */
function ejecutarConTope(orden, args, { timeout, ...opciones }) {
  return new Promise((resolver, rechazar) => {
    let vencido = false;
    const hijo = execFile(orden, args, opciones, (error, stdout, stderr) => {
      clearTimeout(reloj);
      if (vencido) return;
      if (error) rechazar(error);
      else resolver({ stdout, stderr });
    });
    const soltar = () => {
      hijo.stdout?.destroy();
      hijo.stderr?.destroy();
      rechazar(Object.assign(new Error(`${orden} no terminó en ${timeout} ms`), { killed: true }));
    };
    const reloj = setTimeout(() => {
      vencido = true;
      if (process.platform === 'win32' && hijo.pid) {
        execFile('taskkill', ['/pid', String(hijo.pid), '/T', '/F'], { windowsHide: true }, soltar);
      } else {
        hijo.kill();
        soltar();
      }
    }, timeout);
  });
}

export const LISTO = 'LISTO';
export const NO_LISTO = 'NO LISTO';
export const NO_MEDIDO = 'NO MEDIDO';
export const TOPE_CONEXIONES_AJENAS = 15;
export const TOPE_CPU = 85;

/** Puro: de las mediciones al veredicto. Cada medición es { nombre, estado, detalle }. */
export function veredicto(mediciones) {
  if (!mediciones.length) return { estado: NO_MEDIDO, codigo: 2 };
  if (mediciones.some((m) => m.estado === NO_LISTO)) return { estado: NO_LISTO, codigo: 1 };
  if (mediciones.some((m) => m.estado === NO_MEDIDO)) return { estado: NO_MEDIDO, codigo: 2 };
  return { estado: LISTO, codigo: 0 };
}

export function evaluarCarga({ conexionesAjenas, cpuOcupada }) {
  const out = [];
  if (conexionesAjenas == null) out.push({ nombre: 'carga-base', estado: NO_MEDIDO, detalle: 'no se pudo contar conexiones de otras corridas' });
  else out.push({
    nombre: 'carga-base',
    estado: conexionesAjenas > TOPE_CONEXIONES_AJENAS ? NO_LISTO : LISTO,
    detalle: `${conexionesAjenas} conexiones de otras corridas de prueba (tope ${TOPE_CONEXIONES_AJENAS})${conexionesAjenas > TOPE_CONEXIONES_AJENAS ? ': espera a que terminen o páralas' : ''}`,
  });
  if (cpuOcupada == null) out.push({ nombre: 'cpu', estado: NO_MEDIDO, detalle: 'no se pudo medir la CPU' });
  else out.push({
    nombre: 'cpu',
    estado: cpuOcupada > TOPE_CPU ? NO_LISTO : LISTO,
    detalle: `CPU ocupada ${cpuOcupada}% (tope ${TOPE_CPU}%)${cpuOcupada > TOPE_CPU ? ': la máquina está saturada; los tiempos de las pruebas no significan nada' : ''}`,
  });
  return out;
}

/**
 * ¿El árbol va detrás de `origin/main`? (#382)
 *
 * El 13-10 una sesión trabajó 85 commits detrás de `origin/main` y el 15-10
 * otra, 92: el preflight decía LISTO porque nada miraba `HEAD` contra el
 * remoto, y las reglas que se cargaron (CLAUDE.md, el concilio de L-205, las
 * migraciones reservadas) eran las de un árbol viejo.
 *
 * Detrás sin tocar reglas es legítimo —la rama de otro agente lo está casi
 * siempre— y queda LISTO con aviso. Detrás con reglas cambiadas es NO LISTO y
 * nombra los ficheros. Sin poder traer el remoto, NO MEDIDO: comparar con un
 * `origin/main` que no se ha refrescado es justo el falso verde que se cierra.
 *
 * El preflight informa; no toca el árbol: ni merge ni rebase.
 */
export const REGLAS_DE_TRABAJO = [
  /^CLAUDE\.md$/,
  /^gobernanza\/PROMPT_[^/]*\.md$/,
  /^\.claude\/orquestacion\.json$/,
  /^\.claude\/skills\//,
  /^db\/migrations\//,
];

export function esReglaDeTrabajo(fichero) {
  return REGLAS_DE_TRABAJO.some((r) => r.test(fichero));
}

/**
 * Puro. `detras` null = no se pudo medir. `cambiados` son los ficheros que
 * cambian en `origin/main` desde la base común con `HEAD`.
 */
export function evaluarArbolAlDia({ remoto = 'origin/main', sha = null, detras, cambiados = [], motivo = '' }) {
  const nombre = 'arbol-al-dia';
  if (detras == null) {
    return { nombre, estado: NO_MEDIDO, detalle: `no se pudo comparar HEAD con ${remoto}${motivo ? ` (${motivo})` : ''}: sin eso no se sabe si las reglas de este árbol son las vigentes` };
  }
  const base = `${remoto}${sha ? ` (${sha})` : ''}`;
  if (!Number.isInteger(detras) || detras < 0) {
    return { nombre, estado: NO_MEDIDO, detalle: `la cuenta de commits contra ${remoto} no es un número (${detras})` };
  }
  if (detras === 0) return { nombre, estado: LISTO, detalle: `HEAD al día con ${base}: 0 commits detrás` };
  const reglas = cambiados.filter(esReglaDeTrabajo);
  if (reglas.length) {
    const muestra = reglas.slice(0, 5).join(', ') + (reglas.length > 5 ? ` y ${reglas.length - 5} más` : '');
    return {
      nombre,
      estado: NO_LISTO,
      detalle: `HEAD va ${detras} commit(s) detrás de ${base} y ahí cambian ${reglas.length} fichero(s) de reglas: ${muestra}. Avanza el árbol (git merge --ff-only ${remoto}) o trabaja en un árbol de ${remoto}`,
    };
  }
  return { nombre, estado: LISTO, detalle: `aviso: HEAD va ${detras} commit(s) detrás de ${base}, sin ficheros de reglas cambiados` };
}

/**
 * El token del único `.env` raíz (LEARN-049), sin imprimirlo. null si no hay.
 * Un árbol de trabajo de agente no tiene `.env`: se busca también en el árbol
 * principal, el que guarda el `.git` común.
 */
async function tokenGithub(raiz) {
  const candidatos = [join(raiz, '.env')];
  try {
    const comun = (await ejecutar('git', ['-C', raiz, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { timeout: 10_000 })).stdout.trim();
    candidatos.push(join(dirname(comun), '.env'));
  } catch {
    /* sin git común: sólo el .env de este árbol */
  }
  for (const fichero of candidatos) {
    try {
      const linea = readFileSync(fichero, 'utf8').split(/\r?\n/).find((l) => l.startsWith('GITHUB_TOKEN_CLASIC='));
      const valor = linea ? linea.slice('GITHUB_TOKEN_CLASIC='.length).trim().replace(/^["']|["']$/g, '') : '';
      if (valor) return valor;
    } catch {
      /* no existe: el siguiente */
    }
  }
  return null;
}

/**
 * Puro. La credencial sólo para github.com —si `origin` apuntara a otro host,
 * no se le entrega— y el token por la variable VT_TOK, nunca en la línea de
 * órdenes, que cualquiera lee en la lista de procesos.
 */
export function argumentosDeCredencial(token) {
  if (!token) return [];
  return [
    '-c', 'credential.https://github.com.helper=',
    '-c', 'credential.https://github.com.helper=!f() { echo username=vinculaterritorio; echo "password=$VT_TOK"; }; f',
  ];
}

/**
 * Trae `origin/main` y lo compara con `HEAD`. Sin red, sin remoto o sin la rama
 * remota: NO MEDIDO. Con `traer: false` compara con lo que ya hay (sólo para
 * las pruebas, que construyen el remoto a mano).
 */
export async function medirArbolAlDia(raiz = RAIZ_REPO, { traer = true, esperaMs = 20_000 } = {}) {
  const git = (args, opciones = {}) => ejecutar('git', ['-C', raiz, ...args], { timeout: 10_000, ...opciones });
  const remoto = 'origin/main';
  try {
    await git(['remote', 'get-url', 'origin']);
  } catch {
    return evaluarArbolAlDia({ remoto, detras: null, motivo: 'no hay remoto origin' });
  }
  if (traer) {
    const token = await tokenGithub(raiz);
    // Con el token del .env, como scripts/integrar-rama.sh: la cuenta activa de
    // la máquina no es la del proyecto. El token va por el entorno del proceso,
    // nunca en la línea de órdenes. Sin terminal: una pregunta de usuario
    // colgaría el preflight en vez de fallar.
    //
    // Y sin ventana: GIT_TERMINAL_PROMPT no apaga el Git Credential Manager de
    // Windows, que ante un 401 de un host que no es github.com (el ayudante
    // del sistema sigue puesto para él) abre su diálogo y espera. El tope
    // mata a git, pero el GCM nieto conserva las tuberías y la promesa no
    // resuelve nunca: la prueba G de preflight-arbol-al-dia-contra colgó la
    // puerta rápida el 27-10-2026. GCM_INTERACTIVE=never lo hace fallar.
    const credencial = argumentosDeCredencial(token);
    try {
      // Refspec explícito: sin él, un clon sin `remote.origin.fetch` deja el
      // fetch en FETCH_HEAD y se compararía con un origin/main viejo (CONTRA A).
      await ejecutarConTope('git', ['-C', raiz, ...credencial, 'fetch', '--quiet', 'origin', '+refs/heads/main:refs/remotes/origin/main'], {
        timeout: esperaMs,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', ...(token ? { VT_TOK: token } : {}) },
      });
    } catch (e) {
      const causa = e.killed ? `git fetch no terminó en ${esperaMs / 1000} s` : 'git fetch falló';
      return evaluarArbolAlDia({ remoto, detras: null, motivo: causa });
    }
  }
  try {
    const sha = (await git(['rev-parse', '--short', 'refs/remotes/origin/main'])).stdout.trim();
    const detras = Number((await git(['rev-list', '--count', 'HEAD..refs/remotes/origin/main'])).stdout.trim());
    const cambiados = detras
      ? // Sin renombres: mover una migración fuera de db/migrations lista también
      // la ruta vieja. Sin comillas: un nombre no ASCII saldría entre "…" y las
      // anclas de las reglas no lo verían (CONTRA C y D).
      (await git(['-c', 'core.quotePath=false', 'diff', '--no-renames', '--name-only', 'HEAD...refs/remotes/origin/main'])).stdout.split('\n').filter(Boolean)
      : [];
    return evaluarArbolAlDia({ remoto, sha, detras, cambiados });
  } catch {
    return evaluarArbolAlDia({ remoto, detras: null, motivo: `no existe ${remoto} en este clon` });
  }
}

/**
 * ¿La base que usa el API tiene aplicado lo que hay en `db/migrations/`? (#290)
 *
 * El 01-10-2026 el stack daba LISTO con el API sobre una base con 2 recibos de
 * 66: `/health` sólo comprueba siete tablas mínimas. Esa base conservaba una
 * restricción retirada (0070) y tenía `membership` sin RLS (0073, 0075), así que
 * lo que se probaba a mano en el navegador no era el esquema de `main`.
 *
 * `aplicadas` null = no se pudo leer `schema_migration`: NO MEDIDO, nunca LISTO.
 */
export function evaluarEsquema({ base, enDisco, aplicadas }) {
  const nombre = 'esquema';
  if (!base || aplicadas === null) {
    return { nombre, estado: NO_MEDIDO, detalle: `no se pudieron leer los recibos de migración de la base del API${base ? ` (${base})` : ''}` };
  }
  const hechas = new Set(aplicadas);
  const faltan = enDisco.filter((f) => !hechas.has(f));
  if (faltan.length === 0) {
    return { nombre, estado: LISTO, detalle: `${base}: ${enDisco.length} de ${enDisco.length} migraciones con recibo` };
  }
  return {
    nombre,
    estado: NO_LISTO,
    detalle:
      `${base}: faltan ${faltan.length} de ${enDisco.length} migraciones (la primera, ${faltan[0]}): ` +
      'el API no corre sobre el esquema de este árbol. Aplica las que faltan (sin psql en el host, por el contenedor): ' +
      `PSQL_BIN="docker exec -i -e PGUSER=vt_migrator -e PGDATABASE=${base} vt_postgres psql" ` +
      `DATABASE_MIGRATION_URL=postgresql://vt_migrator@127.0.0.1:55432/${base} node scripts/migrar.mjs --aplicar ` +
      '(sin --aplicar es un ensayo y no escribe)',
  };
}

/** Las migraciones del árbol, en el orden que es su contrato. `raiz` sólo para probarlo. */
export function migracionesEnDisco(raiz = RAIZ_REPO) {
  return readdirSync(join(raiz, 'db', 'migrations')).filter((f) => f.endsWith('.sql')).sort();
}

/** Nombre de la base a la que apunta el contenedor del API. Nunca devuelve la URL: lleva la contraseña. */
async function baseDelApi() {
  const { stdout } = await ejecutar('docker', ['inspect', '-f', '{{range .Config.Env}}{{println .}}{{end}}', 'vt_api'], { timeout: 10_000 });
  const linea = stdout.split(/\r?\n/).find((l) => l.startsWith('DATABASE_URL='));
  const nombre = linea?.trim().split('/').pop()?.split('?')[0];
  return nombre && /^[A-Za-z0-9_]+$/.test(nombre) ? nombre : null;
}

async function esquemaDelStack() {
  try {
    const base = await baseDelApi();
    if (!base) return evaluarEsquema({ base: null, enDisco: [], aplicadas: null });
    const { stdout } = await ejecutar('docker', ['exec', 'vt_postgres', 'psql', '-U', 'postgres', '-d', base, '-Atc', 'select nombre from schema_migration'], { timeout: 15_000 });
    return evaluarEsquema({ base, enDisco: migracionesEnDisco(), aplicadas: stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) });
  } catch {
    return evaluarEsquema({ base: 'la del API', enDisco: [], aplicadas: null });
  }
}

/**
 * ¿El contenedor corre los `packages/*` de este árbol? (#290)
 *
 * `docker-compose.yml` montaba en vivo `apps/api/src` y dejaba `packages/auth`
 * horneado en la imagen. El 01-10-2026 la imagen era del 24-09: el API arrancaba
 * con el `src` del día sobre un `@vt/auth` de hacía una semana, y reventaba con
 * «withIdentityContext is not a function». El preflight decía LISTO.
 *
 * Se compara CONTENIDO —un sha por fichero—, no fechas ni si hay montaje: un
 * montaje desde otro árbol (un worktree) tampoco es «los paquetes de este».
 * `enContenedor` null = no se pudo leer: NO MEDIDO, nunca LISTO.
 */
export function evaluarPaquetes({ contenedor, servicio, enArbol, enContenedor, otroArbol = null }) {
  const nombre = `paquetes-${servicio}`;
  if (enContenedor === null) {
    return { nombre, estado: NO_MEDIDO, detalle: `no se pudieron leer los packages/ que corre ${contenedor}` };
  }
  const distintos = [];
  for (const [ruta, sha] of enArbol) if (enContenedor.get(ruta) !== sha) distintos.push(ruta);
  for (const ruta of enContenedor.keys()) if (!enArbol.has(ruta)) distintos.push(ruta);
  distintos.sort();
  if (enArbol.size === 0) {
    return { nombre, estado: NO_MEDIDO, detalle: `no se encontró ningún fichero de packages/ que comparar para ${contenedor}` };
  }
  if (distintos.length === 0) {
    return { nombre, estado: LISTO, detalle: `${contenedor}: ${enArbol.size} ficheros de packages/ iguales a los del árbol` };
  }
  const cuantos = `${distintos.length} fichero(s) (el primero, ${distintos[0]})`;
  // Montado, pero desde otro árbol: reconstruir la imagen no lo arreglaría.
  if (otroArbol) {
    return {
      nombre,
      estado: NO_LISTO,
      detalle:
        `${contenedor} monta packages/ desde ${otroArbol}, que no es este árbol: ${cuantos}. ` +
        'El stack corre el código de allí: mide desde ese árbol, o levanta el stack desde éste',
    };
  }
  return {
    nombre,
    estado: NO_LISTO,
    detalle:
      `${contenedor} corre packages/ distintos de los del árbol: ${cuantos}. ` +
      `Lo que se pruebe a mano no es este código. Reconstruye y recrea: docker compose up -d --build ${servicio}`,
  };
}

/**
 * De los montajes de un contenedor (`docker inspect`), el origen de un
 * `packages/*` montado desde FUERA de `raiz`; null si no hay ninguno.
 */
export function montajeDeOtroArbol(montajes, raiz = RAIZ_REPO) {
  const normal = (ruta) => String(ruta).replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/$/, '').toLowerCase();
  for (const m of montajes ?? []) {
    if (m.Type !== 'bind' || !/^\/app\/packages\//.test(m.Destination ?? '')) continue;
    // Igualdad y no prefijo: un worktree vive DENTRO del árbol principal.
    const esperado = normal(`${raiz}/${m.Destination.replace(/^\/app\//, '')}`);
    if (normal(m.Source) !== esperado) return m.Source;
  }
  return null;
}

/** Los paquetes del workspace de los que depende una app, con los de sus paquetes. `raiz` sólo para probarlo. */
export function paquetesDe(app, raiz = RAIZ_REPO) {
  const porNombre = new Map();
  for (const dir of readdirSync(join(raiz, 'packages'))) {
    const manifiesto = join(raiz, 'packages', dir, 'package.json');
    if (existsSync(manifiesto)) porNombre.set(JSON.parse(readFileSync(manifiesto, 'utf8')).name, dir);
  }
  const vistos = new Set();
  const cola = [join(raiz, 'apps', app, 'package.json')];
  while (cola.length) {
    const { dependencies = {} } = JSON.parse(readFileSync(cola.pop(), 'utf8'));
    for (const dep of Object.keys(dependencies)) {
      const dir = porNombre.get(dep);
      if (!dir || vistos.has(dir)) continue;
      vistos.add(dir);
      cola.push(join(raiz, 'packages', dir, 'package.json'));
    }
  }
  return [...vistos].sort();
}

/** sha1 de `package.json` y de todo `src/` de cada paquete, con rutas relativas a la raíz y `/`. */
export function huellaDePaquetes(paquetes, raiz = RAIZ_REPO) {
  const huella = new Map();
  const sha = (ruta) => createHash('sha1').update(readFileSync(join(raiz, ruta))).digest('hex');
  const recorrer = (rel) => {
    for (const e of readdirSync(join(raiz, rel), { withFileTypes: true })) {
      const hijo = `${rel}/${e.name}`;
      if (e.isDirectory()) recorrer(hijo);
      else if (e.isFile()) huella.set(hijo, sha(hijo));
    }
  };
  for (const p of paquetes) {
    if (existsSync(join(raiz, 'packages', p, 'package.json'))) huella.set(`packages/${p}/package.json`, sha(`packages/${p}/package.json`));
    if (existsSync(join(raiz, 'packages', p, 'src'))) recorrer(`packages/${p}/src`);
  }
  return huella;
}

/** La salida de `sha1sum` (`<sha>  <ruta>`) como mapa ruta → sha. */
export function leerSha1sum(texto) {
  const mapa = new Map();
  for (const linea of texto.split(/\r?\n/)) {
    const m = /^([0-9a-f]{40})\s+\*?(?:\.\/)?(.+)$/.exec(linea.trim());
    if (m) mapa.set(m[2], m[1]);
  }
  return mapa;
}

async function paquetesDelContenedor(contenedor, servicio, app) {
  let paquetes = [];
  try {
    paquetes = paquetesDe(app);
    if (paquetes.length === 0) return { nombre: `paquetes-${servicio}`, estado: LISTO, detalle: `${app} no depende de ningún paquete del workspace` };
    const rutas = paquetes.flatMap((p) => [`packages/${p}/package.json`, `packages/${p}/src`]);
    const { stdout } = await ejecutar('docker', ['exec', '-w', '/app', contenedor, 'find', ...rutas, '-type', 'f', '-exec', 'sha1sum', '{}', '+'], { timeout: 30_000, maxBuffer: 16 * 1024 * 1024 });
    const montajes = await ejecutar('docker', ['inspect', '-f', '{{json .Mounts}}', contenedor], { timeout: 10_000 })
      .then((r) => JSON.parse(r.stdout))
      .catch(() => []);
    return evaluarPaquetes({ contenedor, servicio, enArbol: huellaDePaquetes(paquetes), enContenedor: leerSha1sum(stdout), otroArbol: montajeDeOtroArbol(montajes) });
  } catch {
    return evaluarPaquetes({ contenedor, servicio, enArbol: new Map(), enContenedor: null });
  }
}

// ─────────────────────────────── mediciones reales
async function psql(sql) {
  const { stdout } = await ejecutar('docker', ['exec', 'vt_postgres', 'psql', '-U', 'postgres', '-Atc', sql], { timeout: 15_000 });
  return stdout.trim();
}

function puertoLibre(puerto) {
  return new Promise((resolve) => {
    const s = createConnection({ port: puerto, host: '127.0.0.1' });
    s.setTimeout(1000);
    s.on('connect', () => { s.destroy(); resolve(false); });
    s.on('error', () => resolve(true));
    s.on('timeout', () => { s.destroy(); resolve(true); });
  });
}

async function pedir(url) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 8000);
  try {
    const r = await fetch(url, { redirect: 'manual', signal: c.signal });
    return { status: r.status, cuerpo: await r.text() };
  } finally { clearTimeout(t); }
}

async function cpuOcupada(ms = 1000) {
  const muestra = () => cpus().reduce((a, c) => { const t = Object.values(c.times).reduce((x, y) => x + y, 0); return { total: a.total + t, idle: a.idle + c.times.idle }; }, { total: 0, idle: 0 });
  const a = muestra();
  await new Promise((r) => setTimeout(r, ms));
  const b = muestra();
  const total = b.total - a.total;
  return total > 0 ? Math.round(100 * (1 - (b.idle - a.idle) / total)) : null;
}

/** Imports de páginas en los validator.ts generados cuyo fuente ya no existe. `raiz` sólo para probarlo. */
export function paginasFantasma(raiz = RAIZ_REPO) {
  const faltan = [];
  for (const rel of ['apps/web/.next/types/validator.ts', 'apps/web/.next/dev/types/validator.ts']) {
    const ruta = join(raiz, rel);
    if (!existsSync(ruta)) continue;
    for (const [, imp] of readFileSync(ruta, 'utf8').matchAll(/["']([^"']*\/src\/app\/[^"']+)\.js["']/g)) {
      const base = resolve(dirname(ruta), imp);
      if (!['.tsx', '.ts', '.jsx', '.js'].some((ext) => existsSync(base + ext))) faltan.push(`${rel} → ${imp}`);
    }
  }
  return faltan;
}

function artefactosDeNext() {
  try {
    const faltan = paginasFantasma();
    return faltan.length
      ? { nombre: 'artefactos-next', estado: NO_LISTO, detalle: `${faltan.length} import(s) generados a páginas que ya no existen (p. ej. ${faltan[0]}): borra apps/web/.next` }
      : { nombre: 'artefactos-next', estado: LISTO, detalle: 'los tipos generados de Next corresponden al código' };
  } catch (e) {
    return { nombre: 'artefactos-next', estado: NO_MEDIDO, detalle: `no se pudieron leer (${String(e.message).slice(0, 80)})` };
  }
}

export async function medir(modo) {
  // Primero, en los tres modos (#382): con un árbol viejo, todo lo demás mide
  // el código y las reglas de otro momento.
  const m = [await medirArbolAlDia()];
  let baseOk = false;
  try {
    const salud = (await ejecutar('docker', ['inspect', '-f', '{{.State.Health.Status}}', 'vt_postgres'], { timeout: 10_000 })).stdout.trim();
    const uno = await psql('select 1');
    baseOk = salud === 'healthy' && uno === '1';
    m.push({ nombre: 'base', estado: baseOk ? LISTO : NO_LISTO, detalle: `vt_postgres ${salud}, select 1 → ${uno || 'nada'}${baseOk ? '' : ': levanta la base (docker compose up -d postgres)'}` });
  } catch (e) {
    m.push({ nombre: 'base', estado: NO_LISTO, detalle: `vt_postgres no responde (${String(e.message).split('\n')[0].slice(0, 100)}): docker compose up -d postgres` });
  }

  if (modo === 'stack') {
    try {
      const h = await pedir('http://localhost:3001/api/v1/health');
      const ok = h.status === 200 && /"base-de-datos","estado":"ok"/.test(h.cuerpo);
      m.push({ nombre: 'api', estado: ok ? LISTO : NO_LISTO, detalle: `/api/v1/health → ${h.status}${ok ? ', base ok' : ': el API no está sano (docker start vt_api y revisa docker logs vt_api)'}` });
    } catch {
      m.push({ nombre: 'api', estado: NO_LISTO, detalle: 'el API no responde en :3001 → docker start vt_api' });
    }
    if (baseOk) m.push(await esquemaDelStack());
    m.push(await paquetesDelContenedor('vt_api', 'api', 'api'));
    try {
      const w = await pedir('http://localhost:3000/');
      const ok = w.status === 200 || (w.status >= 300 && w.status < 400);
      m.push({ nombre: 'web', estado: ok ? LISTO : NO_LISTO, detalle: `/ → ${w.status}${ok ? '' : ': la web no está sana (docker start vt_web)'}` });
    } catch {
      m.push({ nombre: 'web', estado: NO_LISTO, detalle: 'la web no responde en :3000 → docker start vt_web' });
    }
    m.push(await paquetesDelContenedor('vt_web', 'web', 'web'));
  }

  if (modo === 'e2e') {
    // Ni `vt presente` ni 3000/3001 libres (#301): la suite construye su propia
    // base en cada corrida y escucha en puertos propios. Aquí sólo se comprueba
    // que lo pedido no pise el stack de uso y que esos puertos estén libres.
    try {
      const e2e = resolverEntornoE2e(process.env);
      const ocupados = [];
      for (const p of [e2e.puertos.web, e2e.puertos.api, e2e.puertos.oidc]) if (!(await puertoLibre(p))) ocupados.push(p);
      m.push(evaluarPuertosE2e({ puertos: e2e.puertos, ocupados, reutilizar: e2e.reutilizar }));
      m.push({ nombre: 'base-e2e', estado: LISTO, detalle: `${e2e.base} en el puerto ${e2e.puertos.pg}: se reconstruye desde db/migrations en cada corrida; la base de uso no se toca` });
    } catch (e) {
      m.push({ nombre: 'entorno-e2e', estado: NO_LISTO, detalle: String(e.message) });
    }
  }

  // Artefactos generados que ya no corresponden al código (29-09): Next genera
  // .next/types/validator.ts con un import por página, y tsconfig lo incluye.
  // Tras retirar /conversion (#272) el validator viejo seguía importándola y la
  // puerta falló en tipos y build por un fichero que nadie versiona.
  if (modo === 'gate' || modo === 'e2e') m.push(artefactosDeNext());

  let ajenas = null;
  if (baseOk) {
    const n = await psql("select count(*) from pg_stat_activity where datname ~ '^vt_(qa|b|e2e|ci)' and pid <> pg_backend_pid()").catch(() => null);
    ajenas = n == null ? null : Number(n);
  }
  m.push(...evaluarCarga({ conexionesAjenas: ajenas, cpuOcupada: await cpuOcupada().catch(() => null) }));
  return m;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const modo = process.argv.includes('--e2e') ? 'e2e' : process.argv.includes('--gate') ? 'gate' : 'stack';
  const mediciones = await medir(modo);
  for (const x of mediciones) console.log(`${x.estado === LISTO ? (x.detalle.startsWith('aviso:') ? '!' : '✓') : x.estado === NO_LISTO ? '✗' : '~'} ${x.nombre}: ${x.detalle}`);
  const v = veredicto(mediciones);
  console.log(`\nentorno (${modo}): ${v.estado}${v.codigo ? ' — no se prueba hasta arreglarlo' : ''}`);
  process.exit(v.codigo);
}
