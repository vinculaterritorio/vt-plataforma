/**
 * ARNÉS DE MEDICIÓN — no es una prueba de aceptación, es un contador.
 *
 * El caso de aceptación (`logout-vs-expiracion.spec.ts`) pulsa «Cerrar sesión»
 * UNA vez, sobre una página quieta, y pasa. El dueño sigue viendo
 * `reason=expirada` en producción, así que una de dos: o el arreglo no cubre
 * todos los caminos, o el fallo depende del momento exacto en que llega el 401.
 *
 * Esto mide en vez de opinar: repite el cierre desde varias pantallas, con y
 * sin peticiones en vuelo, y cuenta cuántas veces acaba donde debe. Lo que
 * importa no es que pase una vez: es el porcentaje.
 */
import { test, expect } from "@playwright/test";
import { URL_WEB } from "./entorno";
import { entrarComo } from "./sesion";

type Medida = {
  caso: string;
  urlFinal: string;
  navegaciones: string[];
  pestanas: number;
  vioExpirada: boolean;
  vioCaduco: boolean;
  ms: number;
};

const REPETICIONES = 5;
const PANTALLAS = ["/mi-trabajo", "/needs", "/cuenta"];

test.describe("métrica: cuántas veces el cierre voluntario acaba donde debe", () => {
  test.setTimeout(180_000);

  test("cierre desde varias pantallas, con y sin peticiones en vuelo", async ({
    browser,
  }) => {
    const medidas: Medida[] = [];

    for (const pantalla of PANTALLAS) {
      for (let i = 0; i < REPETICIONES; i++) {
        // Contexto nuevo por medición: una cookie muerta arrastrada de la
        // repetición anterior mediría otra cosa.
        const context = await browser.newContext();
        const page = await context.newPage();
        const navegaciones: string[] = [];
        page.on("framenavigated", (f) => {
          if (f === page.mainFrame()) navegaciones.push(f.url());
        });

        // Una de cada dos repeticiones retrasa /session 1,2 s: es la carrera
        // real —el 401 llegando DESPUÉS de que el usuario ya pulsó— que en una
        // máquina rápida no se reproduce nunca.
        const conRetraso = i % 2 === 1;
        if (conRetraso) {
          await page.route("**/api/v1/session", async (route) => {
            await new Promise((r) => setTimeout(r, 1200));
            await route.continue();
          });
        }

        await entrarComo(context, "rodrigo");
        await page.goto(pantalla, { waitUntil: "domcontentloaded" });

        const boton = page.getByRole("button", { name: /Cerrar sesi[oó]n/i }).first();
        await boton.waitFor({ state: "visible", timeout: 20_000 });

        const t0 = Date.now();
        await boton.click();
        await page.waitForURL(/\/login/, { timeout: 20_000 }).catch(() => undefined);
        // Margen para que una navegación tardía (la carrera) llegue a pisar.
        await page.waitForTimeout(1500);
        const ms = Date.now() - t0;

        const urlFinal = page.url();
        const cuerpo = await page.locator("body").innerText().catch(() => "");
        medidas.push({
          caso: `${pantalla}${conRetraso ? " (session lenta)" : ""}`,
          urlFinal,
          navegaciones: navegaciones.slice(-4),
          pestanas: context.pages().length,
          vioExpirada:
            urlFinal.includes("reason=expirada") ||
            navegaciones.some((u) => u.includes("reason=expirada")),
          vioCaduco: /caduc/i.test(cuerpo),
          ms,
        });

        await context.close();
      }
    }

    // ───────────────────────────────────────────────────────── el informe
    const total = medidas.length;
    const bien = medidas.filter(
      (m) =>
        m.urlFinal.includes("reason=cerrada") &&
        !m.vioExpirada &&
        !m.vioCaduco &&
        m.pestanas === 1,
    ).length;
    const conExpirada = medidas.filter((m) => m.vioExpirada);
    const conGoogle = medidas.filter((m) =>
      m.navegaciones.some((u) => u.includes("accounts.google")),
    );

    console.log("\n──────── MÉTRICA DE CIERRE VOLUNTARIO ────────");
    console.log(`mediciones            : ${total}`);
    console.log(`acaban en reason=cerrada, 1 pestaña, sin «caducó»: ${bien}/${total} (${((bien / total) * 100).toFixed(0)}%)`);
    console.log(`vieron reason=expirada en algún momento          : ${conExpirada.length}`);
    console.log(`navegaron a accounts.google                      : ${conGoogle.length}`);
    const tiempos = medidas.map((m) => m.ms).sort((a, b) => a - b);
    console.log(`tiempo hasta /login  p50=${tiempos[Math.floor(total / 2)]}ms  max=${tiempos[total - 1]}ms`);
    for (const m of medidas) {
      const marca = m.urlFinal.includes("reason=cerrada") && !m.vioExpirada ? "ok " : "MAL";
      console.log(`  ${marca} ${m.caso.padEnd(28)} → ${m.urlFinal.replace(URL_WEB, "")}`);
    }
    console.log("──────────────────────────────────────────────\n");

    for (const m of conExpirada) {
      console.log(`FALLO: ${m.caso} navegó por: ${m.navegaciones.join(" → ")}`);
    }

    expect(conExpirada.length, "cierres voluntarios que pintaron «expirada»").toBe(0);
    expect(bien, "cierres voluntarios correctos").toBe(total);
  });
});
