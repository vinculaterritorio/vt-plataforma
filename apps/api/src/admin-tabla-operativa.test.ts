/**
 * La tabla de administración de plataforma es DATO OPERATIVO, no publicable —
 * #282 (P-16). DECISIÓN INTERINA del 02-10-2026 (supervisor, por orden del
 * dueño); el dueño puede ratificarla o cambiarla.
 *
 * ─────────────────────────────────────────────────────────── QUÉ SE DECIDIÓ
 *
 * `GET /admin/organizations/audit` enseña miembros activos y necesidades POR
 * ORGANIZACIÓN, sin umbral: un «2 miembros» sale tal cual. P-16 fija k = 5
 * para «toda vista comparativa interinstitucional», y esta tabla compara
 * organizaciones. La interina NO le pone umbral —quien administra la plataforma
 * necesita el número real para operar, y la ruta exige `platform.admin`—, pero
 * la saca del conjunto de lo publicable por dos vías, y cada una tiene aquí su
 * prueba:
 *
 *   1. la respuesta SE ROTULA: dice que es dato operativo, que no es publicable
 *      y que no lleva umbral. Sin rótulo, quien la consuma no puede saber que
 *      esas cifras no pasaron por `common/small-n.ts`;
 *   2. NADIE MÁS la reutiliza: `listOrganizationsAdmin` sólo la llama el
 *      controlador de plataforma. Una exportación o un tablero que la importe
 *      publicaría recuentos bajo k sin que ninguna prueba de small-N lo vea.
 */
import "reflect-metadata";
import { describe, it, expect, afterAll } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { closePool, withTx } from "@vt/auth";
import { CLASIFICACION_TABLA_DE_PLATAFORMA, listOrganizationsAdmin } from "./modules/admin/admin.service";
import { K_SMALL_N } from "./common/small-n";

/**
 * Todos los `.ts` de producción bajo `src`, sin las pruebas. Las rutas salen de
 * `__dirname` y de lo que el propio directorio lista: ninguna entrada externa.
 */
const fuentes = (dir: string): string[] =>
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    if (statSync(ruta).isDirectory()) return fuentes(ruta);
    return /\.ts$/.test(nombre) && !/\.test\.ts$/.test(nombre) ? [ruta] : [];
  });

describe("#282 · la tabla de plataforma es dato operativo no publicable (interina)", () => {
  afterAll(async () => {
    await closePool();
  });

  it("la respuesta se rotula: operativa, no publicable, sin umbral, sólo para platform.admin", async () => {
    const lista = await withTx((tx) => listOrganizationsAdmin(tx, 1, 100));

    expect(lista.clasificacion).toBe(CLASIFICACION_TABLA_DE_PLATAFORMA);
    expect(lista.clasificacion).toMatchObject({
      naturaleza: "dato_operativo",
      publicable: false,
      umbralSmallN: "no_aplicado",
      audiencia: "platform.admin",
    });
    // El k que NO se aplicó es el de la única fuente, no un 5 escrito aquí.
    expect(lista.clasificacion.k).toBe(K_SMALL_N);
    // Y lo dice en palabras, para quien pinte la tabla.
    expect(lista.clasificacion.aviso).toMatch(/no (es|son) publicable/i);
  });

  it("el rótulo no es decorativo: la tabla SÍ trae recuentos bajo k", async () => {
    // Si ninguna organización del corpus tuviera menos de k miembros, el rótulo
    // «sin umbral» no se podría distinguir de una tabla que sí lo aplica.
    const lista = await withTx((tx) => listOrganizationsAdmin(tx, 1, 100));
    const bajoK = lista.data.filter((o) => (o.totalMembers ?? 0) < K_SMALL_N);
    expect(bajoK.length, "el supuesto: el corpus tiene organizaciones con menos de k miembros").toBeGreaterThan(0);
    for (const o of bajoK) expect(typeof o.totalMembers, "el número real, no null").toBe("number");
  });

  it("ninguna otra ruta ni exportación reutiliza esas cifras: sólo el controlador de plataforma", () => {
    const raiz = __dirname;
    const quienLaUsa = fuentes(raiz)
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      .filter((ruta) => /\blistOrganizationsAdmin\b/.test(readFileSync(ruta, "utf8")))
      .map((ruta) => relative(raiz, ruta).split(sep).join("/"))
      .sort();

    expect(quienLaUsa).toEqual([
      "controllers/platform-admin.controller.ts",
      "modules/admin/admin.service.ts",
    ]);
  });

  it("y en ese controlador la sirve UNA ruta, detrás de platform.admin", () => {
    const controlador = readFileSync(join(__dirname, "controllers/platform-admin.controller.ts"), "utf8");
    const usos = controlador.match(/listOrganizationsAdmin\(/g) ?? [];
    expect(usos.length).toBe(1);
    const ruta = controlador.slice(
      controlador.indexOf('@Get("organizations/audit")'),
      controlador.indexOf("listOrganizationsAdmin("),
    );
    expect(ruta).toContain('@RequirePolicy("platform.admin")');
    expect(ruta, "pasa por la autoridad de plataforma, no por un contexto").toContain("comoPlataforma(");
  });
});
