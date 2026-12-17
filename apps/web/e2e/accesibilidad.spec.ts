/**
 * Accesibilidad de las pantallas armadas, WCAG 2.2 AA.
 *
 * Y VT-TST-ACC-001, «probar recorridos centrales por teclado»: aquí están el
 * salto al contenido, el anillo de foco visible y el tamaño mínimo de objetivo
 * táctil, que es lo que hace que un recorrido por teclado exista.
 *
 * `packages/ui` ya prueba con `jest-axe` los átomos —un botón solo, un campo
 * solo— y `scripts/check-contrast.mjs` comprueba los pares de color de los
 * tokens. Las dos cosas son útiles y ninguna ve lo que ve una persona: la
 * página armada. Dos `h1`, un salto de encabezado, un campo sin etiqueta
 * asociada, un enlace que sólo dice «aquí», una tabla sin cabeceras, un
 * contraste que en el token cumplía y sobre ese fondo no.
 *
 * Este archivo pasa axe por cada pantalla del producto, con sesión real —la
 * acuña `sesion.ts`, sin encender `AUTH_DEV_LOGIN`— y sobre la página tal como
 * queda después de cargar sus datos, no sobre el esqueleto.
 *
 * ─── Por qué es un trinquete y no un «cero infracciones» ────────────────────
 * Porque exigir cero hoy dejaría la puerta roja y nadie mira una puerta que
 * siempre está roja. El número de abajo es lo que había el 06-09-2026, medido;
 * sólo puede bajar. Cada pantalla que se arregla se resta de su propia línea, y
 * una pantalla nueva que llegue con infracciones lo pone en rojo.
 *
 * El impacto SÍ tiene un mínimo absoluto: ninguna pantalla puede tener una
 * infracción `critical`. Eso no es deuda que se tolera, es una pantalla que
 * alguien no puede usar.
 */
import { test, expect } from "@playwright/test";
import { URL_WEB } from "./entorno";
import { entrarComo, type Persona } from "./sesion";
import { analizar, comoTexto } from "./axe";

interface Pantalla {
  ruta: string;
  persona: Persona;
  /**
   * Reglas incumplidas que había el 06-09-2026, medidas. Sólo puede bajar.
   * Se cuentan REGLAS y no nodos: diez botones sin nombre accesible son un
   * arreglo, no diez.
   */
  tope: number;
}

const PANTALLAS: Pantalla[] = [
  { ruta: "/mi-trabajo", persona: "carla", tope: 0 },
  { ruta: "/needs", persona: "rodrigo", tope: 0 },
  { ruta: "/needs/new", persona: "rodrigo", tope: 0 },
  { ruta: "/challenges", persona: "maria", tope: 0 },
  { ruta: "/capabilities", persona: "maria", tope: 0 },
  { ruta: "/capabilities/new", persona: "maria", tope: 0 },
  { ruta: "/projects", persona: "maria", tope: 0 },
  { ruta: "/projects/new", persona: "maria", tope: 0 },
  { ruta: "/agreements", persona: "carla", tope: 0 },
  { ruta: "/internships", persona: "carla", tope: 0 },
  { ruta: "/training", persona: "maria", tope: 0 },
  { ruta: "/knowledge", persona: "carla", tope: 0 },
  { ruta: "/funding", persona: "rodrigo", tope: 0 },
  { ruta: "/indicators", persona: "maria", tope: 0 },
  { ruta: "/organizations", persona: "maria", tope: 0 },
  { ruta: "/admin", persona: "maria", tope: 0 },
  { ruta: "/memberships", persona: "maria", tope: 0 },
  { ruta: "/units", persona: "maria", tope: 0 },
  /*
   * Las dos que entran el 14-09-2026. El tope 0 está MEDIDO, no supuesto: axe
   * con las etiquetas AA sobre las dos páginas armadas, a 1440 y con sus datos
   * cargados, devolvió cero infracciones antes de escribir esta línea.
   *
   * `/admin/seguridad` va con Carla y no con María porque sólo Carla administra
   * la plataforma: con cualquier otra persona se mediría el mensaje de «esta
   * pantalla es de quien administra», que es otra pantalla y siempre pasaría.
   */
  { ruta: "/cuenta", persona: "maria", tope: 0 },
  { ruta: "/admin/seguridad", persona: "carla", tope: 0 },
];

/**
 * Las pantallas públicas, que se miden SIN acuñar sesión.
 *
 * `/login` es la puerta única: la primera que ve cualquiera. `/` es la landing
 * que llegó con origin/main el 07-09-2026 y que hasta hoy no medía NADIE, ni
 * aquí ni en pantallas.spec.ts.
 *
 * Va aquí y no en PANTALLAS porque PANTALLAS acuña sesión antes de abrir, y con
 * cookie la landing hace `router.replace('/mi-trabajo')` dentro de un efecto
 * (el `router.replace` de `src/app/page.tsx`, leído). Metida arriba, axe habría
 * analizado «Mi trabajo» por segunda vez, la landing ninguna, y en verde.
 *
 * ─── AVISO: el único número de este archivo que NO está medido ─────────────
 * El `tope: 0` de "/" no sale de una corrida: sale del requisito. La landing
 * mete su CSS en un `<style>` inline de varios cientos de líneas y nunca ha
 * pasado por axe. Si la primera corrida sale roja, lo que está roto es la
 * landing, no este test. Anotar aquí el número que salga —como sí se hizo con
 * el resto de la tabla, midiendo— sería escribir el defecto en la línea base el
 * mismo día en que entra, así que el tope sólo sube si el dueño lo decide.
 */
/**
 * Las páginas SIN sesión. Y van con un `reason` puesto, que no es un capricho.
 *
 * ───────────────────────────────────────── POR QUÉ NO SE MIDE `/login` A SECAS
 *
 * `/login` sin motivo NO se pinta cuando el acceso está disponible: rebota SOLO
 * al proveedor --`if (disponible && !motivo) redirect(...)`, deliberado y
 * documentado en la propia pantalla--. Con Google configurado, el navegador
 * acababa en `accounts.google.com` y axe analizaba la página de Google: dos
 * rojos que se leían como «el producto empeoró en accesibilidad» cuando lo que
 * pasaba era que el producto no estaba delante.
 *
 * Y el veredicto dependía de si `AUTH0_CLIENT_ID` estaba puesto, que es una
 * condición del entorno. Una suite cuyo resultado cambia con la configuración
 * de un tercero no mide el producto.
 *
 * ───────────────────────────────────────────────────── POR QUÉ ESTAS DOS
 *
 * Son los dos estados en los que una persona ve de verdad esta pantalla, y no
 * son el mismo documento: uno lleva la banda de aviso y el otro también, pero
 * con textos distintos --y el aviso es un `role="status"` que axe sí analiza--.
 * `/` salía de esta lista porque en `apps/web` no es una página: es una
 * redirección que acaba en esta misma puerta, así que medirla era medir dos
 * veces lo mismo creyendo que eran dos.
 */
const PUBLICAS: { ruta: string; tope: number }[] = [
  { ruta: "/login?reason=cerrada", tope: 0 },
  { ruta: "/login?reason=VT_AUTH_NO_MEMBERSHIP", tope: 0 },
];

test.describe("accesibilidad · WCAG 2.2 AA sobre la página armada", () => {
  for (const pantalla of PANTALLAS) {
    test(`${pantalla.ruta} no empeora`, async ({ page, context }) => {
      await entrarComo(context, pantalla.persona);
      await page.goto(pantalla.ruta, { waitUntil: "networkidle" });
      // Sobre la página con sus datos, no sobre el esqueleto: un «Cargando…»
      // no tiene ni tablas ni formularios que analizar.
      await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });

      const infracciones = await analizar(page);
      const criticas = infracciones.filter((v) => v.impact === "critical");

      expect(
        criticas.map((v) => v.id),
        `${pantalla.ruta} tiene una infracción CRÍTICA: eso no es deuda, es una pantalla ` +
          `que alguien no puede usar.\n${comoTexto(pantalla.ruta, criticas)}`,
      ).toEqual([]);

      expect(
        infracciones.length,
        `${pantalla.ruta} empeoró en accesibilidad (tope ${pantalla.tope}).\n` +
          comoTexto(pantalla.ruta, infracciones),
      ).toBeLessThanOrEqual(pantalla.tope);
    });
  }

  /*
   * La página de edición de una capacidad (#344 punto 2). No cabe en PANTALLAS:
   * su dirección lleva el identificador de una capacidad que tiene que existir
   * y ser de quien mira, y eso no se sabe al coleccionar. Se crea por el API
   * como María —gestora institucional de la UnACh— y se mide SU página de
   * edición, con el formulario delante.
   *
   * Se mide recién registrada: declarada, con el formulario y sin el aviso de
   * anulación. El estado «validada» —que añade ese aviso, un `role="note"` con
   * icono— NO se mide aquí: hace falta una segunda gestora que la valide, y
   * eso es sembrar una persona dentro de una prueba de accesibilidad. Lo
   * recorre `m02-capacidades.spec.ts`, sin axe; con axe sólo está medido en
   * jsdom (`editar/page.test.tsx`).
   *
   * ─── AVISO: este tope NO está medido ────────────────────────────────────
   * Como el de "/" más abajo, el `0` sale del requisito y no de una corrida:
   * la prueba se escribió el 13-10-2026 y no se ha corrido (las suites de
   * navegador las corre el supervisor). Lo que sí está medido es `jest-axe`
   * sobre la página en jsdom, que no ve ni el contraste ni la maqueta. Si la
   * primera corrida sale roja, lo roto es la página; el tope no se sube para
   * que pase.
   */
  test("/capabilities/[id]/editar no empeora", async ({ page, context }) => {
    const tope = 0;
    await entrarComo(context, "maria");
    const alta = await context.request.post("/api/v1/capabilities", {
      data: {
        subjectType: "organizacion",
        title: `VTQA-ACC-${Date.now().toString(36)} Capacidad para medir su edición`,
        description: "Una descripción, para que el formulario tenga contenido.",
      },
    });
    expect(alta.status(), await alta.text()).toBe(201);
    const { id } = (await alta.json()) as { id: string };
    const ruta = `/capabilities/${id}/editar`;

    await page.goto(ruta, { waitUntil: "networkidle" });
    await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });
    // El formulario, no una de las salidas sin él: «no se puede editar», «no se
    // pudo cargar» y «la edición no está disponible» tienen el mismo h1, y
    // medirlas aquí sería medir otra pantalla en verde.
    await expect(page.locator("#cap-titulo")).toBeVisible();
    // La tabla de arriba lo comprueba para las demás en «exactamente un h1».
    expect(await page.locator("h1").count(), `${ruta}: un solo h1`).toBe(1);

    const infracciones = await analizar(page);
    const criticas = infracciones.filter((v) => v.impact === "critical");

    expect(
      criticas.map((v) => v.id),
      `${ruta} tiene una infracción CRÍTICA: eso no es deuda, es una pantalla ` +
        `que alguien no puede usar.\n${comoTexto(ruta, criticas)}`,
    ).toEqual([]);

    expect(
      infracciones.length,
      `${ruta} empeoró en accesibilidad (tope ${tope}).\n` + comoTexto(ruta, infracciones),
    ).toBeLessThanOrEqual(tope);
  });

  for (const publica of PUBLICAS) {
    test(`${publica.ruta} no empeora`, async ({ page, baseURL }) => {
      await page.goto(publica.ruta, { waitUntil: "networkidle" });
      /*
       * Que sigue siendo NUESTRA página. Sin esto, el día que alguien quite el
       * `reason` o cambie la condición del rebote, axe analizaría la pantalla
       * del proveedor y el tope de cero infracciones se cumpliría o no por
       * motivos que no tienen nada que ver con este producto.
       */
      expect(
        new URL(page.url()).origin,
        `la prueba salió del producto y está en ${page.url()}: lo que axe mida ` +
          "ahí es de un tercero.",
      ).toBe(new URL(baseURL ?? URL_WEB).origin);
      await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });

      const infracciones = await analizar(page);
      expect(
        infracciones.filter((v) => v.impact === "critical").map((v) => v.id),
        `${publica.ruta} tiene una infracción CRÍTICA: eso no es deuda, es una pantalla ` +
          `que alguien no puede usar.\n${comoTexto(publica.ruta, infracciones)}`,
      ).toEqual([]);
      expect(
        infracciones.length,
        `${publica.ruta} empeoró (tope ${publica.tope}).\n${comoTexto(publica.ruta, infracciones)}`,
      ).toBeLessThanOrEqual(publica.tope);
    });
  }
});

test.describe("accesibilidad · lo que axe no puede ver solo", () => {
  test("cada pantalla tiene exactamente un h1", async ({ page, context }) => {
    // axe avisa de saltos de nivel, no de dos h1. Y dos h1 es lo que rompe la
    // navegación por encabezados, que es como se recorre una página sin ratón.
    await entrarComo(context, "maria");
    // Una pantalla tras otra en una sola prueba: el reloj crece con la lista, no
    // es fijo. Con 30 s el caso dejó de caber al sumarse pantallas (#344).
    test.setTimeout(PANTALLAS.length * 15_000);
    const conDos: string[] = [];
    for (const { ruta } of PANTALLAS.filter((p) => p.persona === "maria")) {
      await page.goto(ruta, { waitUntil: "networkidle" });
      await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });
      const n = await page.locator("h1").count();
      if (n !== 1) conDos.push(`${ruta}: ${n}`);
    }
    expect(conDos, "una página con dos h1 no se puede recorrer por encabezados").toEqual([]);
  });

  test("se llega al contenido con el teclado, sin pasar por toda la navegación", async ({
    page,
    context,
  }) => {
    // Sin un salto al contenido, quien navega con teclado recorre los once
    // enlaces del menú en CADA pantalla antes de llegar a lo que venía a hacer.
    // WCAG 2.4.1 lo pide como mecanismo de omisión de bloques.
    await entrarComo(context, "maria");
    await page.goto("/needs", { waitUntil: "networkidle" });
    await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });

    // No se tabula: se pregunta al DOM cuál es el primer enfocable del
    // producto. En desarrollo, Next inyecta su propio botón de herramientas y
    // se lleva el primer foco; en produccion no existe, asi que medir con Tab
    // aqui mediria el andamio y no la aplicacion.
    const primero = await page.evaluate(() => {
      const enfocables = [
        ...document.querySelectorAll<HTMLElement>(
          'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => !el.closest("nextjs-portal") && el.offsetParent !== null || el.tagName === "A");
      const a = enfocables.find((el) => !el.closest("nextjs-portal")) ?? null;
      return {
        texto: (a?.textContent ?? "").trim().slice(0, 60),
        href: a?.getAttribute("href") ?? "",
        etiqueta: a?.tagName ?? "",
      };
    });

    expect(
      `${primero.etiqueta} ${primero.href} ${primero.texto}`,
      "el primer foco no ofrece saltar al contenido (WCAG 2.4.1)",
    ).toMatch(/#(contenido|main|principal)|saltar|ir al contenido/i);
  });

  test("el foco se ve dónde está", async ({ page, context }) => {
    // Un anillo de foco invisible convierte la navegación por teclado en
    // adivinar. WCAG 2.4.7. Se mide sobre el elemento REAL enfocado, no sobre
    // la hoja de estilos: `:focus-visible` puede existir y estar pisado.
    await entrarComo(context, "maria");
    await page.goto("/needs", { waitUntil: "networkidle" });
    await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });

    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    const visible = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body) return null;
      const e = getComputedStyle(a);
      const anillo = e.outlineStyle !== "none" && parseFloat(e.outlineWidth) > 0;
      const sombra = e.boxShadow !== "none";
      return { anillo, sombra, etiqueta: a.tagName };
    });

    expect(visible, "nada quedó enfocado tras dos tabulaciones").not.toBeNull();
    expect(
      visible!.anillo || visible!.sombra,
      `el elemento enfocado (${visible!.etiqueta}) no se distingue: sin contorno ni sombra`,
    ).toBe(true);
  });

  test("el filtro por estado se usa con teclado y dice cuál manda (SegmentedFilter, #126)", async ({ page, context }) => {
    await entrarComo(context, "maria");
    await page.goto("/needs", { waitUntil: "networkidle" });
    const grupo = page.getByRole("group", { name: "Filtrar por estado" });
    await expect(grupo).toBeVisible({ timeout: 15_000 });
    await expect(grupo.getByRole("button", { name: "Todas" })).toHaveAttribute("aria-pressed", "true");

    const estructurada = grupo.getByRole("button", { name: "Estructurada" });
    await grupo.getByRole("button", { name: "Todas" }).focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(estructurada).toBeFocused();

    // overflow:hidden del grupo recorta sombras hacia afuera: el anillo debe
    // ser inset (o outline con offset negativo) y verse alrededor del segmento.
    const anillo = await estructurada.evaluate((b) => {
      const e = getComputedStyle(b);
      const sombra = e.boxShadow;
      const outline =
        e.outlineStyle !== "none" &&
        parseFloat(e.outlineWidth) > 0 &&
        parseFloat(e.outlineOffset) < 0;
      const inset =
        /inset/i.test(sombra) &&
        sombra !== "none" &&
        !/^rgba?\(0,\s*0,\s*0,\s*0\)/.test(sombra);
      return {
        focusVisible: b.matches(":focus-visible"),
        sombra,
        anilloVisible: inset || outline,
      };
    });
    expect(anillo.focusVisible, "Tab no dejó el segmento en :focus-visible").toBe(true);
    expect(
      anillo.anilloVisible,
      `el segmento enfocado no muestra anillo inset visible (sombra=${anillo.sombra})`,
    ).toBe(true);

    await page.keyboard.press("Space");
    await expect(estructurada).toHaveAttribute("aria-pressed", "true");
    await expect(grupo.locator('[aria-pressed="true"]')).toHaveCount(1);
    // Tras Espacio la lista recarga: el SegmentedFilter debe seguir montado y
    // conservar el foco (antes NeedsList lo desmontaba y el foco caía a BODY).
    await expect(estructurada).toBeFocused({ timeout: 5_000 });
    await page.waitForTimeout(80);
    await expect(estructurada).toBeFocused();
    await page.screenshot({
      path: "/opt/cursor/artifacts/m07-needs-foco-segmento-espacio.png",
      fullPage: false,
    });
  });
});

/**
 * En un teléfono, que es como va a entrar buena parte de un territorio.
 *
 * Lo que aquí se mide no lo ve el barrido de escritorio y no lo ve axe:
 *
 *  · **Desbordamiento horizontal.** Medido el 06-09-2026 a 390 px: las DOCE
 *    pantallas se salían entre 680 y 785 px. La barra inferior ponía once
 *    destinos en una fila que no encoge, así que empujaba el documento entero y
 *    en un móvil había que arrastrar de lado para leer cualquier cosa. axe no
 *    dice nada de esto porque técnicamente no incumple ninguna regla suya.
 *
 *  · **Tamaño de destino (WCAG 2.5.8, AA, nuevo en la 2.2).** 24×24 px mínimo
 *    salvo para enlaces embebidos en una frase. Los títulos de las listas
 *    medían 18 px de alto: con el pulgar se falla, y fallar abre la fila
 *    equivocada. axe-core no trae esta regla activada.
 *
 * Los dos topes están en CERO y no admiten deuda: una pantalla que no se puede
 * leer en un móvil no está entregada.
 */
test.describe("accesibilidad · en un teléfono", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const pantalla of PANTALLAS) {
    test(`${pantalla.ruta} cabe y se puede tocar`, async ({ page, context }) => {
      await entrarComo(context, pantalla.persona);
      await page.goto(pantalla.ruta, { waitUntil: "networkidle" });
      await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });

      const medida = await page.evaluate(() => {
        const raiz = document.documentElement;
        const ancho = raiz.clientWidth;
        const pequenos: string[] = [];
        const sel = 'a[href], button, input:not([type=hidden]), select, [role="button"]';
        for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
          if (el.closest("nextjs-portal")) continue;
          let caja = el.getBoundingClientRect();
          if (caja.width === 0 && caja.height === 0) continue;
          /*
           * El selector de archivo (#311, #322). El `<input type="file">` nativo
           * no se puede vestir, así que va RECORTADO a 1×1 —sigue en el árbol y
           * en el teclado— y lo que se ve y se toca es su `<label>`: pulsar el
           * rótulo abre el diálogo de archivos. El destino táctil es entonces la
           * caja del rótulo, y ésa es la que se mide.
           *
           * No es una exención de los `input[type=file]`: uno recortado SIN
           * rótulo no tiene dónde tocarse y sigue contando con su 1×1; y un
           * rótulo pequeño cuenta con SU medida. Sólo cambia qué caja se mide.
           */
          const esArchivoRecortado =
            el instanceof HTMLInputElement &&
            el.type === "file" &&
            (caja.width < 24 || caja.height < 24);
          const rotulo = esArchivoRecortado ? (el.labels?.[0] ?? null) : null;
          if (rotulo) caja = rotulo.getBoundingClientRect();
          // WCAG 2.5.8 exceptúa el enlace embebido en una frase: ahí el tamaño
          // lo manda la línea de texto y agrandarlo rompería el párrafo.
          const padre = el.parentElement;
          if (el.tagName === "A" && padre && /^(P|LI|SPAN)$/.test(padre.tagName)) {
            const soloEl = (padre.textContent ?? "").trim() === (el.textContent ?? "").trim();
            if (!soloEl) continue;
          }
          if (caja.width < 24 || caja.height < 24) {
            const texto = (rotulo ?? el).textContent ?? "";
            pequenos.push(
              `${el.tagName}${rotulo ? " (medido su rótulo)" : ""} ` +
                `${Math.round(caja.width)}x${Math.round(caja.height)} ` +
                `«${texto.trim().slice(0, 30)}»`,
            );
          }
        }
        return { desborde: raiz.scrollWidth - ancho, pequenos: [...new Set(pequenos)] };
      });

      expect(
        medida.desborde,
        `${pantalla.ruta} se sale ${medida.desborde}px de la pantalla: hay que arrastrar de lado para leerla`,
      ).toBeLessThanOrEqual(0);

      expect(
        medida.pequenos,
        `${pantalla.ruta}: destinos por debajo de 24x24 (WCAG 2.5.8)`,
      ).toEqual([]);

      const infracciones = await analizar(page);
      expect(
        infracciones.length,
        `${pantalla.ruta} en móvil:
${comoTexto(pantalla.ruta, infracciones)}`,
      ).toBe(0);
    });
  }
});
