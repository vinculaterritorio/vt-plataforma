/**
 * Un trinquete sobre CÓMO se pagina, no sobre qué se pagina.
 *
 * Este archivo no decide nada. No puede: elegir la forma de paginación es una
 * decisión del dueño y está parqueada en el requisito de paginación de
 * `gobernanza/DECISIONES_PARA_CERRAR_2026-09-08.md`. Lo que hace es impedir que
 * mientras esa decisión espera nazca una TERCERA forma.
 *
 * AQUÍ NO SE CITA EL IDENTIFICADOR DEL REQUISITO, y no es descuido. En este
 * repositorio citar un `VT-…` en el código significa «esto lo implementa», y
 * `check-trazabilidad.mjs` pone la puerta ROJA si un id está citado y declarado
 * a la vez. Este archivo no implementa el requisito: lo custodia mientras se
 * decide. Ponerle el id obligaría a borrar su declaración, y eso sería afirmar
 * que la paginación está resuelta cuando no lo está.
 *
 * Se descubrió cayendo en ello: la primera versión llevaba el id en el
 * `describe` y la puerta salió con «la declaración caducó: bórrala».
 *
 * ─────────────────────────────────────────────── LO QUE SE MIDIÓ EL 08-09-2026
 *
 * En el mismo API conviven DOS mecanismos incompatibles:
 *
 *   A. cabeceras `X-Total-Count` / `X-Limit` / `X-Offset`, con `limit`+`offset`
 *      — `controllers/needs.controller.ts`
 *   B. envoltorio `{ data, meta: { total, page, limit } }`, con `page`+`limit`
 *      — `modules/admin/admin.service.ts`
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
 * Lo que sí garantiza: si alguien inventa una tercera forma, o la esparce a más
 * archivos sin unificarla, esto se pone rojo el mismo día.
 *
 * El número BAJA de dos maneras, y las dos son buenas: unificando los dos
 * mecanismos en uno, o declarando el elegido en el contrato con su CR. Nunca
 * sube.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ_API = join(AQUI, "..");
const CONTRATO = join(RAIZ_API, "..", "..", "specs", "001-vs01", "contracts", "openapi.yaml");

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

const NO_MIRAR = new Set(["node_modules", "dist", ".turbo", "mocks", "pruebas"]);

function fuentes(dir: string): string[] {
  let out: string[] = [];
  for (const e of readdirSync(dir)) {
    if (NO_MIRAR.has(e)) continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out = out.concat(fuentes(p));
    // Las pruebas quedan fuera a propósito: una prueba que AFIRMA sobre una
    // cabecera la nombra, y contarla haría que escribir esta misma prueba
    // subiera el número que vigila.
    else if (/\.ts$/.test(p) && !/\.test\.ts$/.test(p)) out.push(p);
  }
  return out;
}

describe("trinquete de la forma de paginación", () => {
  const archivos = fuentes(join(RAIZ_API, "src"));

  it("el barrido mide algo: hay fuentes que revisar", () => {
    expect(archivos.length, "cero archivos revisados: el barrido no midió nada").toBeGreaterThan(50);
  });

  it(`no hay más de ${MECANISMOS_MAXIMO} formas de paginar en el API`, () => {
    const encontrados = MECANISMOS.filter((m) =>
      archivos.some((a) => m.huella.test(readFileSync(a, "utf8"))),
    ).map((m) => m.nombre);

    expect(
      encontrados.length,
      `formas de paginación en uso: ${encontrados.join(" · ") || "ninguna"}. ` +
        `El tope es ${MECANISMOS_MAXIMO} y sólo puede bajar. Si aparece una tercera, ` +
        `unifícala; no subas el tope. Si has unificado en una, baja el tope en el ` +
        `mismo commit.`,
    ).toBeLessThanOrEqual(MECANISMOS_MAXIMO);
  });

  it("y el contrato sigue sin declarar ninguna: la deriva está ahí y se ve", () => {
    const contrato = readFileSync(CONTRATO, "utf8");
    const declara =
      /X-Total-Count/.test(contrato) || /name:\s*limit/.test(contrato) || /name:\s*offset/.test(contrato);

    /*
     * Esta comprobación es un RECORDATORIO, no una puerta: hoy afirma que el
     * contrato NO declara paginación, que es el estado medido. El día que el
     * dueño elija forma y se escriba en el contrato —con su CR—, esto se pone
     * rojo, y lo correcto entonces es BORRAR esta comprobación, no invertirla:
     * habrá dejado de haber deriva que recordar.
     */
    expect(
      declara,
      "el contrato ya declara paginación: la deriva se cerró. Borra esta comprobación " +
        "y baja MECANISMOS_MAXIMO a 1 si además se unificó.",
    ).toBe(false);
  });
});
