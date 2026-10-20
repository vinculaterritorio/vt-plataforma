#!/usr/bin/env node
/**
 * El LEDGER sólo se añade, y las decisiones del dueño no desaparecen (#381).
 *
 * El 13-10 la mezcla del PR #354 se resolvió tomando entero el lado del PR:
 * `gobernanza/LEDGER.md` perdió L-206 a L-213 y `DECISIONES_DUENO_2026-10-13.md`
 * perdió D-13.1 a D-13.8. Nada lo detuvo; los restauró L-215 a mano.
 *
 * Contra qué se compara. Contra `origin/main` a secas, una rama que sólo va
 * atrasada daría rojo sin haber borrado nada. Contra la base de la rama, la
 * mezcla de #354 daría verde. Se compara contra la BASE COMÚN de lo que hay
 * (HEAD, y MERGE_HEAD si hay una mezcla a medias) con `origin/main`: una rama
 * atrasada conserva su base entera, y una mezcla que trajo `origin/main` tiene
 * a `origin/main` por base común, así que lo que borre de ahí sale. Lo que se
 * mira es el árbol de trabajo, para atraparlo antes de confirmar.
 *
 * Qué cuenta como borrar:
 *   · LEDGER: un asiento `**L-###**` de la base (la cabecera y su párrafo, hasta
 *     la primera línea en blanco) que no está, con el mismo texto y bajo el
 *     mismo número, en el resultado. Los números repetidos de la historia
 *     (L-039, L-040…) se comparan como multiconjunto.
 *   · Decisiones: un identificador `D-n` o `D-n.n` que la base nombraba en un
 *     `gobernanza/DECISIONES_DUENO_*.md` y el resultado ya no nombra.
 * Renumerar un asiento propio aún no mezclado no es borrar: no está en la base.
 *
 * Salida: 0 sólo añade · 1 borra o cambia (dice cuáles) · 2 NO MEDIDO (no hay
 * `origin/main` o no se pudo calcular la base): nunca verde sin comparar.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ_REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
export const LEDGER = 'gobernanza/LEDGER.md';
const DECISIONES = /^gobernanza\/DECISIONES_DUENO_[^/]*\.md$/;
const ID_DECISION = /\bD-\d+(?:\.\d+)*\b/g;

/** Puro: los asientos de un LEDGER, como [{ id, texto }] en orden. */
export function asientos(texto) {
  const out = [];
  let actual = null;
  for (const linea of texto.replace(/\r\n/g, '\n').split('\n')) {
    const m = /^\*\*(L-\d+)\*\*/.exec(linea);
    if (m) {
      if (actual) out.push(actual);
      actual = { id: m[1], lineas: [linea.trimEnd()] };
    } else if (actual) {
      if (linea.trim() === '') {
        out.push(actual);
        actual = null;
      } else actual.lineas.push(linea.trimEnd());
    }
  }
  if (actual) out.push(actual);
  return out.map(({ id, lineas }) => ({ id, texto: lineas.join('\n') }));
}

/** Puro: qué asientos de la base faltan o cambiaron en el resultado. */
export function compararLedger(base, resultado) {
  const quedan = new Map();
  for (const a of asientos(resultado)) quedan.set(`${a.id}\0${a.texto}`, (quedan.get(`${a.id}\0${a.texto}`) ?? 0) + 1);
  const idsResultado = new Set(asientos(resultado).map((a) => a.id));
  const deBase = asientos(base);
  const faltan = [];
  for (const a of deBase) {
    const clave = `${a.id}\0${a.texto}`;
    const n = quedan.get(clave) ?? 0;
    if (n > 0) quedan.set(clave, n - 1);
    else faltan.push({ id: a.id, como: idsResultado.has(a.id) ? 'cambió' : 'falta' });
  }
  return { comparados: deBase.length, faltan };
}

/** Puro: los identificadores de decisión que nombra un texto. */
export function decisiones(texto) {
  return new Set(texto.match(ID_DECISION) ?? []);
}

/** Puro: qué decisiones de la base ya no nombra el resultado (null = el fichero ya no existe). */
export function compararDecisiones(base, resultado) {
  const enBase = decisiones(base);
  if (resultado === null) return { comparadas: enBase.size, faltan: [...enBase].sort() , fichero: 'borrado' };
  const enResultado = decisiones(resultado);
  return { comparadas: enBase.size, faltan: [...enBase].filter((d) => !enResultado.has(d)).sort() };
}

function git(raiz, args) {
  return execFileSync('git', ['-C', raiz, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trimEnd();
}

/** Las bases contra las que se compara: base común de HEAD (y MERGE_HEAD) con origin/main. */
export function bases(raiz = RAIZ_REPO, remoto = 'origin/main') {
  try {
    git(raiz, ['rev-parse', '--verify', '--quiet', `refs/remotes/${remoto}`]);
  } catch {
    return { error: `no existe ${remoto} en este clon` };
  }
  const puntas = ['HEAD'];
  try {
    git(raiz, ['rev-parse', '--verify', '--quiet', 'MERGE_HEAD']);
    puntas.push('MERGE_HEAD');
  } catch {
    /* sin mezcla a medias */
  }
  const out = new Set();
  for (const p of puntas) {
    try {
      out.add(git(raiz, ['merge-base', p, `refs/remotes/${remoto}`]));
    } catch {
      return { error: `${p} no comparte historia con ${remoto}` };
    }
  }
  return { shas: [...out] };
}

export function medir(raiz = RAIZ_REPO, remoto = 'origin/main') {
  const b = bases(raiz, remoto);
  if (b.error) return { codigo: 2, lineas: [`NO MEDIDO: ${b.error}; sin base no se sabe si se borró algo`] };
  const lineas = [];
  let fallos = 0;
  let asientosComparados = 0;
  let decisionesComparadas = 0;
  let ficheros = 0;
  const leerResultado = (ruta) => (existsSync(join(raiz, ruta)) ? readFileSync(join(raiz, ruta), 'utf8') : null);
  for (const sha of b.shas) {
    const corto = sha.slice(0, 8);
    let ledgerBase = null;
    try {
      ledgerBase = git(raiz, ['show', `${sha}:${LEDGER}`]);
    } catch {
      /* la base no tenía LEDGER */
    }
    if (ledgerBase !== null) {
      const resultado = leerResultado(LEDGER) ?? '';
      const r = compararLedger(ledgerBase, resultado);
      asientosComparados += r.comparados;
      if (r.faltan.length) {
        fallos += r.faltan.length;
        const nombres = r.faltan.map((f) => `${f.id} (${f.como})`);
        lineas.push(`✗ ${LEDGER}: ${r.faltan.length} asiento(s) de la base ${corto} no están igual: ${nombres.slice(0, 12).join(', ')}${nombres.length > 12 ? ` y ${nombres.length - 12} más` : ''}`);
      }
    }
    const enBase = git(raiz, ['ls-tree', '-r', '--name-only', sha, 'gobernanza/']).split('\n').filter((f) => DECISIONES.test(f));
    for (const f of enBase) {
      ficheros += 1;
      const r = compararDecisiones(git(raiz, ['show', `${sha}:${f}`]), leerResultado(f));
      decisionesComparadas += r.comparadas;
      if (r.faltan.length) {
        fallos += r.faltan.length;
        lineas.push(`✗ ${f}${r.fichero ? ' (borrado)' : ''}: ya no nombra ${r.faltan.join(', ')}, que la base ${corto} sí nombraba`);
      }
    }
  }
  const base = b.shas.map((s) => s.slice(0, 8)).join(' y ');
  lineas.push(`${fallos ? '✗' : '✓'} comparados ${asientosComparados} asiento(s) del LEDGER y ${decisionesComparadas} decisión(es) en ${ficheros} fichero(s) contra la base común con ${remoto} (${base})${fallos ? `: ${fallos} borrado(s) o cambiado(s)` : ': sólo se añade'}`);
  return { codigo: fallos ? 1 : 0, lineas };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const r = medir();
  for (const l of r.lineas) console.log(l);
  process.exit(r.codigo);
}
