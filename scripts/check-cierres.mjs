#!/usr/bin/env node
/**
 * #240 (D-2/D-3). Una issue cerrada no es evidencia.
 *
 * Lista las issues `readiness-v1` CERRADAS que no tienen un bloque `## Evidencia`
 * con contenido, ni en el cuerpo ni en ningún comentario. El acta del 27-09
 * encontró #71 y #67 cerradas sin haber eliminado la brecha: el tablero decía
 * «hecho» y el defecto seguía ahí.
 *
 * Tres estados (LEARN-042), también en el código de salida:
 *   0  ACREDITADO  todas las cerradas llevan evidencia
 *   1  FALLA       alguna cerrada sin evidencia (se listan)
 *   2  NO MEDIDO   no se pudo consultar GitHub; nunca se lee como verde
 *
 * Un encabezado `## Evidencia` vacío NO cuenta: el bloque tiene que traer al
 * menos una línea de contenido antes del siguiente encabezado.
 *
 * Uso: node scripts/check-cierres.mjs   (pnpm check:cierres; también dentro de pnpm vigilar)
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { entornoGh } from './gh-credencial.mjs';

export const REPO = 'vinculaterritorio/vt-plataforma';
export const ETIQUETA = 'readiness-v1';

/** true si algún texto trae un bloque «## Evidencia» (o ###) con al menos una línea de contenido. */
export function tieneEvidencia(textos) {
  for (const texto of textos) {
    const lineas = String(texto ?? '').replace(/\r\n/g, '\n').split('\n');
    for (let i = 0; i < lineas.length; i++) {
      if (!/^#{2,3}\s+Evidencia\b/i.test(lineas[i].trim())) continue;
      for (let j = i + 1; j < lineas.length; j++) {
        const l = lineas[j].trim();
        if (/^#{1,6}\s/.test(l)) break; // otro encabezado: el bloque terminó vacío
        if (l && !/^(-{3,}|\*{3,}|_{3,})$/.test(l)) return true;
      }
    }
  }
  return false;
}

/** Puro: de las issues cerradas (con cuerpo y comentarios) a las que no traen evidencia. */
export function sinEvidencia(issues) {
  return issues
    .filter((i) => !tieneEvidencia([i.body, ...(i.comments ?? []).map((c) => c?.body)]))
    .map((i) => ({ number: i.number, title: i.title }))
    .sort((a, b) => a.number - b.number);
}

const ejecutar = promisify(execFile);
export async function issuesCerradas() {
  const { stdout } = await ejecutar('gh', [
    'issue', 'list', '--repo', REPO, '--state', 'closed', '--label', ETIQUETA,
    '--limit', '1000', '--json', 'number,title,body,comments',
  ], { timeout: 60_000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024, env: entornoGh() });
  const lista = JSON.parse(stdout);
  if (!Array.isArray(lista)) throw new Error('gh no devolvió una lista');
  return lista;
}

/** Veredicto con tres estados; lo reutiliza el vigía. */
export async function comprobarCierres(consulta = issuesCerradas) {
  let issues;
  try {
    issues = await consulta();
    if (!Array.isArray(issues)) throw new Error('la consulta no devolvió una lista');
  } catch (err) {
    return { estado: 'NO MEDIDO', detalle: `no se pudo consultar GitHub (${String(err?.message ?? err).split('\n')[0].slice(0, 160)})`, faltan: [] };
  }
  const faltan = sinEvidencia(issues);
  if (faltan.length) return { estado: 'FALLA', detalle: `${faltan.length} de ${issues.length} issues ${ETIQUETA} cerradas sin bloque «## Evidencia»`, faltan };
  return { estado: 'ACREDITADO', detalle: `las ${issues.length} issues ${ETIQUETA} cerradas traen «## Evidencia»`, faltan };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const r = await comprobarCierres();
  console.log(`${r.estado === 'ACREDITADO' ? '✓' : r.estado === 'FALLA' ? '✗' : '~'} ${r.detalle}`);
  for (const i of r.faltan) console.log(`    #${i.number}  ${i.title}`);
  process.exit(r.estado === 'ACREDITADO' ? 0 : r.estado === 'FALLA' ? 1 : 2);
}
