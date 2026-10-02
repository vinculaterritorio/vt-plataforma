/**
 * GitHub para el informe: el Project y los issues, SIEMPRE por `scripts/gh-vt.sh`
 * (LEARN-049: la credencial del dueño, con la identidad comprobada), o desde una
 * captura guardada (`--tablero`, `--issues`) para trabajar sin red.
 *
 * ───────────────────────────────────── CÓMO SE EXPRESA ÉPICA → HIJOS (medido)
 *
 * Medido el 02-10-2026 sobre los 188 issues de `vt-plataforma`:
 *
 *   sub-issues nativos de GitHub (`parent` en GraphQL) …… 47 hijos, en #304…#308
 *   casillas `- [ ] #N` en el cuerpo de la épica ……………… 39 hijos, las mismas épicas
 *   «Épica: #N» escrito en el cuerpo del hijo ……………………… 1 caso
 *
 * La relación nativa es la fuente: es la que GitHub mantiene y la más completa
 * (las casillas se quedaron atrás en 8 hijos). Las casillas sólo se usan para un
 * hijo que no tenga `parent`, y el informe dice cuántos salieron de cada vía.
 * Las épicas antiguas (#3…#7) no tienen hijos por ninguna de las dos.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const REPO = 'vinculaterritorio/vt-plataforma';
export const DUENO = 'vinculaterritorio';
export const PROYECTO = 1;
export const ETIQUETAS_DUENO = ['decision-humana', 'bloqueada', 'blocked', 'human-decision'];
export const ETIQUETA_EPICA = 'type:epic';

const ejecutar = promisify(execFile);

/** true si algún texto trae un bloque «## Evidencia» con contenido (misma regla que `check-cierres.mjs`). */
export function tieneEvidencia(textos) {
  for (const texto of textos) {
    const lineas = String(texto ?? '').replace(/\r\n/g, '\n').split('\n');
    for (let i = 0; i < lineas.length; i++) {
      if (!/^#{2,3}\s+Evidencia\b/i.test(lineas[i].trim())) continue;
      for (let j = i + 1; j < lineas.length; j++) {
        const l = lineas[j].trim();
        if (/^#{1,6}\s/.test(l)) break;
        if (l && !/^(-{3,}|\*{3,}|_{3,})$/.test(l)) return true;
      }
    }
  }
  return false;
}

const lista = (v) => (Array.isArray(v) ? v : Array.isArray(v?.nodes) ? v.nodes : []);

/**
 * Lleva un issue a la forma del informe, venga de GraphQL, de `gh issue list
 * --json` o de una captura ya normalizada. El cuerpo y los comentarios se leen
 * para dos booleanos (evidencia, casillas) y NO se conservan.
 */
export function normalizarIssue(i) {
  const etiquetas = lista(i.labels ?? i.etiquetas).map((l) => (typeof l === 'string' ? l : l?.name)).filter(Boolean);
  const comentarios = i.comments === undefined ? null : lista(i.comments).map((c) => c?.body);
  const cuerpo = i.body;
  const padre = i.padre ?? (typeof i.parent === 'number' ? i.parent : i.parent?.number) ?? null;
  const casillas = i.hijosEnCuerpo ?? (cuerpo === undefined ? [] : [...String(cuerpo ?? '').matchAll(/^\s*[-*] \[[ xX]\]\s[^\n]*?#(\d{1,5})\b/gm)].map((m) => Number(m[1])));
  let evidencia = i.evidencia, alcance = i.alcanceEvidencia;
  if (evidencia === undefined) {
    if (cuerpo === undefined && comentarios === null) { evidencia = null; alcance = 'sin datos'; }
    else { evidencia = tieneEvidencia([cuerpo, ...(comentarios ?? [])]); alcance = comentarios === null ? 'sólo el cuerpo' : 'cuerpo y comentarios'; }
  }
  return {
    numero: Number(i.number ?? i.numero), titulo: String(i.title ?? i.titulo ?? ''),
    abierta: String(i.state ?? i.estado ?? '').toUpperCase() === 'OPEN' || i.abierta === true,
    motivoCierre: i.stateReason ?? i.motivoCierre ?? null,
    creada: i.createdAt ?? i.creada ?? null, cerrada: i.closedAt ?? i.cerrada ?? null, actualizada: i.updatedAt ?? i.actualizada ?? null,
    etiquetas, padre, hijosEnCuerpo: casillas, evidencia, alcanceEvidencia: alcance ?? null,
  };
}

/** Acepta una lista de issues o las páginas crudas de GraphQL. */
export function normalizarIssues(crudo) {
  const paginas = Array.isArray(crudo) ? crudo : [crudo];
  const salida = new Map();
  for (const p of paginas) {
    const nodos = p?.data?.repository?.issues?.nodes ?? (p?.number !== undefined || p?.numero !== undefined ? [p] : p?.issues ?? null);
    for (const i of nodos ?? []) { const n = normalizarIssue(i); if (Number.isFinite(n.numero)) salida.set(n.numero, n); }
  }
  return [...salida.values()].sort((a, b) => a.numero - b.numero);
}

/** Los ítems del Project, en la forma que da `gh project item-list --format json`. */
export function normalizarTablero(crudo) {
  const items = (crudo?.items ?? []).map((i) => ({
    numero: i.content?.number ?? null, tipo: i.content?.type ?? null, titulo: String(i.title ?? i.content?.title ?? ''),
    status: i.status ?? null, estado: i.estado ?? null, etiquetas: Array.isArray(i.labels) ? i.labels : [],
  }));
  return { items, total: crudo?.totalCount ?? items.length, truncado: Number.isFinite(crudo?.totalCount) && crudo.totalCount > items.length };
}

/**
 * Resuelve épica → hijos. Devuelve `{ padreDe: Map(hijo → épica), epicas: [numero], vias }`.
 * Nativo primero; las casillas del cuerpo, sólo para quien no tiene `parent`.
 */
export function resolverEpicas(issues) {
  const porNumero = new Map(issues.map((i) => [i.numero, i]));
  const epicas = new Set(issues.filter((i) => i.etiquetas.includes(ETIQUETA_EPICA)).map((i) => i.numero));
  const padreDe = new Map();
  const vias = { nativa: 0, casillas: 0 };
  for (const i of issues) if (i.padre && porNumero.has(i.padre)) { padreDe.set(i.numero, i.padre); epicas.add(i.padre); vias.nativa += 1; }
  for (const e of issues) {
    if (!epicas.has(e.numero)) continue;
    for (const h of e.hijosEnCuerpo) if (h !== e.numero && porNumero.has(h) && !padreDe.has(h)) { padreDe.set(h, e.numero); vias.casillas += 1; }
  }
  return { padreDe, epicas: [...epicas].sort((a, b) => a - b), vias };
}

// ─────────────────────────────────────────────────────────────── red

/** Un bash de verdad también en Windows (misma búsqueda que `correr-bash.mjs`, #146). */
export function bashUtil() {
  if (process.platform !== 'win32') return 'bash';
  const malo = (r) => /\\(system32|windowsapps)\\/i.test(r);
  for (const r of [process.env.VT_BASH, process.env.SHELL, 'C:/Program Files/Git/bin/bash.exe', 'C:/Program Files/Git/usr/bin/bash.exe', 'C:/Program Files (x86)/Git/bin/bash.exe']) {
    if (r && !malo(r) && existsSync(r)) return r;
  }
  return 'bash';
}

/** Lanza `bash <gh-vt.sh> …`. Es el único camino a GitHub de este guion. */
export async function ghVt(ghVtRuta, args, { entrada } = {}) {
  const hijo = ejecutar(bashUtil(), [ghVtRuta, ...args], { timeout: 120_000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 * 1024, windowsHide: true });
  if (entrada !== undefined) { hijo.child.stdin.end(entrada); }
  const { stdout } = await hijo;
  return stdout;
}

const CONSULTA_ISSUES = `query($endCursor:String){repository(owner:"${DUENO}",name:"${REPO.split('/')[1]}"){issues(first:50,after:$endCursor,orderBy:{field:CREATED_AT,direction:ASC}){pageInfo{hasNextPage endCursor} nodes{number title state stateReason createdAt closedAt updatedAt body parent{number} labels(first:40){nodes{name}} comments(first:100){totalCount nodes{body}}}}}}`;

export async function traerTablero(ghVtRuta, correr = ghVt) {
  return JSON.parse(await correr(ghVtRuta, ['project', 'item-list', String(PROYECTO), '--owner', DUENO, '--limit', '500', '--format', 'json']));
}

export async function traerIssues(ghVtRuta, correr = ghVt) {
  const paginas = [];
  let cursor = null;
  for (let vuelta = 0; vuelta < 40; vuelta++) {
    const args = ['api', 'graphql', '-H', 'GraphQL-Features: sub_issues', '-f', `query=${CONSULTA_ISSUES}`];
    if (cursor) args.push('-f', `endCursor=${cursor}`);
    const pagina = JSON.parse(await correr(ghVtRuta, args));
    paginas.push(pagina);
    const info = pagina?.data?.repository?.issues?.pageInfo;
    if (!info?.hasNextPage) break;
    cursor = info.endCursor;
  }
  return paginas;
}

export const rutaGhVt = (raiz) => join(raiz, 'scripts', 'gh-vt.sh');
