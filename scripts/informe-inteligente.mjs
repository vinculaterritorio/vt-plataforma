#!/usr/bin/env node
/**
 * Informe inteligente de avance: el reporte del proyecto sale del tablero, de
 * git y de las sesiones, no de mensajes sueltos de chat.
 *
 * ───────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * El avance se contaba en el chat, y un mensaje de chat no se puede rastrear:
 * no dice de dónde sale cada cifra ni qué quedó sin medir. Este guion arma el
 * mismo reporte con la forma de los «smart reports» —frentes, entregables,
 * coste, resultado por tarea, fricciones, ineficiencias, patrones, sesiones
 * caras, trabajo autónomo y tablero— desde tres fuentes reales:
 *
 *   GitHub   Project 1 e issues de vt-plataforma, SIEMPRE por scripts/gh-vt.sh
 *   git      commits del rango, rutas tocadas, issues citados, sin empujar
 *   sesiones transcritos locales de Claude Code (~/.claude/projects/…)
 *
 * Cada cifra se puede rastrear en «Cómo se midió». Si una fuente falla, el
 * informe sale igual con esa parte rotulada NO MEDIDO; el guion sólo termina
 * distinto de 0 si no pudo medir NADA (o si se le llamó mal).
 *
 * Privacidad: el informe no copia texto de las conversaciones. Ver
 * `scripts/informe/transcritos.mjs` y `docs/operaciones/INFORME-INTELIGENTE.md`.
 *
 * Uso: node scripts/informe-inteligente.mjs --help     (pnpm informe -- --help)
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leerSesiones, descubrirCarpetas } from './informe/transcritos.mjs';
import { leerGit, raicesDelRepo, clasificarRuta } from './informe/git.mjs';
import { ghVt, traerTablero, traerIssues, normalizarIssues, normalizarTablero, REPO, DUENO, PROYECTO } from './informe/github.mjs';
import { construirInforme, resolverRango, TOPE_DIAS, DIAS_POR_DEFECTO } from './informe/agregar.mjs';
import { aMarkdown } from './informe/salida-md.mjs';
import { aHtml } from './informe/salida-html.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FORMATOS = ['md', 'html', 'json'];
/** Tope de un comentario de GitHub. */
export const TOPE_COMENTARIO = 65_536;

export const AYUDA = `Informe inteligente de avance (Project 1 + git + sesiones de Claude Code)

Uso:  pnpm informe -- [opciones]
      node scripts/informe-inteligente.mjs [opciones]

Rango
  --desde AAAA-MM-DD     primer día (por defecto, ${DIAS_POR_DEFECTO} días hasta --hasta)
  --hasta AAAA-MM-DD     último día, completo (por defecto, hoy). Tope: ${TOPE_DIAS} días.

Salida
  --formato md|html|json  uno o varios separados por coma (por defecto, md)
  --salida <ruta>         fichero (un formato) o carpeta (varios). Por defecto,
                          .informes/informe-<desde>_<hasta>.<ext> en la raíz.

Fuentes
  --transcritos <dir>     carpeta de transcritos; se repite. Por defecto, las de
                          ~/.claude/projects que corresponden a este repositorio.
  --tablero <fich.json>   captura de «gh project item-list … --format json»
  --issues <fich.json>    captura de los issues (la que escribe --guardar-captura,
                          o «gh issue list --json number,title,state,labels,…»)
  --guardar-captura <dir> guarda tablero.json e issues.json tal como se leyeron
  --gh-vt <ruta>          el envoltorio de gh (por defecto, scripts/gh-vt.sh)
  --rama <nombre>         rama que se mide en git (por defecto, main)
  --precios <fich.json>   tabla de precios (por defecto, scripts/informe/precios.json)
  --commits <fich.json>   captura de commits en lugar de leer git (para pruebas)
  --raiz-repo <dir>       raíz en disco del repositorio; se repite (para pruebas)

Publicar
  --publicar <N>          publica el Markdown como comentario del issue N, por
                          scripts/gh-vt.sh. Cada «#N» del informe deja una
                          referencia cruzada en ese issue: es deliberado.
  --simular               con --publicar: imprime la orden y el cuerpo, no publica.

  Las «status updates» del Project se pueden crear por la API (comprobado por
  introspección el 02-10-2026: existe la mutación createProjectV2StatusUpdate,
  con projectId, body, status ∈ INACTIVE|ON_TRACK|AT_RISK|OFF_TRACK|COMPLETE,
  startDate y targetDate). Este guion NO la ejecuta. Sería:

    bash scripts/gh-vt.sh project view ${PROYECTO} --owner ${DUENO} --format json --jq .id
    bash scripts/gh-vt.sh api graphql \\
      -f query='mutation($p:ID!,$b:String!){createProjectV2StatusUpdate(
        input:{projectId:$p,body:$b,status:ON_TRACK}){statusUpdate{id}}}' \\
      -f p=<id del Project> -F b=@.informes/informe-<desde>_<hasta>.md

Código de salida: 0 si se midió algo; 1 si no se pudo medir nada; 2 si las
opciones están mal.`;

export function leerOpciones(argv) {
  const o = { formatos: null, transcritos: [], raices: [], simular: false, ayuda: false };
  const conValor = { '--desde': 'desde', '--hasta': 'hasta', '--salida': 'salida', '--tablero': 'tablero', '--issues': 'issues', '--guardar-captura': 'guardar',
    '--gh-vt': 'ghVt', '--rama': 'rama', '--precios': 'precios', '--commits': 'commits', '--publicar': 'publicar', '--formato': 'formato' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') continue;
    if (a === '--help' || a === '-h') { o.ayuda = true; continue; }
    if (a === '--simular') { o.simular = true; continue; }
    const [clave, pegado] = a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a, undefined];
    const valor = () => { const v = pegado ?? argv[++i]; if (v === undefined || v === '') throw new Error(`${clave}: falta el valor`); return v; };
    if (clave === '--transcritos') o.transcritos.push(valor());
    else if (clave === '--raiz-repo') o.raices.push(valor());
    else if (conValor[clave]) o[conValor[clave]] = valor();
    else throw new Error(`opción desconocida: ${a}`);
  }
  o.formatos = [...new Set(String(o.formato ?? 'md').split(',').map((f) => f.trim()).filter(Boolean))];
  for (const f of o.formatos) if (!FORMATOS.includes(f)) throw new Error(`--formato: «${f}» no es md, html ni json`);
  if (o.publicar !== undefined) {
    if (!/^\d{1,6}$/.test(o.publicar)) throw new Error(`--publicar: se espera el número del issue y llegó «${o.publicar}»`);
    if (!o.formatos.includes('md')) o.formatos.unshift('md');
  }
  if (o.simular && o.publicar === undefined) throw new Error('--simular sólo tiene sentido con --publicar <N>');
  return o;
}

const primeraLinea = (err) => String(err?.stderr || err?.message || err).split(/\r?\n/).find((l) => l.trim())?.trim().slice(0, 200) ?? 'error';
/** Lee un JSON aunque traiga la marca de orden de bytes que PowerShell pone al redirigir. */
const leerJson = (ruta) => { const t = readFileSync(ruta, 'utf8'); return JSON.parse(t.charCodeAt(0) === 0xfeff ? t.slice(1) : t); };

/** El envoltorio de gh: el de este árbol o, si aquí no hay `.env` (un worktree), el del árbol principal. */
function ghVtPorDefecto(raices) {
  for (const r of [RAIZ, ...raices]) if (existsSync(join(r, '.env')) && existsSync(join(r, 'scripts', 'gh-vt.sh'))) return join(r, 'scripts', 'gh-vt.sh');
  return join(RAIZ, 'scripts', 'gh-vt.sh');
}

async function leerGithub(o, raices, correr) {
  const gh = { issues: null, tablero: null, errores: {}, origen: {}, crudo: {} };
  const envoltorio = (o.ghVt ?? ghVtPorDefecto(raices)).replace(/\\/g, '/');
  try {
    gh.crudo.tablero = o.tablero ? leerJson(o.tablero) : await traerTablero(envoltorio, correr);
    gh.tablero = normalizarTablero(gh.crudo.tablero); gh.origen.tablero = o.tablero ? 'captura' : 'red';
    if (!Array.isArray(gh.crudo.tablero?.items)) throw new Error('la lista del Project no trae «items»');
  } catch (err) { gh.tablero = null; gh.errores.tablero = primeraLinea(err); }
  try {
    gh.crudo.issues = o.issues ? leerJson(o.issues) : await traerIssues(envoltorio, correr);
    gh.issues = normalizarIssues(gh.crudo.issues); gh.origen.issues = o.issues ? 'captura' : 'red';
    if (!gh.issues.length) throw new Error('la consulta no devolvió issues');
  } catch (err) { gh.issues = null; gh.errores.issues = primeraLinea(err); }
  return gh;
}

function leerCommitsDeCaptura(ruta) {
  const c = leerJson(ruta);
  const normal = (x) => ({ merge: false, enRama: true, sinEmpujar: false, ...x,
    issues: x.issues ?? [...new Set([...String(x.asunto ?? '').matchAll(/#(\d{1,5})\b/g)].map((m) => Number(m[1])))],
    archivos: (x.archivos ?? []).map((a) => ({ mas: 0, menos: 0, ...a, tipo: clasificarRuta(a.ruta) })) });
  return { rama: c.rama ?? 'main', remoto: c.remoto ?? `origin/${c.rama ?? 'main'}`, commits: (c.commits ?? []).map(normal),
    pendientesFueraDeRango: (c.pendientesFueraDeRango ?? []).map((x) => normal({ ...x, sinEmpujar: true, fueraDeRango: true })),
    sinEmpujar: c.sinEmpujar ?? null, error: null };
}

/**
 * Corre el informe. Devuelve el código de salida. `entorno` existe para probar:
 * `decir` (stdout), `avisar` (stderr), `correrGh` (sustituto de gh-vt.sh), `hoy`.
 */
export async function ejecutar(argv, entorno = {}) {
  const decir = entorno.decir ?? ((t) => console.log(t));
  const avisar = entorno.avisar ?? ((t) => console.error(t));
  let o, rango;
  try { o = leerOpciones(argv); if (o.ayuda) { decir(AYUDA); return 0; } rango = resolverRango({ desde: o.desde, hasta: o.hasta, hoy: entorno.hoy }); } catch (err) { avisar(`informe: ${err.message}\n\nVer --help.`); return 2; }

  const raices = o.raices.length ? o.raices : raicesDelRepo(RAIZ);
  const principal = raices[0] ?? RAIZ;

  // sesiones
  let transcritos;
  try {
    const carpetas = o.transcritos.length ? o.transcritos.map((c) => resolve(c)) : descubrirCarpetas(principal);
    if (!carpetas.some((c) => existsSync(c))) throw new Error(carpetas.length ? 'ninguna de las carpetas de transcritos existe' : 'no hay carpetas de transcritos de este repositorio en ~/.claude/projects');
    transcritos = await leerSesiones({ carpetas, desde: rango.desdeMs, hasta: rango.hastaMs, raices });
  } catch (err) { transcritos = { error: primeraLinea(err) }; }

  // git
  let git;
  try { git = o.commits ? leerCommitsDeCaptura(o.commits) : leerGit({ raiz: RAIZ, desde: rango.desdeMs, hasta: rango.hastaMs, rama: o.rama ?? 'main' }); } catch (err) { git = { error: primeraLinea(err), commits: [] }; }

  // GitHub
  const github = await leerGithub(o, raices, entorno.correrGh ?? ghVt);
  if (o.guardar) {
    mkdirSync(o.guardar, { recursive: true });
    if (github.crudo.tablero && github.tablero) writeFileSync(join(o.guardar, 'tablero.json'), JSON.stringify(github.crudo.tablero));
    if (github.issues) writeFileSync(join(o.guardar, 'issues.json'), JSON.stringify(github.issues)); // ya normalizados: sin cuerpos ni comentarios
  }

  let precios = null;
  try { precios = leerJson(o.precios ?? join(RAIZ, 'scripts', 'informe', 'precios.json')); } catch (err) { if (o.precios) { avisar(`informe: --precios: ${primeraLinea(err)}`); return 2; } }

  const informe = construirInforme({ rango, transcritos, git, github, precios, generado: (entorno.hoy ?? new Date()).toISOString() });

  // escribir
  const textos = { md: () => aMarkdown(informe), html: () => aHtml(informe), json: () => `${JSON.stringify(informe, null, 2)}\n` };
  const nombre = (f) => `informe-${rango.desde}_${rango.hasta}.${f}`;
  const esFichero = o.salida && o.formatos.length === 1 && extname(o.salida).toLowerCase() === `.${o.formatos[0]}`;
  const carpeta = esFichero ? dirname(resolve(o.salida)) : resolve(o.salida ?? join(RAIZ, '.informes'));
  mkdirSync(carpeta, { recursive: true });
  const escritos = {};
  for (const f of o.formatos) {
    const ruta = esFichero ? resolve(o.salida) : join(carpeta, nombre(f));
    writeFileSync(ruta, textos[f]());
    escritos[f] = ruta; decir(`informe: ${f} → ${ruta}`);
  }
  for (const x of informe.comoSeMidio.noMedido) avisar(`informe: NO MEDIDO · ${x.que}: ${x.motivo}`);
  decir(''); decir('Resumen'); for (const l of informe.resumen) decir(`- ${l}`);

  const medido = informe.medido;
  const algo = medido.transcritos || medido.git || medido.issues || medido.tablero;
  if (!algo) { avisar('informe: ninguna de las tres fuentes se pudo medir.'); return 1; }

  if (o.publicar !== undefined) {
    const cuerpo = readFileSync(escritos.md, 'utf8');
    if (cuerpo.length > TOPE_COMENTARIO) { avisar(`informe: el Markdown mide ${cuerpo.length} caracteres y un comentario admite ${TOPE_COMENTARIO}. Acorta el rango.`); return 2; }
    const args = ['issue', 'comment', o.publicar, '--repo', REPO, '--body-file', escritos.md.replace(/\\/g, '/')];
    if (o.simular) {
      decir(''); decir(`SIMULACIÓN · no se publica nada. Se ejecutaría:`); decir(`  bash scripts/gh-vt.sh ${args.join(' ')}`);
      decir(`Cuerpo (${cuerpo.length} caracteres):`); decir(cuerpo);
      return 0;
    }
    try { const url = await (entorno.correrGh ?? ghVt)((o.ghVt ?? ghVtPorDefecto(raices)).replace(/\\/g, '/'), args); decir(`informe: publicado en el issue #${o.publicar} ${String(url).trim()}`); } catch (err) { avisar(`informe: no se pudo publicar: ${primeraLinea(err)}`); return 1; }
  }
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = await ejecutar(process.argv.slice(2));
}
