/**
 * axe-core dentro de la página, sin añadir una dependencia.
 *
 * `packages/ui` ya prueba accesibilidad con `jest-axe`, pero sobre ÁTOMOS
 * montados en aislamiento: un botón solo, un campo solo. Lo que eso no puede
 * ver es la página armada, que es donde viven los problemas que le pasan a una
 * persona de verdad —dos `h1`, un salto de encabezado, un campo sin etiqueta,
 * un enlace que sólo dice «aquí», una región sin landmark, un contraste que en
 * el token cumplía y sobre ese fondo no—.
 *
 * Aquí se inyecta el axe que ya está en el árbol de `node_modules` en vez de
 * declarar `@axe-core/playwright`: esta máquina tiene pnpm 9.0.0 y el proyecto
 * fija 9.12.0, así que `pnpm add` se niega y tocar el lockfile con otra versión
 * es peor que buscar el archivo. Cuando el pin y la máquina coincidan, esto se
 * sustituye por la dependencia de verdad y este archivo se borra.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Page } from "@playwright/test";

/** Lo que axe devuelve, recortado a lo que se usa aquí. */
export interface Infraccion {
  id: string;
  impact: string | null;
  help: string;
  helpUrl: string;
  nodes: Array<{ target: string[]; failureSummary?: string }>;
}

/**
 * WCAG 2.2 nivel AA, que es el que el proyecto declara —`scripts/check-contrast.mjs`
 * habla de «WCAG 2.2 AA» y la evaluación independiente lo da por objetivo—.
 * Se piden las etiquetas acumulativas porque axe no las hereda: sin `wcag2a`,
 * las reglas de la 2.0 no entran.
 */
export const ETIQUETAS_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

let guardado: string | null = null;

/** Encuentra `axe.min.js` en el almacén de pnpm, con la versión más alta. */
function fuenteDeAxe(): string {
  if (guardado) return guardado;
  const almacen = resolve(__dirname, "../../../node_modules/.pnpm");
  /*
   * Los dos avisos de `security/detect-non-literal-fs-filename` de esta función
   * se silencian aquí, uno a uno y con su motivo, en vez de darle a esta
   * aplicación un presupuesto de avisos. Un tope de dos deja entrar gratis los
   * DOS siguientes, vengan de donde vengan: es la misma trampa del techo con
   * holgura que el trinquete de rutas del contrato ya corrigió pasando de `<=` a
   * igualdad.
   *
   * Por qué es seguro: la ruta no viene de fuera. Se compone desde `__dirname` y
   * de los nombres de directorio que el propio almacén de pnpm contiene. No hay
   * entrada de usuario en ningún punto del camino, así que el riesgo que la
   * regla vigila —recorrer el disco con algo que llegó por la red— no se da.
   */
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  const candidatos = readdirSync(almacen)
    .filter((d) => d.startsWith("axe-core@"))
    .sort()
    .reverse();
  for (const dir of candidatos) {
    const ruta = join(almacen, dir, "node_modules", "axe-core", "axe.min.js");
    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      guardado = readFileSync(ruta, "utf8");
      return guardado;
    } catch {
      /* siguiente candidato */
    }
  }
  throw new Error(
    `No se encontró axe.min.js en ${almacen}. Sin axe este spec no mide nada, ` +
      `así que falla en vez de pasar en vacío.`,
  );
}

/**
 * Pasa axe por la página tal como está y devuelve las infracciones.
 *
 * `excluir` saca del análisis lo que no es del producto: el botón que Next
 * inyecta en desarrollo. No se excluye nada del producto mismo; si algo del
 * producto molesta, se arregla.
 */
export async function analizar(
  page: Page,
  opciones: { excluir?: string[] } = {},
): Promise<Infraccion[]> {
  await page.addScriptTag({ content: fuenteDeAxe() });

  const excluir = opciones.excluir ?? ["nextjs-portal", "[data-nextjs-dialog-overlay]"];

  const resultado = await page.evaluate(
    async ({ etiquetas, fuera }) => {
      const axe = (window as unknown as { axe: { run: (_ctx: unknown, _opt: unknown) => Promise<unknown> } })
        .axe;
      const salida = (await axe.run(
        { exclude: fuera.map((s) => [s]) },
        { runOnly: { type: "tag", values: etiquetas } },
      )) as { violations: Infraccion[] };
      return salida.violations.map((v) => ({
        id: v.id,
        impact: v.impact ?? null,
        help: v.help,
        helpUrl: v.helpUrl,
        nodes: v.nodes.map((n) => ({ target: n.target, failureSummary: n.failureSummary })),
      }));
    },
    { etiquetas: ETIQUETAS_AA, fuera: excluir },
  );

  return resultado as Infraccion[];
}

/** Una línea por infracción, con dónde está: para que el informe sea accionable. */
export function comoTexto(ruta: string, infracciones: Infraccion[]): string {
  if (infracciones.length === 0) return `${ruta}: sin infracciones`;
  const lineas = infracciones.map((v) => {
    const donde = v.nodes
      .slice(0, 3)
      .map((n) => n.target.join(" "))
      .join(" | ");
    return `  · [${v.impact ?? "?"}] ${v.id} (${v.nodes.length}) — ${v.help}\n      ${donde}`;
  });
  return `${ruta}: ${infracciones.length} regla(s) incumplida(s)\n${lineas.join("\n")}`;
}
