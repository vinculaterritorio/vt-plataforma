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
 * No necesita secretos. La segunda pregunta usa `gh`, que ya está autenticado
 * en la máquina de quien mantiene el repositorio; si no está, se salta y lo
 * dice, en vez de fingir que comprobó.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const ejecutar = promisify(execFile);

const PORTADA = 'https://plataforma.vinculaterritorio.cl/';
const SESION = 'https://plataforma.vinculaterritorio.cl/api/v1/session';
const REPO = 'vinculaterritorio/requerimientos';

let fallos = 0;

const linea = (icono, texto) => console.log(`${icono} ${texto}`);

async function codigo(url) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), 25_000);
  try {
    const r = await fetch(url, { redirect: 'manual', signal: control.signal });
    return r.status;
  } catch {
    return 0;
  } finally {
    clearTimeout(reloj);
  }
}

// ── 1. ¿responde producción? ────────────────────────────────────────────────
const portada = await codigo(PORTADA);
const sesion = await codigo(SESION);
console.log(`portada=${portada}  sesion=${sesion}`);

if (portada !== 200) {
  linea('✗', `la portada devuelve ${portada}, se esperaba 200`);
  fallos += 1;
} else {
  linea('✓', 'la portada responde');
}

/*
 * 401 y no 404: el 404 es la firma de que el proxy del front no resuelve el
 * API, que es como se veía el fallo de configuración del 10-09.
 */
if (sesion !== 401) {
  linea('✗', `/api/v1/session devuelve ${sesion}, se esperaba 401`);
  fallos += 1;
} else {
  linea('✓', 'el API responde por el proxy del front');
}

// ── 2. ¿el commit que encabeza main está desplegado? ────────────────────────
try {
  const { stdout: sha } = await ejecutar('gh', ['api', `repos/${REPO}/commits/main`, '--jq', '.sha']);
  const commit = sha.trim();
  const { stdout: estadoCrudo } = await ejecutar('gh', [
    'api',
    `repos/${REPO}/commits/${commit}/status`,
    '--jq',
    '[.statuses[] | select(.context=="Vercel")][0].state // "sin-estado"',
  ]);
  const estado = estadoCrudo.trim();
  console.log(`main=${commit}  vercel=${estado}`);

  if (estado !== 'success') {
    linea('✗', `el HEAD de main (${commit.slice(0, 8)}) tiene Vercel en «${estado}»: producción NO está al día`);
    console.log('  Se arregla dando acceso al proyecto en Vercel a la cuenta que firma los');
    console.log('  commits. Mientras tanto hace falta un despliegue manual desde el panel.');
    fallos += 1;
  } else {
    linea('✓', 'el HEAD de main está desplegado');
  }
} catch (err) {
  linea('~', `no se pudo preguntar por el despliegue: ${err instanceof Error ? err.message.split('\n')[0] : err}`);
  console.log('  Hace falta `gh` autenticado. NO se cuenta como comprobado ni como fallo:');
  console.log('  se cuenta como no medido, que es lo que es.');
}

console.log('');
if (fallos === 0) {
  console.log('════ Producción responde y está al día ════');
} else {
  console.log(`════ ${fallos} comprobación(es) en rojo ════`);
}
process.exit(fallos === 0 ? 0 : 1);
