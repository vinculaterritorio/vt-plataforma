/**
 * Logout voluntario vs sesión realmente expirada.
 *
 * Distinguen A (Cerrar sesión → /login?reason=cerrada, misma pestaña, sin
 * «caducó») de B (401 real → reason=expirada + redirect_to).
 */
import { test, expect } from "@playwright/test";
import { entrarComo } from "./sesion";

test.describe("logout voluntario vs expiración", () => {
  test("Cerrar sesión: misma pestaña, reason=cerrada, sin expirada ni redirect_to", async ({
    page,
    context,
  }) => {
    const nuevasPestanas: string[] = [];
    context.on("page", (p) => {
      // Playwright a veces notifica about:blank al crear el contexto; se ignora.
      if (p.url() === "about:blank") return;
      nuevasPestanas.push(p.url());
    });

    let logoutStatus = 0;
    page.on("response", (r) => {
      if (r.url().includes("/auth/logout") && r.request().method() === "POST") {
        logoutStatus = r.status();
      }
    });

    const sid = await entrarComo(context, "rodrigo");
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: /Cerrar sesi[oó]n/i })).toBeVisible({
      timeout: 15_000,
    });

    await page.getByRole("button", { name: /Cerrar sesi[oó]n/i }).click();
    await page.waitForURL(/\/login\?.*reason=cerrada/, { timeout: 15_000 });

    const urlFinal = page.url();
    const cuerpo = await page.locator("body").innerText();

    expect(logoutStatus, "POST /auth/logout debe responder 200").toBe(200);

    expect(context.pages().length, "logout no abre pestaña nueva").toBe(1);
    expect(nuevasPestanas, "ninguna pestaña adicional por logout").toEqual([]);

    expect(urlFinal).toMatch(/\/login/);
    expect(urlFinal).toMatch(/reason=cerrada/);
    expect(urlFinal).not.toMatch(/reason=expirada/);
    expect(urlFinal).not.toMatch(/redirect_to=%2Fmi-trabajo|redirect_to=\/mi-trabajo/);

    await expect(page.getByText(/Has cerrado la sesi[oó]n/i)).toBeVisible();
    expect(cuerpo).not.toContain("Tu sesión caducó");

    // Sesión invalidada de verdad.
    const probe = await page.request.get("/api/v1/session");
    expect(probe.status(), "GET /session tras logout debe ser 401").toBe(401);

    const cookies = (await context.cookies()).filter((c) => c.name === "vt_sid");
    const sidVivo = cookies.find((c) => c.value === sid && c.expires !== 0);
    expect(sidVivo, "la cookie de la sesión cerrada no debe seguir vigente").toBeUndefined();
  });

  test("sesión expirada (cookie muerta) conserva reason=expirada y redirect_to", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });
    await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });

    // Simula expiración: cookie con forma válida pero sid inexistente.
    await context.clearCookies();
    await context.addCookies([
      {
        name: "vt_sid",
        value: "a".repeat(64),
        url: "http://localhost:3000",
      },
    ]);

    // Recarga la pantalla protegida: el middleware deja pasar (hay cookie),
    // el cliente API recibe 401 en un recurso distinto de /session y expulsa
    // con reason=expirada.
    await page.goto("/mi-trabajo", { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/login\?.*reason=expirada/, { timeout: 15_000 });

    const url = page.url();
    expect(url).toMatch(/reason=expirada/);
    expect(url).toMatch(/redirect_to=/);
    await expect(page.getByText(/Tu sesi[oó]n caduc[oó]/i)).toBeVisible();
    await expect(page.getByText(/Has cerrado la sesi[oó]n/i)).toHaveCount(0);
  });

  test("ruta protegida tras logout vuelve a exigir autenticación", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Cerrar sesi[oó]n/i }).click();
    await page.waitForURL(/\/login/, { timeout: 15_000 });

    await page.goto("/mi-trabajo", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    const url = page.url();
    expect(url).toMatch(/\/login|\/api\/v1\/auth\/login|accounts\.google/);
    expect(url).not.toMatch(/\/mi-trabajo$/);
  });

  test("carrera 401 concurrente no pinta expirada tras Cerrar sesión", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });

    // Retrasa el logout para que vuelen 401 de /needs mientras cierra.
    await page.route("**/api/v1/auth/logout", async (route) => {
      await new Promise((r) => setTimeout(r, 400));
      await route.continue();
    });

    await Promise.all([
      page.getByRole("button", { name: /Cerrar sesi[oó]n/i }).click(),
      page.evaluate(() => {
        for (let i = 0; i < 6; i++) {
          void fetch("/api/v1/needs", { credentials: "include" });
        }
      }),
    ]);

    await page.waitForURL(/\/login/, { timeout: 15_000 });
    const url = page.url();
    expect(url).toMatch(/reason=cerrada/);
    expect(url).not.toMatch(/reason=expirada/);
    await expect(page.getByText(/Has cerrado la sesi[oó]n/i)).toBeVisible();
  });
});
