#!/usr/bin/env node
/**
 * Un trinquete sobre CÓMO se pagina, no sobre qué se pagina.
 *
 * Este guion no decide nada. No puede: elegir la forma de paginación es una
 * decisión del dueño y está parqueada en el requisito de paginación de
 * `gobernanza/DECISIONES_PARA_CERRAR_2026-09-08.md`. Lo que hace es impedir que,
 * mientras esa decisión espera, nazca una TERCERA forma.
 *
 * AQUÍ NO SE CITA EL IDENTIFICADOR DEL REQUISITO, y no es descuido. Citar un
 * `VT-…` en el código significa «esto lo implementa», y `check-trazabilidad.mjs`
 * pone la puerta ROJA si un id está citado y declarado a la vez. Este archivo no
 * implementa el requisito: lo custodia mientras se decide. Ponerle el id
 * obligaría a borrar su declaración, y eso sería afirmar que la paginación está
 * resuelta cuando no lo está. Se descubrió cayendo en ello.
 *
 * ─────────────────────────────────────────────── LO QUE SE MIDIÓ EL 08-09-2026
 *
 * En el mismo API conviven DOS mecanismos incompatibles:
 *
 *   A. cabeceras `X-Total-Count` / `X-Limit` / `X-Offset`, con `limit`+`offset`
 *      — `apps/api/src/controllers/needs.controller.ts`
 *   B. envoltorio `{ data, meta: { total, page, limit } }`, con `page`+`limit`
 *      — `apps/api/src/modules/admin/admin.service.ts`
 *
 * Y el contrato CONGELADO no declara ninguna de las dos: cero coincidencias de
 * `X-Total-Count`, `name: limit` y `name: offset` en `openapi.yaml`. La API
 * devuelve hoy cabeceras que su contrato no describe.
 *
 * ──────────────────────────────────────────────────── POR QUÉ ASÍ Y NO MEJOR
 *
 * Esto mira ARCHIVOS, no rutas servidas, y es una decisión consciente con su
 * coste: un trinquete que interrogara al router de Express sería más fuerte,
 * pero no vería las colecciones anidadas —`/projects/:id/deliverables` no se
 * puede pedir por su ruta literal—, así que podría llegar a cero con esas
 * colecciones sin tope. Un cero falso es peor que un dos honesto.
 *
 * ─────────────────────────────────────── POR QUÉ VIVE AQUÍ Y NO COMO UNA PRUEBA
 *
 * Nació como `apps/api/src/paginacion-trinquete.test.ts` y se movió: recorrer el
 * árbol de archivos dispara tres avisos de `security/detect-non-literal-fs-filename`,
 * y el presupuesto de avisos de la API son DOS. Subir el presupuesto para meter
 * un control es aflojar un trinquete para colocar otro. Aquí, junto a
 * `check-boundaries.mjs` y `check-bytes-de-control.mjs` —que barren el sistema
 * de archivos por el mismo motivo—, está en su sitio y no gasta presupuesto
 * ajeno.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Cuántos mecanismos de paginación distintos puede haber en el API.
 *
 * Historial, para que se vea que el trinquete se usa y no se ignora:
 *
 *   2 · 08-09-2026, primera medición. Cabeceras en `needs.controller.ts` y
 *       envoltorio en `admin.service.ts`. El segundo llegó con el merge de
 *       `origin/main`; el primero ya estaba.
 *
 * Llega a 1 cuando el dueño elija forma y se unifiquen. No sube.
 */
const MECANISMOS_MAXIMO = 2;

/** Los dos mecanismos, por la huella que dejan en el código. */
const MECANISMOS = [
  { nombre: "cabeceras X-Total-Count", huella: /setHeader\(\s*["']X-Total-Count["']/ },
  { nombre: "envoltorio {data, meta}", huella: /\bmeta:\s*\{[^}]*\btotal\b/s },
];

const NO_MIRAR = new Set(["node_modules", "dist", ".turbo", ".next", "mocks", "pruebas"]);

function fuentes(dir) {
  let out = [];
  let entradas;
  try { entradas = readdirSync(dir); } catch { return out; }
  for (const e of entradas) {
    if (NO_MIRAR.has(e)) continue;
    const p = join(dir, e);
    let st;
    try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) out = out.concat(fuentes(p));
    // Las pruebas quedan fuera a propósito: una prueba que AFIRMA sobre una
    // cabecera la nombra, y contarla haría que escribir esa prueba subiera el
    // número que este guion vigila.
    else if (/\.ts$/.test(p) && !/\.test\.ts$/.test(p)) out.push(p);
  }
  return out;
}

const archivos = fuentes(join(RAIZ, "apps", "api", "src"));
if (archivos.length < 50) {
  console.error(
    `cero o casi cero archivos revisados (${archivos.length}): el barrido no midió nada. ` +
      `Probablemente la ruta cambió.`,
  );
  process.exit(1);
}

const problemas = [];

const encontrados = MECANISMOS.filter((m) =>
  archivos.some((a) => m.huella.test(readFileSync(a, "utf8"))),
).map((m) => m.nombre);

if (encontrados.length > MECANISMOS_MAXIMO) {
  problemas.push(
    `${encontrados.length} formas de paginar en uso y el tope es ${MECANISMOS_MAXIMO}: ` +
      `${encontrados.join(" · ")}. Si apareció una tercera, unifícala; NO subas el tope.`,
  );
}

/*
 * LA COMPROBACIÓN DEL CONTRATO SE BORRÓ EL 29-09-2026 (#71), como pedía ella
 * misma. Aquí vivía «el contrato sigue sin declarar paginación», con la orden de
 * borrarla —no invertirla— el día que el contrato la declarara. Ese día llegó:
 * `openapi.yaml` declara `limit`/`offset` y las cabeceras `X-Total-Count` en los
 * listados que las usan, y el envoltorio `{data, meta}` en las dos rutas de
 * auditoría de plataforma que lo devuelven. Declara LO QUE HAY, las dos formas,
 * cada una en su operación: la elección de UNA sigue siendo del dueño y por eso
 * `MECANISMOS_MAXIMO` sigue en 2.
 */

if (problemas.length > 0) {
  console.error("Paginación:\n");
  for (const p of problemas) console.error(`  ✗ ${p}`);
  process.exit(1);
}

console.log(
  `${encontrados.length} forma(s) de paginación en uso (tope ${MECANISMOS_MAXIMO}): ` +
    `${encontrados.join(" · ")} · el contrato declara cada una en su operación; elegir una sigue abierto`,
);
