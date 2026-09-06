/**
 * Accesibilidad de las pantallas armadas, WCAG 2.2 AA.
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
import { entrarComo, type Persona } from "./sesion";
import { analizar, comoTexto, type Infraccion } from "./axe";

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
  { ruta: "/", persona: "carla", tope: 0 },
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
  { ruta: "/memberships", persona: "maria", tope: 0 },
];

/** La puerta única, sin sesión: es la primera pantalla que ve cualquiera. */
const SIN_SESION = { ruta: "/login", tope: 0 };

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

  test(`${SIN_SESION.ruta} no empeora`, async ({ page }) => {
    await page.goto(SIN_SESION.ruta, { waitUntil: "networkidle" });
    await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });

    const infracciones = await analizar(page);
    expect(
      infracciones.filter((v) => v.impact === "critical").map((v) => v.id),
      `la puerta única tiene una infracción CRÍTICA:\n${comoTexto(SIN_SESION.ruta, infracciones)}`,
    ).toEqual([]);
    expect(
      infracciones.length,
      `${SIN_SESION.ruta} empeoró.\n${comoTexto(SIN_SESION.ruta, infracciones)}`,
    ).toBeLessThanOrEqual(SIN_SESION.tope);
  });
});

test.describe("accesibilidad · lo que axe no puede ver solo", () => {
  test("cada pantalla tiene exactamente un h1", async ({ page, context }) => {
    // axe avisa de saltos de nivel, no de dos h1. Y dos h1 es lo que rompe la
    // navegación por encabezados, que es como se recorre una página sin ratón.
    await entrarComo(context, "maria");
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
});
