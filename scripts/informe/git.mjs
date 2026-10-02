/**
 * Lo que el informe mide desde `git`: commits del rango, rutas tocadas, issues
 * citados y qué está en la rama local y no en su remoto.
 *
 * El rango se filtra por fecha de COMMIT (la que usa `--since/--until`), en la
 * zona horaria del equipo. No se hace `git fetch`: «sin empujar» es contra el
 * `origin/<rama>` que el equipo conoce desde la última vez que habló con el
 * remoto, y así se rotula.
 */
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';

export const TIPOS = {
  producto: 'Código de producto',
  pruebas: 'Pruebas',
  migraciones: 'Migraciones',
  documentacion: 'Documentación y gobernanza',
  operaciones: 'Operaciones y entorno',
  otros: 'Otros',
};

/** Tipo de entregable de una ruta. El orden importa: una prueba dentro de `apps/` es prueba, no producto. */
export function clasificarRuta(ruta) {
  const r = String(ruta).replace(/\\/g, '/');
  if (/^db\/migrations\//.test(r)) return 'migraciones';
  if (/(^|\/)(pruebas|__tests__|tests?|e2e|fixtures|__snapshots__)\//.test(r) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(r) || /^db\/tests\//.test(r)) return 'pruebas';
  // La configuración del arnés (agentes, skills, reglas) es entorno aunque esté escrita en Markdown.
  if (/^(\.claude|\.cursor|\.github|\.githooks|\.vscode)\//.test(r)) return 'operaciones';
  if (/^(docs|gobernanza|specs|definicion|data|reports|security)\//.test(r) || /\.(md|mdx|docx)$/i.test(r) || /^(CODEOWNERS)$/.test(r)) return 'documentacion';
  if (/^(scripts|infra|postgres-init)\//.test(r)
    || /(^|\/)(Dockerfile[^/]*|docker-compose[^/]*\.ya?ml|\.dockerignore|\.gitignore|\.gitattributes|\.npmrc)$/.test(r)
    || /^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|turbo\.json|vercel\.json|railway\.json|tsconfig\.base\.json|eslint\.config\.base\.js)$/.test(r)
    || /^[^/]+\.(sh|ps1)$/.test(r)) return 'operaciones';
  if (/^(apps|packages|db)\//.test(r)) return 'producto';
  return 'otros';
}

const issuesDe = (texto) => [...new Set([...String(texto).matchAll(/(?<![\w&/-])#(\d{1,5})\b/g)].map((m) => Number(m[1])))];

/** Parsea la salida de `git log --format=%x1e%H%x1f%P%x1f%cI%x1f%s%x1f%b%x1f --numstat`. */
export function parsearLog(texto) {
  const commits = [];
  for (const bloque of String(texto).split('\x1e')) {
    if (!bloque.trim()) continue;
    const [sha, padres, fecha, asunto, cuerpo, resto = ''] = bloque.split('\x1f');
    const archivos = [];
    for (const linea of resto.split(/\r?\n/)) {
      const m = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(linea);
      if (!m) continue;
      archivos.push({ ruta: m[3], mas: m[1] === '-' ? 0 : Number(m[1]), menos: m[2] === '-' ? 0 : Number(m[2]), tipo: clasificarRuta(m[3]) });
    }
    commits.push({
      sha: sha.trim(), merge: padres.trim().split(/\s+/).filter(Boolean).length > 1, fecha: fecha.trim(),
      asunto: asunto.trim(), issues: issuesDe(`${asunto}\n${cuerpo}`), archivos,
    });
  }
  return commits;
}

const git = (raiz, args) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: raiz, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });

/** Raíces en disco del repositorio: el árbol principal y cada worktree. */
export function raicesDelRepo(raiz) {
  const raices = new Set();
  try { raices.add(dirname(resolve(raiz, git(raiz, ['rev-parse', '--git-common-dir']).trim()))); } catch { /* no es un repositorio */ }
  try { for (const m of git(raiz, ['worktree', 'list', '--porcelain']).matchAll(/^worktree (.+)$/gm)) raices.add(m[1].trim()); } catch { /* idem */ }
  return [...raices];
}

/**
 * Lee git. Devuelve `{ rama, remoto, commits, sinEmpujar, error }`; cada commit
 * lleva `enRama` (alcanzable desde la rama) y `sinEmpujar`.
 */
export function leerGit({ raiz, desde, hasta, rama = 'main' }) {
  try {
    const rango = [`--since=${new Date(desde).toISOString()}`, `--until=${new Date(hasta).toISOString()}`];
    const commits = parsearLog(git(raiz, ['log', '--all', '--no-renames', '--numstat', '--format=%x1e%H%x1f%P%x1f%cI%x1f%s%x1f%b%x1f', ...rango]));
    const enRama = new Set(git(raiz, ['log', rama, '--format=%H', ...rango]).split(/\s+/).filter(Boolean));
    const remoto = `origin/${rama}`;
    let pendientes = null;
    try { pendientes = new Set(git(raiz, ['rev-list', `${remoto}..${rama}`]).split(/\s+/).filter(Boolean)); } catch { /* sin remoto conocido */ }
    for (const c of commits) { c.enRama = enRama.has(c.sha); c.sinEmpujar = pendientes ? pendientes.has(c.sha) : null; }
    // Los que están sin empujar pero se hicieron ANTES del rango también cuentan para «arreglo en main sin empujar».
    let anteriores = [];
    if (pendientes?.size) {
      const vistos = new Set(commits.map((c) => c.sha));
      anteriores = parsearLog(git(raiz, ['log', `${remoto}..${rama}`, '--no-renames', '--numstat', '--format=%x1e%H%x1f%P%x1f%cI%x1f%s%x1f%b%x1f']))
        .filter((c) => !vistos.has(c.sha)).map((c) => ({ ...c, enRama: true, sinEmpujar: true, fueraDeRango: true }));
    }
    return { rama, remoto, commits, pendientesFueraDeRango: anteriores, sinEmpujar: pendientes ? pendientes.size : null, error: null };
  } catch (err) {
    return { rama, remoto: `origin/${rama}`, commits: [], pendientesFueraDeRango: [], sinEmpujar: null, error: String(err?.message ?? err).split('\n')[0].slice(0, 200) };
  }
}
