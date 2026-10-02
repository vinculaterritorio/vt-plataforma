/**
 * Lector de transcritos locales de Claude Code para el informe inteligente.
 *
 * ──────────────────────────────────────────────────────────── FORMA MEDIDA
 *
 * Medida el 02-10-2026 sobre los transcritos reales (cliente 2.1), no supuesta:
 *
 *   <carpeta>/<sesión>.jsonl                       hilo principal
 *   <carpeta>/<sesión>/subagents/agent-<id>.jsonl  un fichero por agente
 *   <carpeta>/<sesión>/subagents/agent-<id>.meta.json   { agentType, … }
 *   <carpeta>/<sesión>/subagents/workflows/<wf>/agent-<id>.jsonl
 *
 * - Cada línea `assistant` trae UN bloque de contenido y repite el `usage` del
 *   mensaje entero: 2043 líneas eran 895 mensajes. Sumar por línea triplica el
 *   gasto. Se suma por `message.id`, con el máximo de cada campo (en los
 *   agentes las líneas de un mismo mensaje traen el uso a medio transmitir).
 * - Una orden de la persona es una línea `user` con `origin.kind = "human"`.
 *   Las notificaciones de tareas (`task-notification`), los mensajes de otros
 *   agentes (`peer`, `coordinator`) y los resultados de herramienta también son
 *   `user`, y no cuentan como turno de persona.
 * - El límite de uso llega como `assistant` con `error = "rate_limit"`,
 *   `apiErrorStatus = 429` y modelo `<synthetic>` (sin gasto).
 * - Un resultado fallido es un bloque `tool_result` con `is_error = true`; la
 *   línea trae `toolDenialKind` cuando lo negó una regla o la persona.
 *
 * ───────────────────────────────────────────────────────────── PRIVACIDAD
 *
 * De aquí no sale texto de conversación. Lo que la persona escribió y lo que
 * devolvieron las herramientas se LEE para contar (issues citados, clase de
 * fallo, SHA de un commit) y se descarta. Lo que se conserva es cerrado:
 * números, nombres de herramienta, tipos de agente saneados, esqueletos de
 * orden hechos con una lista blanca de programas, rutas relativas al
 * repositorio y huellas (hash). Ni órdenes, ni salidas, ni rutas de `.env`.
 */
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createHash } from 'node:crypto';
import { basename, join } from 'node:path';
import { homedir } from 'node:os';

export const CLASES = ['entrada', 'salida', 'cache_escritura_5m', 'cache_escritura_1h', 'cache_lectura'];

/** Hueco máximo entre dos eventos para contarlo como trabajo seguido. */
export const HUECO_ACTIVO_MS = 5 * 60 * 1000;
/** Un archivo escrito tantas veces en una sesión cuenta como retrabajo. */
export const UMBRAL_REESCRITURA = 6;
/** La misma orden fallando tantas veces cuenta como retrabajo. */
export const UMBRAL_ORDEN_FALLIDA = 3;

export const tokensVacios = () => ({ entrada: 0, salida: 0, cache_escritura_5m: 0, cache_escritura_1h: 0, cache_lectura: 0 });
export const totalDe = (t) => CLASES.reduce((s, c) => s + (t?.[c] ?? 0), 0);
export function sumarTokens(a, b, factor = 1) {
  for (const c of CLASES) a[c] += (b?.[c] ?? 0) * factor;
  return a;
}

const huella = (texto) => createHash('sha1').update(texto).digest('hex').slice(0, 10);
const normal = (ruta) => String(ruta ?? '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

/** ¿`cwd` está dentro de alguna raíz del repositorio? `F:/Code/VT-Landinpage` NO está dentro de `F:/Code/VT`. */
export function dentroDe(cwd, raices) {
  const c = normal(cwd);
  if (!c) return false;
  return raices.some((r) => { const n = normal(r); return n && (c === n || c.startsWith(`${n}/`)); });
}

/** Ruta de un archivo editado, relativa al repositorio. Fuera de él no se nombra; un `.env` tampoco. */
export function rutaRelativa(ruta, raices) {
  const original = String(ruta ?? '').replace(/\\/g, '/');
  if (/(^|\/)\.env[^/]*$/i.test(original)) return '(fichero de entorno)';
  const baja = original.toLowerCase();
  const raiz = raices.map(normal).filter((r) => r && baja.startsWith(`${r}/`)).sort((a, b) => b.length - a.length)[0];
  if (!raiz) return '(fuera del repositorio)';
  return original.slice(raiz.length + 1).replace(/^\.claude\/worktrees\/[^/]+\//, '');
}

/**
 * Los `#N` de un texto. Las formas calificadas (`vt-plataforma#12`, o la URL del
 * issue) valen siempre; el `#N` suelto sólo si `sueltas`, es decir, si la línea
 * se escribió trabajando dentro de este repositorio: en una sesión del
 * repositorio hermano `#7` es otro issue.
 */
export function extraerMenciones(texto, { sueltas = true } = {}) {
  const t = String(texto ?? '');
  const numeros = [];
  for (const m of t.matchAll(/vt-plataforma(?:#|\/(?:issues|pull)\/)(\d{1,5})\b/g)) numeros.push(Number(m[1]));
  if (sueltas) for (const m of t.matchAll(/(?<![\w&/#-])#(\d{1,5})\b/g)) numeros.push(Number(m[1]));
  return numeros;
}

// ───────────────────────────────────────────────────────── esqueleto de una orden

const CON_SUBORDEN = new Set(['git', 'gh', 'pnpm', 'npm', 'docker', 'railway', 'vercel', 'docker-compose', 'turbo', 'npx']);
const PROGRAMAS = new Set([...CON_SUBORDEN, 'node', 'bash', 'sh', 'psql', 'curl', 'ssh', 'pg_dump', 'pg_restore', 'createdb', 'dropdb',
  'python', 'python3', 'pwsh', 'powershell', 'tsx', 'tsc', 'eslint', 'vitest', 'playwright', 'jq', 'tar', 'rm', 'cp', 'mv', 'mkdir',
  'ls', 'cat', 'grep', 'rg', 'sed', 'awk', 'find', 'wc', 'head', 'tail', 'echo', 'sleep', 'test', 'cd', 'sort', 'uniq', 'cut', 'diff',
  'netstat', 'tasklist', 'taskkill', 'timeout', 'printf', 'export', 'true', 'xargs', 'tr', 'date', 'which', 'touch', 'chmod', 'kill']);
/** Órdenes de mirar o esperar: no forman parte de una secuencia que valga la pena empaquetar. */
const TRIVIALES = new Set(['ls', 'cat', 'grep', 'rg', 'sed', 'awk', 'find', 'wc', 'head', 'tail', 'echo', 'sleep', 'test', 'cd', 'sort',
  'uniq', 'cut', 'printf', 'export', 'true', 'xargs', 'tr', 'date', 'which', 'jq', 'otro', 'node', 'bash', 'sh', 'python', 'python3',
  'timeout', 'mkdir', 'rm', 'cp', 'mv', 'touch', 'chmod']);
/** La rutina de cualquier sesión: una secuencia hecha sólo de esto no es un patrón que empaquetar. */
export const RUTINA = new Set(['git status', 'git add', 'git commit', 'git log', 'git diff', 'git show', 'git branch', 'git rev-parse',
  'git checkout', 'git switch', 'git stash', 'git ls-files', 'git rev-list', 'git merge-base', 'git cat-file', 'git']);
/** ¿El esqueleto es de mirar o esperar? Un `node` sin guion conocido lo es; `node scripts/x.mjs`, no. */
const esTrivial = (esq) => TRIVIALES.has(esq);
const SUBORDEN = /^[a-z][a-z:-]{1,24}$/;
const GUION = /^(?:\.\/|[a-z]:\/[\w./-]*\/|\/[\w./-]*\/)?(scripts\/[\w./-]{1,60}\.(?:sh|mjs|ps1))$/i;

/**
 * Reduce una orden de shell a «programa suborden» por cada tramo, con lista
 * blanca. Lo que no se reconoce sale como «otro»: de una orden nunca se copia
 * un argumento libre, que es donde viaja un secreto.
 */
export function esqueletos(orden) {
  const tramos = String(orden ?? '').split(/&&|\|\||[;|\n]/);
  const salida = [];
  for (const tramo of tramos) {
    const piezas = tramo.trim().split(/\s+/).filter(Boolean);
    while (piezas.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(piezas[0])) piezas.shift(); // VAR=valor delante
    if (!piezas.length) continue;
    let programa = piezas[0].replace(/\\/g, '/').split('/').pop().replace(/\.exe$/i, '').toLowerCase();
    if (!PROGRAMAS.has(programa)) { salida.push('otro'); continue; }
    let resto = piezas.slice(1).filter((p) => !p.startsWith('-'));
    if (programa === 'node' || programa === 'bash' || programa === 'sh') {
      const guion = GUION.exec((piezas.slice(1).find((p) => !p.startsWith('-')) ?? '').replace(/\\/g, '/'));
      if (!guion) { salida.push(programa); continue; }
      const nombre = guion[1];
      if (/gh-vt\.sh$/.test(nombre)) { programa = 'gh-vt'; resto = resto.slice(1); } else if (/correr-bash\.mjs$/.test(nombre)) {
        const interior = GUION.exec((resto[1] ?? '').replace(/\\/g, '/'));
        salida.push(interior ? `bash ${interior[1]}` : 'bash'); continue;
      } else { salida.push(`${programa} ${nombre}`); continue; }
    }
    const niveles = programa === 'gh' || programa === 'gh-vt' ? 2 : programa === 'docker' ? 2 : (CON_SUBORDEN.has(programa) ? 1 : 0);
    const sub = [];
    for (const p of resto.slice(0, niveles)) { if (SUBORDEN.test(p)) sub.push(p); else break; }
    salida.push([programa, ...sub].join(' '));
  }
  return salida;
}

// ─────────────────────────────────────────────────────── patrones empaquetables

/** Catálogo cerrado: cada detector mira la orden o el fallo; la propuesta es fija y concreta. */
export const CATALOGO = [
  { id: 'gh-autenticacion-a-mano', titulo: 'Bloque de autenticación de `gh` escrito a mano',
    orden: (o) => /\bGH_TOKEN=|GITHUB_TOKEN_CLASIC|\bgh auth (?:switch|login|status|token)\b/.test(o) && !/gh-vt\.sh/.test(o),
    propuesta: 'Usar siempre `bash scripts/gh-vt.sh …` (ya existe) y negarlo con una regla de permisos: `gh` directo fuera del envoltorio no debería ejecutarse.' },
  { id: 'gh-vt-sin-env', titulo: '`gh-vt.sh` lanzado desde un worktree sin `.env`',
    fallo: (t) => /gh-vt: no existe .*\.env/.test(t),
    propuesta: 'Que `scripts/gh-vt.sh` busque el `.env` del árbol principal (`git rev-parse --git-common-dir`) cuando el worktree no lo tiene; hoy cada agente lo descubre fallando.' },
  { id: 'aislamiento-worktree', titulo: 'Orden rechazada por el aislamiento del worktree',
    fallo: (t) => /This agent is isolated in the worktree/.test(t),
    propuesta: 'Añadir al encargo de los agentes aislados la regla «órdenes simples, sin `cd` ni tuberías largas» o empaquetar las sondas habituales como guiones de `scripts/`.' },
  { id: 'espera-con-sleep', titulo: 'Espera con `sleep` bloqueada por el arnés',
    fallo: (t) => /Blocked: sleep/.test(t),
    propuesta: 'Skill de «esperar una condición»: lanzar en segundo plano y vigilar con Monitor, en vez de `sleep` seguido de la comprobación.' },
  { id: 'base-efimera', titulo: 'Crear o borrar una base efímera a mano',
    orden: (o) => /\b(?:createdb|dropdb)\b|CREATE DATABASE|DROP DATABASE/i.test(o),
    propuesta: 'Guion `scripts/db-efimera.sh crear|borrar <nombre>` que cree la base desde `db/migrations` con los propietarios correctos y la retire al terminar.' },
  { id: 'psql-directo', titulo: 'Consultas `psql` sueltas contra la base local',
    orden: (o) => /\bpsql\b/.test(o) && !/\b(?:createdb|dropdb)\b|CREATE DATABASE|DROP DATABASE/i.test(o),
    propuesta: 'Reunir las consultas de comprobación repetidas en el skill `verificar-datos` (ya existe `pnpm verificar:datos`).' },
  { id: 'suite-pesada', titulo: 'Lanzar una suite pesada (`verify`, `gate`, `e2e`)',
    orden: (o) => /\bpnpm\s+(?:run\s+)?(?:verify|gate|e2e)\b/.test(o),
    propuesta: 'Skill «correr la puerta»: `pnpm preflight`, comprobar el candado `.vt-suite.lock`, lanzar en segundo plano y resumir cuántas pruebas corrieron.' },
  { id: 'stack-docker', titulo: 'Levantar o recrear el stack de Docker',
    orden: (o) => /\bdocker(?:-compose|\s+compose)\s+(?:up|down|restart|build|ps)\b/.test(o),
    propuesta: 'Guion único de «stack listo» que recree los contenedores y termine con `pnpm preflight`; evita el ciclo recrear → probar → descubrir que no estaba listo.' },
  { id: 'cierre-de-issue', titulo: 'Cerrar o comentar un issue con evidencia',
    orden: (o) => /\b(?:issue)\s+(?:close|comment)\b/.test(o) && /\bgh\b|gh-vt\.sh/.test(o),
    propuesta: 'Skill «cerrar con evidencia»: arma el bloque `## Evidencia`, comenta, cierra y pone al día el campo `Estado` del tablero en una sola pasada.' },
  { id: 'worktree', titulo: 'Crear, listar o retirar worktrees de git',
    orden: (o) => /\bgit\s+worktree\s+(?:add|remove|prune|list)\b/.test(o),
    propuesta: 'Guion de limpieza de worktrees de agentes ya integrados (`git worktree list` + `git branch --merged main`).' },
  { id: 'vigia-produccion', titulo: 'Comprobar producción a mano (`curl` a `/health` o `pnpm vigilar`)',
    orden: (o) => /\bpnpm\s+(?:run\s+)?vigilar\b|vigilar-produccion\.mjs|\bcurl\b[^\n]*\/health\b/.test(o),
    propuesta: 'Ya existe `pnpm vigilar`: dejarlo como paso fijo del skill de despliegue en lugar de `curl` sueltos.' },
];

// ───────────────────────────────────────────────────────────────── fricciones

export const CATEGORIAS = {
  limite_uso: 'Límite de uso alcanzado',
  fallo_herramienta: 'Fallos de herramienta',
  permisos: 'Permisos o credencial equivocada',
  entorno: 'Entorno no listo',
  conflicto_merge: 'Conflictos de merge',
  retrabajo: 'Bucles de retrabajo',
  interrupcion: 'Interrupciones del usuario',
};

/** Conflicto de git. `ON CONFLICT (…)` es SQL y no cuenta: por eso se exige la clase que git escribe entre paréntesis. */
const ES_CONFLICTO = /(?<!ON )CONFLICT \((?:content|add\/add|modify\/delete|delete\/modify|rename\/[a-z]+|file\/directory|directory\/file|submodule|distinct types|binary)\)|Automatic merge failed; fix conflicts|fix conflicts and then commit the result|error: could not apply [0-9a-f]{7,}/;
const nombreSeguro = (n) => (/^[\w.:-]{1,80}$/.test(String(n ?? '')) ? String(n) : 'herramienta');

/**
 * Clase de un resultado fallido. Devuelve categoría y un detalle de catálogo
 * cerrado: el texto del fallo se mira, no se copia.
 */
export function clasificarFallo({ texto = '', negacion = null, interrumpida = false, herramienta = null } = {}) {
  const t = String(texto);
  if (negacion === 'user-rejected' || /^The user doesn't want to proceed/.test(t)) return { categoria: 'interrupcion', detalle: 'herramienta rechazada por la persona' };
  if (negacion === 'interrupted' || interrumpida || /^\[Request interrupted|^Interrupted:/.test(t)) return { categoria: 'interrupcion', detalle: 'herramienta interrumpida' };
  if (ES_CONFLICTO.test(t)) return { categoria: 'conflicto_merge', detalle: 'merge o rebase con conflicto' };
  if (/This agent is isolated in the worktree/.test(t)) return { categoria: 'permisos', detalle: 'orden rechazada por el aislamiento del worktree' };
  if (negacion === 'permission-rule') return { categoria: 'permisos', detalle: 'negada por una regla de permisos' };
  if (/gh-vt: la credencial|Bad credentials|HTTP 401|HTTP 403|authentication failed|Authentication failed|could not read Username|Permission denied \(publickey|Resource not accessible|password authentication failed/.test(t)) return { categoria: 'permisos', detalle: 'credencial o autorización rechazada' };
  if (/<tool_use_error>Blocked:|This Bash command contains multiple operations|Command contains script block|is blocked\. This|File access denied/.test(t)) return { categoria: 'permisos', detalle: 'orden bloqueada por el arnés' };
  if (/permission denied|Permission denied|EACCES|EPERM|Access is denied|Acceso denegado/.test(t)) return { categoria: 'permisos', detalle: 'permiso del sistema de ficheros' };
  if (/gh-vt: no existe .*\.env|GITHUB_TOKEN_CLASIC no está/.test(t)) return { categoria: 'entorno', detalle: '`gh-vt.sh` sin `.env` (worktree)' };
  if (/NO LISTO/.test(t)) return { categoria: 'entorno', detalle: 'preflight NO LISTO' };
  if (/\.vt-suite\.lock|Exit code 75\b/.test(t)) return { categoria: 'entorno', detalle: 'candado de suite ocupado' };
  if (/failed to connect to the docker API|Cannot connect to the Docker daemon|docker daemon is not running|error during connect/i.test(t)) return { categoria: 'entorno', detalle: 'Docker caído' };
  if (/EADDRINUSE|address already in use|port is already allocated/.test(t)) return { categoria: 'entorno', detalle: 'puerto ocupado' };
  if (/ECONNREFUSED|[Cc]onnection refused|could not connect to server|psql: error: connection to server/.test(t)) return { categoria: 'entorno', detalle: 'servicio o base sin responder' };
  if (/database "[^"\n]+" does not exist/.test(t)) return { categoria: 'entorno', detalle: 'base sin crear' };
  if (/command not found|is not recognized as|ERR_MODULE_NOT_FOUND|Cannot find module|Cannot find package/.test(t)) return { categoria: 'entorno', detalle: 'falta una orden o un módulo' };
  const h = nombreSeguro(herramienta);
  if (/timed out|TimeoutError|Timeout/.test(t)) return { categoria: 'fallo_herramienta', detalle: `${h}: tiempo agotado` };
  if (/String to replace not found|Found \d+ matches of the string|File has not been read yet|File has been modified since/.test(t)) return { categoria: 'fallo_herramienta', detalle: `${h}: edición que no aplica` };
  if (/syntax error|unexpected EOF|unexpected token|unterminated/.test(t)) return { categoria: 'fallo_herramienta', detalle: `${h}: error de sintaxis de la orden` };
  if (/^Exit code \d+/.test(t)) return { categoria: 'fallo_herramienta', detalle: `${h}: salida distinta de 0` };
  return { categoria: 'fallo_herramienta', detalle: `${h}: error` };
}

/** Escritura en GitHub que hace una orden (o null). Sólo cuenta si después no falla. */
export function escrituraGh(orden) {
  const o = String(orden ?? '');
  if (!/(?:^|[\s/;&|(])gh(?:-vt\.sh)?\s/.test(o)) return null;
  let m = /\b(issue|pr)\s+(close|comment|create|edit|reopen|merge|review|delete|lock|pin|transfer)\b/.exec(o);
  if (m) return `${m[1]} ${m[2]}`;
  m = /\bproject\s+(item-edit|item-add|item-create|item-archive|item-delete|field-create|edit|link)\b/.exec(o);
  if (m) return `project ${m[1]}`;
  if (/\bapi\b/.test(o) && /(?:-X|--method)[ =]?(?:POST|PATCH|PUT|DELETE)\b|\bmutation\b/.test(o)) return 'api (escritura)';
  return null;
}

// ─────────────────────────────────────────────────────────────── sesión

export function nuevaSesion(id, carpeta) {
  return {
    id, carpeta,
    lineas: 0, lineasEnRepo: 0, lineasFueraDeRango: 0, anotadoPorCliente: null,
    eventos: [], humanos: [],
    turnosHumanos: 0, mensajesAsistente: 0,
    tokensPrincipal: {}, tokensAgentes: {}, // por modelo
    herramientas: {}, llamadas: 0,
    agentesLanzados: 0, agentesConTranscrito: 0, tiposAgente: {}, encargos: [],
    menciones: {}, mencionesSinRepo: 0,
    shas: new Set(), shasDeMerge: new Set(),
    escriturasGh: {},
    fricciones: {}, // categoria → { total, desglose: {detalle: n} }
    retrabajo: { archivos: [], ordenes: [] },
    secuencia: [], patrones: {},
    compactaciones: 0, sinDesgloseCache: 0,
  };
}

function friccion(ses, categoria, detalle, n = 1) {
  const f = (ses.fricciones[categoria] ??= { total: 0, desglose: {} });
  f.total += n; f.desglose[detalle] = (f.desglose[detalle] ?? 0) + n;
}
const contar = (obj, k, n = 1) => { obj[k] = (obj[k] ?? 0) + n; };

function textoDe(contenido, tope = 8000) {
  if (typeof contenido === 'string') return contenido.slice(0, tope);
  if (!Array.isArray(contenido)) return '';
  let t = '';
  for (const b of contenido) { if (b?.type === 'text' && typeof b.text === 'string') t += `${b.text}\n`; if (t.length > tope) break; }
  return t.slice(0, tope);
}

function anotarMenciones(ses, numeros) { for (const n of numeros) contar(ses.menciones, n); }

/** Estado propio de cada fichero (principal o agente). */
export function nuevoFichero({ esAgente = false } = {}) {
  return { esAgente, uso: new Map(), pendientes: new Map(), encargoVisto: false, ediciones: {}, fallosDeOrden: {} };
}

/**
 * Procesa una línea ya parseada. `ctx`: { desde, hasta (ms), raices, vistos (Set global de message.id) }.
 * Lo que queda fuera del rango no cuenta ni como gasto ni como actividad.
 */
export function procesarLinea(ses, fich, o, ctx) {
  if (!o || typeof o !== 'object') return;
  if (o.type === 'cost-state' && o.modelUsage && typeof o.modelUsage === 'object') {
    // El acumulado que anota el propio cliente. No se usa como gasto: sirve de contraste (ver «Cómo se midió»).
    let total = 0;
    for (const v of Object.values(o.modelUsage)) total += (v?.inputTokens ?? 0) + (v?.outputTokens ?? 0) + (v?.cacheReadInputTokens ?? 0) + (v?.cacheCreationInputTokens ?? 0);
    fich.anotadoPorCliente = total;
    return;
  }
  if (!o.timestamp) return;
  if (o.type !== 'assistant' && o.type !== 'user' && o.type !== 'system') return;
  const ts = Date.parse(o.timestamp);
  if (!Number.isFinite(ts)) return;
  if (ts < ctx.desde || ts > ctx.hasta) { ses.lineasFueraDeRango += 1; return; }
  const enRepo = dentroDe(o.cwd, ctx.raices);
  ses.lineas += 1; if (enRepo) ses.lineasEnRepo += 1;
  ses.eventos.push(ts);

  if (o.type === 'system') { if (o.subtype === 'compact_boundary') ses.compactaciones += 1; return; }

  const m = o.message ?? {};
  if (o.type === 'assistant') {
    if (o.error || o.isApiErrorMessage) {
      if (o.error === 'rate_limit' || o.apiErrorStatus === 429) friccion(ses, 'limite_uso', 'límite de uso (429)');
      else friccion(ses, 'fallo_herramienta', `API: ${/^[a-z_]{1,30}$/.test(String(o.error)) ? o.error : 'error'}`);
    }
    const u = m.usage;
    if (u && m.id && m.model && m.model !== '<synthetic>') {
      const previo = fich.uso.get(m.id) ?? { modelo: m.model, t: tokensVacios() };
      const c5 = u.cache_creation?.ephemeral_5m_input_tokens, c1 = u.cache_creation?.ephemeral_1h_input_tokens;
      const conDesglose = Number.isFinite(c5) || Number.isFinite(c1);
      const ahora = {
        entrada: u.input_tokens ?? 0, salida: u.output_tokens ?? 0, cache_lectura: u.cache_read_input_tokens ?? 0,
        cache_escritura_5m: conDesglose ? (c5 ?? 0) : (u.cache_creation_input_tokens ?? 0),
        cache_escritura_1h: conDesglose ? (c1 ?? 0) : 0,
      };
      if (!conDesglose && (u.cache_creation_input_tokens ?? 0) > 0) previo.sinDesglose = true;
      for (const c of CLASES) previo.t[c] = Math.max(previo.t[c], Number(ahora[c]) || 0);
      fich.uso.set(m.id, previo);
    }
    for (const b of Array.isArray(m.content) ? m.content : []) {
      if (b?.type !== 'tool_use') continue;
      const nombre = nombreSeguro(b.name);
      contar(ses.herramientas, nombre); ses.llamadas += 1;
      const pend = { nombre };
      const entrada = b.input ?? {};
      if (nombre === 'Agent' || nombre === 'Task') {
        ses.agentesLanzados += 1;
        const tipo = /^[\w:.-]{1,40}$/.test(String(entrada.subagent_type ?? '')) ? entrada.subagent_type : 'sin tipo';
        const cabeza = String(entrada.prompt ?? '').replace(/\s+/g, ' ').replace(/\d+/g, 'N').slice(0, 240);
        ses.encargos.push({ tipo, huella: huella(cabeza) });
      } else if (nombre === 'Bash' || nombre === 'PowerShell') {
        const orden = String(entrada.command ?? '');
        const esq = esqueletos(orden);
        pend.orden = esq.filter((e) => !esTrivial(e))[0] ?? esq.filter((e) => e !== 'otro')[0] ?? 'otro';
        pend.huella = huella(orden.replace(/\s+/g, ' ').trim());
        pend.git = esq.some((e) => e === 'git' || e.startsWith('git '));
        pend.commit = /\bgit\b[^\n]*\b(?:commit|cherry-pick|revert)\b/.test(orden) ? 'commit' : /\bgit\b[^\n]*\bmerge\b/.test(orden) ? 'merge' : null;
        for (const e of esq) if (!esTrivial(e) && ses.secuencia.at(-1) !== e) ses.secuencia.push(e);
        for (const p of CATALOGO) if (p.orden?.(orden)) contar(ses.patrones, p.id);
        const deEsteRepo = /gh-vt\.sh|vt-plataforma/.test(orden) || (enRepo && !/vt-landing/.test(orden));
        if (deEsteRepo) {
          pend.escritura = escrituraGh(orden);
          if (/(?:^|[\s/;&|(])gh(?:-vt\.sh)?\s/.test(orden)) {
            for (const x of orden.matchAll(/\b(?:issue|pr)\s+(?:view|close|comment|edit|reopen|develop)\s+(\d{1,5})\b/g)) contar(ses.menciones, Number(x[1]));
          }
        }
      } else if (nombre === 'Edit' || nombre === 'Write' || nombre === 'NotebookEdit' || nombre === 'MultiEdit') {
        contar(fich.ediciones, rutaRelativa(entrada.file_path ?? entrada.notebook_path, ctx.raices));
      }
      if (b.id) fich.pendientes.set(b.id, pend);
    }
    return;
  }

  // type === 'user'
  const cont = m.content;
  const texto = typeof cont === 'string' ? cont : (Array.isArray(cont) ? cont.filter((b) => b?.type === 'text').map((b) => b.text).join('\n') : '');
  if (texto) {
    const marca = /^\s*(\[Request interrupted[^\]\n]*\]|<[a-z-]+>)/.exec(texto)?.[1];
    if (marca?.startsWith('[Request interrupted')) {
      friccion(ses, 'interrupcion', /tool use/.test(marca) ? 'interrupción durante una herramienta' : 'interrupción del turno');
    } else if (!fich.esAgente) {
      const origen = o.origin?.kind;
      const dePersona = origen === 'human' || (origen === undefined && !o.isMeta && !o.isCompactSummary && !marca && typeof cont === 'string');
      if (dePersona) {
        ses.turnosHumanos += 1; ses.humanos.push(ts);
        const todas = extraerMenciones(texto, { sueltas: true }).length;
        const validas = extraerMenciones(texto, { sueltas: enRepo });
        anotarMenciones(ses, validas); ses.mencionesSinRepo += todas - validas.length;
      }
    } else if (!fich.encargoVisto && !o.isMeta && o.origin === undefined && typeof cont === 'string') {
      fich.encargoVisto = true; // el encargo con el que nació el agente cuenta como orden
      anotarMenciones(ses, extraerMenciones(texto, { sueltas: enRepo }));
    }
  }
  if (!Array.isArray(cont)) return;
  for (const b of cont) {
    if (b?.type !== 'tool_result') continue;
    const pend = fich.pendientes.get(b.tool_use_id); if (pend) fich.pendientes.delete(b.tool_use_id);
    const t = textoDe(b.content);
    if (pend && (pend.nombre === 'Bash' || pend.nombre === 'PowerShell')) {
      // `git commit` escribe «[rama abc1234] asunto»; con `-q`, los agentes lo siguen de `git log --oneline -1`.
      // Que el SHA sea de verdad un commit de la sesión lo decide después su fecha (ver agregar.mjs).
      for (const x of t.matchAll(/^\[[^\]\n]{1,160}? ([0-9a-f]{7,12})\] /gm)) ses.shas.add(x[1]);
      if (pend.commit && b.is_error !== true) {
        // Tras un merge, la primera línea del `git log` puede ser el commit de otro: sólo vale si resulta ser un merge.
        const x = /^([0-9a-f]{7,40})\s/m.exec(t);
        if (x) (pend.commit === 'merge' ? ses.shasDeMerge : ses.shas).add(x[1]);
      }
    }
    const interrumpida = o.toolUseResult && typeof o.toolUseResult === 'object' && o.toolUseResult.interrupted === true;
    if (b.is_error === true || o.toolDenialKind || interrumpida) {
      const f = clasificarFallo({ texto: t, negacion: o.toolDenialKind ?? null, interrumpida, herramienta: pend?.nombre });
      friccion(ses, f.categoria, f.detalle);
      for (const p of CATALOGO) if (p.fallo?.(t)) contar(ses.patrones, p.id);
      if (pend?.huella && f.categoria !== 'interrupcion') {
        const r = (fich.fallosDeOrden[pend.huella] ??= { orden: pend.orden, n: 0 }); r.n += 1;
      }
    } else {
      if (pend?.git && ES_CONFLICTO.test(t)) friccion(ses, 'conflicto_merge', 'merge o rebase con conflicto');
      if (pend?.escritura) contar(ses.escriturasGh, pend.escritura);
    }
  }
}

/** Vuelca el uso de un fichero ya leído a la sesión, sin contar dos veces un mensaje visto en otro fichero. */
export function cerrarFichero(ses, fich, ctx) {
  // Retrabajo: el MISMO hilo (el principal o un agente) escribiendo el mismo archivo o fallando la misma orden.
  // Por sesión entera no vale: treinta agentes que tocan una vez `app.module.ts` no son un bucle.
  for (const [ruta, veces] of Object.entries(fich.ediciones)) if (veces >= UMBRAL_REESCRITURA && !ruta.startsWith('(')) ses.retrabajo.archivos.push({ ruta, veces });
  for (const r of Object.values(fich.fallosDeOrden)) if (r.n >= UMBRAL_ORDEN_FALLIDA) ses.retrabajo.ordenes.push({ orden: r.orden, fallos: r.n });
  if (!fich.esAgente && Number.isFinite(fich.anotadoPorCliente)) ses.anotadoPorCliente = fich.anotadoPorCliente;
  for (const [id, { modelo, t, sinDesglose }] of fich.uso) {
    if (ctx.vistos.has(id)) continue; // una sesión reanudada copia la historia: mismo message.id
    ctx.vistos.add(id);
    const destino = fich.esAgente ? ses.tokensAgentes : ses.tokensPrincipal;
    sumarTokens((destino[modelo] ??= tokensVacios()), t);
    ses.mensajesAsistente += 1;
    if (sinDesglose) ses.sinDesgloseCache += 1;
  }
}

/** De los acumuladores a los datos derivados de la sesión. No queda nada de texto. */
export function resumirSesion(ses) {
  const ev = ses.eventos.slice().sort((a, b) => a - b);
  const cortes = new Set(ses.humanos);
  let activo = 0, tramo = 0, tramoMax = 0;
  for (let i = 1; i < ev.length; i++) {
    const hueco = ev[i] - ev[i - 1];
    if (cortes.has(ev[i])) { tramoMax = Math.max(tramoMax, tramo); tramo = 0; if (hueco <= HUECO_ACTIVO_MS) activo += hueco; continue; }
    if (hueco <= HUECO_ACTIVO_MS) { activo += hueco; tramo += hueco; }
  }
  tramoMax = Math.max(tramoMax, tramo);

  const fricciones = structuredClone(ses.fricciones);
  const retrabajo = { archivos: ses.retrabajo.archivos.slice(), ordenes: ses.retrabajo.ordenes.slice() };
  retrabajo.archivos.sort((a, b) => b.veces - a.veces); retrabajo.ordenes.sort((a, b) => b.fallos - a.fallos);
  if (retrabajo.archivos.length || retrabajo.ordenes.length) {
    fricciones.retrabajo = { total: retrabajo.archivos.length + retrabajo.ordenes.length, desglose: {} };
    if (retrabajo.archivos.length) fricciones.retrabajo.desglose[`mismo archivo escrito ${UMBRAL_REESCRITURA} veces o más`] = retrabajo.archivos.length;
    if (retrabajo.ordenes.length) fricciones.retrabajo.desglose[`misma orden fallando ${UMBRAL_ORDEN_FALLIDA} veces o más`] = retrabajo.ordenes.length;
  }

  const porModelo = {};
  for (const origen of [ses.tokensPrincipal, ses.tokensAgentes]) for (const [mod, t] of Object.entries(origen)) sumarTokens((porModelo[mod] ??= tokensVacios()), t);
  const tokens = tokensVacios(); for (const t of Object.values(porModelo)) sumarTokens(tokens, t);
  const deAgentes = tokensVacios(); for (const t of Object.values(ses.tokensAgentes)) sumarTokens(deAgentes, t);

  return {
    id: ses.id, idCorto: String(ses.id).slice(0, 8), carpeta: ses.carpeta,
    inicio: ev.length ? new Date(ev[0]).toISOString() : null,
    fin: ev.length ? new Date(ev.at(-1)).toISOString() : null,
    duracionMs: ev.length ? ev.at(-1) - ev[0] : 0, activoMs: activo, tramoAutonomoMs: tramoMax,
    fraccionEnRepo: ses.lineas ? ses.lineasEnRepo / ses.lineas : 0,
    turnosHumanos: ses.turnosHumanos, mensajesAsistente: ses.mensajesAsistente,
    modelos: Object.keys(porModelo).sort(), tokensPorModelo: porModelo, tokens, total: totalDe(tokens), totalAgentes: totalDe(deAgentes),
    herramientas: ses.herramientas, llamadas: ses.llamadas, herramientasDistintas: Object.keys(ses.herramientas).length,
    agentesLanzados: ses.agentesLanzados, agentesConTranscrito: ses.agentesConTranscrito, tiposAgente: ses.tiposAgente, encargos: ses.encargos,
    menciones: ses.menciones, mencionesSinRepo: ses.mencionesSinRepo,
    shas: [...ses.shas], shasDeMerge: [...ses.shasDeMerge].filter((x) => !ses.shas.has(x)), escriturasGh: ses.escriturasGh,
    fricciones, retrabajo, secuencia: ses.secuencia, patrones: ses.patrones,
    compactaciones: ses.compactaciones, sinDesgloseCache: ses.sinDesgloseCache,
    enteraEnRango: ses.lineasFueraDeRango === 0, anotadoPorCliente: ses.anotadoPorCliente,
  };
}

// ─────────────────────────────────────────────────────────────── disco

/** Carpetas de `~/.claude/projects` de este repositorio: la de su ruta y las que empiezan igual. */
export function descubrirCarpetas(raizRepo, base = join(homedir(), '.claude', 'projects')) {
  if (!existsSync(base)) return [];
  const slug = String(raizRepo).replace(/[^A-Za-z0-9]/g, '-').toLowerCase();
  return readdirSync(base, { withFileTypes: true })
    .filter((e) => e.isDirectory() && (e.name.toLowerCase() === slug || e.name.toLowerCase().startsWith(`${slug}-`)))
    .map((e) => join(base, e.name)).sort();
}

function* agentesDe(dir) {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const ruta = join(dir, e.name);
    if (e.isDirectory()) yield* agentesDe(ruta);
    else if (/^agent-.*\.jsonl$/.test(e.name)) yield ruta;
  }
}

async function leerFichero(ruta, ses, fich, ctx, cuenta) {
  const rl = createInterface({ input: createReadStream(ruta, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const linea of rl) {
    if (!linea) continue;
    cuenta.lineas += 1;
    let o;
    try { o = JSON.parse(linea); } catch { cuenta.ilegibles += 1; continue; } // la última línea de un fichero que se está escribiendo
    procesarLinea(ses, fich, o, ctx);
  }
  cerrarFichero(ses, fich, ctx);
}

/**
 * Lee las sesiones con actividad en el rango. Devuelve los resúmenes y cuánto
 * se leyó. Una sesión que nunca trabajó dentro del repositorio se cuenta
 * aparte (`ajenas`) y no entra en el informe.
 */
export async function leerSesiones({ carpetas, desde, hasta, raices }) {
  const ctx = { desde, hasta, raices, vistos: new Set() };
  const cuenta = { carpetas: [], ficheros: 0, saltados: 0, lineas: 0, ilegibles: 0, bytes: 0 };
  const sesiones = [], ajenas = { sesiones: 0, tokens: 0 };
  for (const carpeta of carpetas) {
    if (!existsSync(carpeta)) { cuenta.carpetas.push({ carpeta: basename(carpeta), existe: false }); continue; }
    cuenta.carpetas.push({ carpeta: basename(carpeta), existe: true });
    const ids = new Set();
    for (const e of readdirSync(carpeta, { withFileTypes: true })) {
      if (e.isFile() && e.name.endsWith('.jsonl')) ids.add(e.name.slice(0, -6));
      else if (e.isDirectory() && existsSync(join(carpeta, e.name, 'subagents'))) ids.add(e.name);
    }
    for (const id of [...ids].sort()) {
      const ses = nuevaSesion(id, basename(carpeta));
      const principal = join(carpeta, `${id}.jsonl`);
      const ficheros = [];
      if (existsSync(principal)) ficheros.push({ ruta: principal, esAgente: false });
      for (const ruta of agentesDe(join(carpeta, id, 'subagents'))) ficheros.push({ ruta, esAgente: true });
      for (const f of ficheros) {
        const st = statSync(f.ruta);
        if (st.mtimeMs < desde) { cuenta.saltados += 1; continue; } // nada posterior al inicio del rango
        cuenta.ficheros += 1; cuenta.bytes += st.size;
        const antes = ses.lineas;
        await leerFichero(f.ruta, ses, nuevoFichero({ esAgente: f.esAgente }), ctx, cuenta);
        if (f.esAgente && ses.lineas > antes) {
          ses.agentesConTranscrito += 1;
          const meta = f.ruta.replace(/\.jsonl$/, '.meta.json');
          let tipo = 'sin tipo';
          try { const t = JSON.parse(readFileSync(meta, 'utf8')).agentType; if (/^[\w:.-]{1,40}$/.test(String(t ?? ''))) tipo = t; } catch { /* sin meta */ }
          contar(ses.tiposAgente, tipo);
        }
      }
      if (!ses.lineas) continue;
      const r = resumirSesion(ses);
      if (ses.lineasEnRepo === 0) { ajenas.sesiones += 1; ajenas.tokens += r.total; continue; }
      sesiones.push(r);
    }
  }
  sesiones.sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)));
  return { sesiones, ajenas, cuenta };
}
