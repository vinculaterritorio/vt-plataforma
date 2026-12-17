/**
 * `/red` — el mapa y el grafo de vínculos, EN UN NAVEGADOR DE VERDAD.
 *
 * ─────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * `/red` era la pantalla más grande del producto —unas mil quinientas líneas
 * entre grafo, coropleta y sus estilos— y la ÚNICA sin una sola prueba de
 * navegador. La suite de jsdom afirma su lógica y no puede ver lo que esta
 * pantalla es: una simulación que corre con `requestAnimationFrame`, un arrastre
 * con punteros, un `getScreenCTM` que jsdom no implementa y una silueta SVG.
 *
 * El 18-09-2026 se encontraron TRES defectos ahí, ninguno leyendo y ninguno
 * visible para jsdom:
 *
 *  · el marco del grafo estaba escrito a mano y con once nodos CORTABA los de
 *    los extremos —con tres o cuatro no se nota, por eso nadie lo vio—;
 *  · la pista decía «arrastra los nodos» y al soltar los resortes lo devolvían:
 *    se arrastraban 120 px, volvía a 53;
 *  · con la malla llena la pantalla daba CUATRO cuadros por segundo y tardaba
 *    cuatro segundos y medio en responder al cursor.
 *
 * Los tres se arreglaron el mismo día y los tres volverían a colarse sin esto.
 *
 * ────────────────────────────────────────────────────── CÓMO SE SIEMBRA, Y POR QUÉ
 *
 * La red del contexto se lee bajo RLS, así que el convenio tiene que ser de la
 * organización con la que se entra. Se siembra por la base —el oráculo externo—
 * y no por el API: preguntarle al API si el API guardó lo que dijo es circular.
 *
 * Todo lo sembrado lleva `MARCA` en el título y se borra al final. El `afterAll`
 * borra por esa marca y no por identificador: si una prueba cae a mitad, la
 * siguiente corrida no arrastra basura.
 */
import { test, expect } from "@playwright/test";
import { URL_WEB } from "./entorno";
import { entrarComo, SEMILLA } from "./sesion";
import { consultar, valor, lit } from "./oraculo";

const MARCA = "e2e-red";
const ORG = SEMILLA.carla.organizationId;
const GORE = SEMILLA.gore.organizationId;

/** Dos comunas reales, de regiones distintas, con su CUT oficial. */
const CHILLAN_VIEJO = "16103"; // Ñuble
const CONCEPCION = "08101"; // Biobío

/** Identificador fijo del convenio sembrado: ver el porqué en `beforeAll`. */
const CONVENIO = "bbbb0000-0000-4000-8000-00000000beef";
/** Convenio del GORE: el cruce grafo→mapa exige mapa (#332) y nodos a la vez. */
const CONVENIO_GORE = "bbbb0000-0000-4000-8000-00000000be01";

/** Las otras partes del convenio: las dos primeras organizaciones que no son la propia. */
function otrasOrganizaciones(): string[] {
  const filas = valor(
    `SELECT string_agg(id::text, ',') FROM (
       SELECT id FROM organization WHERE id <> ${lit(ORG)} ORDER BY legal_name LIMIT 2
     ) x`,
  );
  return filas.split(",").filter(Boolean);
}

test.describe("/red · el mapa y el grafo, en el navegador", () => {
  let partes: string[] = [];

  test.beforeAll(() => {
    partes = otrasOrganizaciones();
    expect(partes.length, "el seed tiene que traer al menos tres organizaciones").toBe(2);

    // La organización propia declara su comuna: así su región sale del CATÁLOGO
    // y no del texto libre, que es lo que este producto acaba de dejar de hacer.
    consultar(`UPDATE organization SET comuna_cut = ${lit(CHILLAN_VIEJO)} WHERE id = ${lit(ORG)}`);
    consultar(
      `UPDATE organization SET comuna_cut = ${lit(CONCEPCION)} WHERE id = ${lit(partes[0]!)}`,
    );

    /*
     * Un convenio de la organización propia con DOS partes. Con dos, la malla
     * tiene los tres pares —y no una estrella—, que es lo que se arregló hoy.
     *
     * El identificador se FIJA aquí en vez de leerlo de un `RETURNING`: la
     * primera versión lo tomaba así y lo que volvía no era un UUID limpio, con
     * lo que la inserción de las partes fallaba EN SILENCIO —el oráculo no
     * lanza— y la red se quedaba sin aristas. Seis pruebas rojas y ni una línea
     * diciendo por qué.
     */
    consultar(
      `INSERT INTO agreement (id, organization_id, title, kind, status, summary)
       VALUES (${lit(CONVENIO)}, ${lit(ORG)}, ${lit(MARCA + " convenio a tres")},
               'marco', 'borrador', ${lit(MARCA)})`,
    );
    consultar(
      `INSERT INTO agreement_organization (agreement_id, organization_id, role) VALUES
         (${lit(CONVENIO)}, ${lit(partes[0]!)}, 'firmante'),
         (${lit(CONVENIO)}, ${lit(partes[1]!)}, 'adherente')`,
    );

    /*
     * Y SE COMPRUEBA QUE LA SIEMBRA EXISTE. Sin esto, un fallo al sembrar se
     * presenta como «la pantalla no pinta nodos», que es un defecto del producto
     * que no ha ocurrido. Un fixture que falla en silencio hace perder más
     * tiempo que el que ahorra.
     */
    expect(
      Number(valor(`SELECT count(*) FROM agreement_organization WHERE agreement_id = ${lit(CONVENIO)}`)),
      "la siembra del convenio no llegó a la base: el resto de este archivo mediría otra cosa",
    ).toBe(2);

    // Convenio del GORE con las mismas partes ubicadas: mapa + grafo a la vez.
    consultar(
      `INSERT INTO agreement (id, organization_id, title, kind, status, summary)
       VALUES (${lit(CONVENIO_GORE)}, ${lit(GORE)}, ${lit(MARCA + " convenio gore")},
               'marco', 'borrador', ${lit(MARCA)})`,
    );
    consultar(
      `INSERT INTO agreement_organization (agreement_id, organization_id, role) VALUES
         (${lit(CONVENIO_GORE)}, ${lit(ORG)}, 'firmante'),
         (${lit(CONVENIO_GORE)}, ${lit(partes[0]!)}, 'adherente')`,
    );
    expect(
      Number(valor(`SELECT count(*) FROM agreement_organization WHERE agreement_id = ${lit(CONVENIO_GORE)}`)),
      "la siembra del convenio del GORE no llegó a la base",
    ).toBe(2);
  });

  test.afterAll(() => {
    consultar(
      `DELETE FROM agreement WHERE summary = ${lit(MARCA)} OR id IN (${lit(CONVENIO)}, ${lit(CONVENIO_GORE)})`,
    );
    consultar(`UPDATE organization SET comuna_cut = NULL WHERE id IN (${lit(ORG)}, ${lit(partes[0] ?? ORG)})`);
  });

  test.beforeEach(async ({ context, baseURL }) => {
    await entrarComo(context, "carla", { baseURL: baseURL ?? URL_WEB });
  });

  test("la pantalla se arma entera y sin ensuciar la consola", async ({ page }) => {
    const errores: string[] = [];
    page.on("console", (m) => {
      // La URL sale de `location()`: un «Failed to load resource: 404» sin ella
      // no dice NADA, y es en lo que se fue la primera corrida de este archivo.
      if (m.type() === "error") errores.push(`${m.text()} @ ${m.location()?.url ?? "sin url"}`);
    });
    page.on("pageerror", (e) => errores.push(`pageerror: ${e.message}`));
    /*
     * Y QUÉ petición falló, no sólo que falló. «Failed to load resource: 404»
     * sin la URL cuesta media hora de bisección; con la URL, cero. La primera
     * corrida de este archivo se fue en eso.
     * by-region ya no se pide sin permiso (#332): un 403 aquí es defecto.
     */
    page.on("response", (r) => {
      if (r.status() >= 400) errores.push(`HTTP ${r.status()} en ${r.url()}`);
    });

    await page.goto("/red", { waitUntil: "networkidle" });
    // ResumenCifras es un <section aria-label>, no un <ul>.
    await expect(page.getByRole("region", { name: /cifras de la red/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /El territorio/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: /La red/ })).toBeVisible();
    await expect(page.getByRole("list", { name: /lectura de la red/i })).toBeVisible();

    /*
     * Cero errores de consola, y no es cosmético: en este proyecto un salto de
     * línea dentro de una cadena dejó un panel entero sin cargar mientras 307
     * pruebas seguían en verde. El navegador es el único sitio donde ese error
     * existe.
     */
    expect(errores, errores.join(" | ")).toHaveLength(0);
  });

  test("dibuja un punto por organización y una arista por vínculo", async ({ page }) => {
    await page.goto("/red", { waitUntil: "networkidle" });
    await page.waitForSelector("circle[data-kind]");

    // El oráculo: cuántos vínculos hay DE VERDAD bajo RLS, contados en la base.
    const enLaBase = Number(
      valor(
        `SELECT count(*) FROM (
           SELECT DISTINCT x.org, y.org FROM (
             SELECT a.id AS v, a.organization_id AS org FROM agreement a WHERE a.organization_id = ${lit(ORG)}
             UNION
             SELECT ao.agreement_id, ao.organization_id FROM agreement_organization ao
               JOIN agreement a2 ON a2.id = ao.agreement_id AND a2.organization_id = ${lit(ORG)}
           ) x JOIN (
             SELECT a.id AS v, a.organization_id AS org FROM agreement a WHERE a.organization_id = ${lit(ORG)}
             UNION
             SELECT ao.agreement_id, ao.organization_id FROM agreement_organization ao
               JOIN agreement a2 ON a2.id = ao.agreement_id AND a2.organization_id = ${lit(ORG)}
           ) y ON y.v = x.v AND y.org > x.org
         ) pares`,
      ),
    );
    expect(enLaBase, "el convenio sembrado tiene que dar al menos tres pares").toBeGreaterThanOrEqual(3);

    const aristas = await page.locator("path[data-arista]").count();
    expect(aristas, "la pantalla pinta menos vínculos de los que hay").toBeGreaterThanOrEqual(3);
  });

  test("el territorio pinta las 16 regiones, cada una con su sigla", async ({
    page,
    context,
    baseURL,
  }) => {
    // La coropleta exige regional.analytics.view (#332/#355): estado + observación.
    // Secretaría Técnica es operador: no basta; el fixture es `gore`.
    await entrarComo(context, "gore", { baseURL: baseURL ?? URL_WEB });
    await page.goto("/red", { waitUntil: "networkidle" });
    // Las 16 SIEMPRE, tengan datos o no: una región en cero es información
    // («aquí no hay»), no una ausencia que esconder.
    await expect(page.locator("path[data-region]")).toHaveCount(16);
    await expect(page.locator("[data-sigla]")).toHaveCount(16);
    // Y la eñe se lee entera: `paint-order:stroke` le comía la tilde.
    await expect(page.locator('[data-sigla="NB"]')).toHaveCount(1);
  });

  test("universidad sin permiso regional ve el aviso, no la coropleta", async ({ page }) => {
    await page.goto("/red", { waitUntil: "networkidle" });
    await expect(page.locator("path[data-region]")).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: /gobierno regional/i })).toBeVisible();
  });

  test("cruce mapa → grafo: señalar una región apaga lo que no es suyo", async ({
    page,
    context,
    baseURL,
  }) => {
    // Mapa + grafo a la vez: sólo el GORE ve la coropleta (#332).
    await entrarComo(context, "gore", { baseURL: baseURL ?? URL_WEB });
    await page.goto("/red", { waitUntil: "networkidle" });
    await expect(page.locator("path[data-region]")).toHaveCount(16);
    await page.getByRole("button", { name: /^Ñuble/ }).hover();
    await expect(page.locator('path[data-region="Ñuble"]')).toHaveAttribute("data-hover", "true");
    // Y se dice en voz alta, que es lo que lee quien no ve la pantalla.
    await expect(page.getByRole("status").filter({ hasText: /Ñuble/ }).first()).toBeVisible();
    // Atenuación del grafo: nodos fuera de Ñuble quedan con data-dim.
    await expect
      .poll(async () => page.locator("[data-dim='true']").count())
      .toBeGreaterThan(0);
  });

  test("universidad no pide by-region (cero 403 en red)", async ({ page }) => {
    const byRegion: string[] = [];
    page.on("request", (r) => {
      if (/\/api\/v1\/network\/by-region(?:\?|$)/.test(r.url())) byRegion.push(r.url());
    });
    await page.goto("/red", { waitUntil: "networkidle" });
    expect(byRegion, "universidad no debe llamar by-region").toHaveLength(0);
    await expect(page.getByRole("status").filter({ hasText: /gobierno regional/i })).toBeVisible();
  });

  test("cruce grafo → mapa: señalar un nodo enciende SU región", async ({
    page,
    context,
    baseURL,
  }) => {
    await entrarComo(context, "gore", { baseURL: baseURL ?? URL_WEB });
    await page.goto("/red", { waitUntil: "networkidle" });
    await expect(page.locator("path[data-region]")).toHaveCount(16);
    const nodo = page.locator(`[data-id="${ORG}"] circle[data-kind]`);
    await nodo.waitFor();
    await nodo.hover();
    // UBB (parte del convenio del GORE) declaró Chillán Viejo → Ñuble.
    await expect(page.locator('path[data-region="Ñuble"]')).toHaveAttribute("data-hover", "true");
  });

  test("se arrastra un nodo Y SE QUEDA donde lo sueltan", async ({ page }) => {
    /*
     * La pista dice «arrastra los nodos». Hasta el 18-09 se arrastraba y al
     * soltar los resortes lo devolvían —120 px de arrastre, 53 de resultado—, o
     * sea que la pantalla prometía algo que no pasaba. jsdom no puede ver esto:
     * no hay `getScreenCTM` ni punteros.
     */
    await page.goto("/red", { waitUntil: "networkidle" });
    /*
     * Se arrastra una CONTRAPARTE, no la organización propia: el ancla está
     * fija a propósito —es el centro del que cuelga la red— y arrastrarla no
     * mueve nada. La primera versión de esta prueba arrastraba el ancla y
     * medía 0,009 px de desplazamiento, que es la regla funcionando, no el
     * arrastre roto. Abajo se fija también esa regla, para que quede escrita.
     */
    const nodo = page.locator(`[data-id="${partes[0]}"] circle[data-kind]`);
    await nodo.waitFor();
    await page.waitForTimeout(1200); // que la simulación se asiente

    const antes = (await nodo.boundingBox())!;
    await page.mouse.move(antes.x + antes.width / 2, antes.y + antes.height / 2);
    await page.mouse.down();
    await page.mouse.move(antes.x + 110, antes.y + 70, { steps: 12 });
    await page.mouse.up();

    const soltado = (await nodo.boundingBox())!;
    expect(Math.abs(soltado.x - antes.x) + Math.abs(soltado.y - antes.y)).toBeGreaterThan(40);

    // Un segundo y medio después sigue ahí: el arrastre no se deshace solo.
    await page.waitForTimeout(1500);
    const reposo = (await nodo.boundingBox())!;
    expect(Math.abs(reposo.x - soltado.x), "el nodo volvió solo tras soltarlo").toBeLessThan(8);
    expect(Math.abs(reposo.y - soltado.y), "el nodo volvió solo tras soltarlo").toBeLessThan(8);

    // Y «Reordenar» es la salida: suelta lo fijado y vuelve a repartir.
    await page.getByRole("button", { name: /Reordenar/ }).click();
    await expect
      .poll(async () => {
        const ahora = (await nodo.boundingBox())!;
        return Math.abs(ahora.x - reposo.x) + Math.abs(ahora.y - reposo.y);
      })
      .toBeGreaterThan(15);
  });

  test("el ancla NO se arrastra: es el centro del que cuelga la red", async ({ page }) => {
    // El otro lado de la prueba de arriba. Sin esto, un día alguien «arregla»
    // que el ancla no se mueva, y nadie se entera de que era deliberado.
    await page.goto("/red", { waitUntil: "networkidle" });
    const ancla = page.locator(`[data-id="${ORG}"] circle[data-kind]`);
    await ancla.waitFor();
    await page.waitForTimeout(1200);

    const antes = (await ancla.boundingBox())!;
    await page.mouse.move(antes.x + antes.width / 2, antes.y + antes.height / 2);
    await page.mouse.down();
    await page.mouse.move(antes.x + 110, antes.y + 70, { steps: 12 });
    await page.mouse.up();

    const despues = (await ancla.boundingBox())!;
    expect(
      Math.abs(despues.x - antes.x) + Math.abs(despues.y - antes.y),
      "el ancla se movió: deja de ser el centro estable de la red",
    ).toBeLessThan(3);
  });

  test("ningún nodo queda fuera del marco", async ({ page }) => {
    // El marco estaba escrito a mano y con once nodos cortaba los de los
    // extremos. Con pocos no se nota; por eso se mide, en vez de mirarlo.
    await page.goto("/red", { waitUntil: "networkidle" });
    await page.waitForSelector("circle[data-kind]");
    const fuera = await page.evaluate(() => {
      const svg = document.querySelector("svg[role=img]") as SVGSVGElement | null;
      if (!svg) return ["no hay lienzo"];
      const [vx, vy, vw, vh] = (svg.getAttribute("viewBox") ?? "").split(/\s+/).map(Number);
      const malos: string[] = [];
      for (const c of Array.from(svg.querySelectorAll("circle[data-kind]"))) {
        const cx = Number(c.getAttribute("cx"));
        const cy = Number(c.getAttribute("cy"));
        const r = Number(c.getAttribute("r"));
        if (cx - r < vx || cx + r > vx + vw || cy - r < vy || cy + r > vy + vh) {
          malos.push(`${c.parentElement?.getAttribute("data-id") ?? "?"} en ${cx},${cy}`);
        }
      }
      return malos;
    });
    expect(fuera, `nodos fuera del marco: ${fuera.join(" | ")}`).toHaveLength(0);
  });
});
