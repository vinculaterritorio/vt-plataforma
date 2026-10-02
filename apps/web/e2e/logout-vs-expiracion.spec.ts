/**
 * Logout voluntario vs sesión realmente expirada.
 *
 * Distinguen A (Cerrar sesión → /login?reason=cerrada, misma pestaña, sin
 * «caducó») de B (401 real → reason=expirada + redirect_to).
 */
import { test, expect } from "@playwright/test";
import { URL_WEB } from "./entorno";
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
        url: URL_WEB,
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

  /*
   * Los dos casos que faltaban de la lista, y que son de navegador o no son.
   * Una sesión «cerrada» que se recupera pulsando Atrás no está cerrada: está
   * escondida.
   */
  test("Back del navegador no devuelve contenido protegido, y recargar tampoco", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Cerrar sesi[oó]n/i }).click();
    await page.waitForURL(/\/login\?reason=cerrada/, { timeout: 15_000 });

    // Atrás: el historial puede tener la entrada, pero el contenido no vuelve.
    await page.goBack();
    await page.waitForLoadState("networkidle");
    expect(
      page.url(),
      "Atrás devolvió a la ruta protegida con la sesión ya cerrada",
    ).not.toMatch(/\/mi-trabajo$/);
    await expect(page.getByRole("button", { name: /Cerrar sesi[oó]n/i })).toHaveCount(0);

    // Y recargar la protegida a pelo tampoco la restituye.
    await page.goto("/mi-trabajo");
    await page.waitForLoadState("networkidle");
    expect(page.url()).not.toMatch(/\/mi-trabajo$/);

    // El servidor sigue diciendo que no, que es lo único que de verdad cuenta.
    const probe = await context.request.get("/api/v1/session");
    expect(probe.status(), "la sesión revivió tras Back/refresh").toBe(401);
  });

  test("la puerta de Google sigue en pie: /login sin motivo arranca el flujo OIDC", async ({
    page,
    context,
  }) => {
    /*
     * El arreglo apaga la redirección automática SÓLO cuando hay un motivo que
     * contar («cerrada», «expirada»). Sin motivo, entrar sigue siendo entrar: si
     * esto se rompiera, nadie podría iniciar sesión y los otros casos seguirían
     * en verde, porque todos parten de una sesión ya acuñada.
     */
    await context.clearCookies();
    const respuesta = await context.request.get("/api/v1/auth/login", {
      maxRedirects: 0,
    });
    // 302 hacia el proveedor, o 503 si este entorno no tiene OIDC configurado.
    // Lo que NO puede pasar es un 404: esa ruta tiene que existir.
    expect([302, 307, 503]).toContain(respuesta.status());

    await page.goto("/login");
    await page.waitForLoadState("domcontentloaded");
    // O el navegador acabó en el proveedor, o la pantalla explica por qué no.
    const url = page.url();
    const cuerpo = await page.locator("body").innerText();
    expect(
      /accounts\.google|\/auth\/login/.test(url) ||
        /acceso|entrar|habilitado/i.test(cuerpo),
      `la puerta de acceso no responde: ${url}`,
    ).toBe(true);
    // Y sin motivo NO se inventa un aviso de caducidad.
    expect(cuerpo).not.toContain("Tu sesión caducó");
  });
});
