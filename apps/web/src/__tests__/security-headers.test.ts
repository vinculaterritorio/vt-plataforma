import { describe, it, expect } from "vitest";
// next.config.js es CommonJS (module.exports); vitest lo importa como default.
import nextConfig from "../../next.config.js";

/**
 * El portal servía el HTML SIN ninguna cabecera de seguridad —la API sí las pone
 * con helmet, la web no—. Para un portal público nacional eso no es aceptable:
 * sin HSTS el primer salto puede ir en claro, sin X-Frame-Options se puede
 * enmarcar para clickjacking, sin nosniff el navegador adivina tipos. Estas
 * cabeceras se aplican a TODAS las rutas.
 */
describe("cabeceras de seguridad del portal (apps/web)", () => {
  it("aplica HSTS, anti-clickjacking, no-sniff y referrer estricto a todas las rutas", async () => {
    const grupos = await (nextConfig as { headers: () => Promise<Array<{ source: string; headers: Array<{ key: string; value: string }> }>> }).headers();
    const global = grupos.find((g) => g.source === "/(.*)");
    expect(global, "debe existir un grupo de cabeceras que cubra todas las rutas").toBeDefined();
    const set = new Map(global!.headers.map((h) => [h.key.toLowerCase(), h.value]));

    // HSTS de un año, con subdominios y preload: igual que la postura del API.
    expect(set.get("strict-transport-security") ?? "").toMatch(/max-age=31536000/);
    expect(set.get("strict-transport-security") ?? "").toMatch(/includeSubDomains/);
    // El marco se niega por completo (no solo same-origin).
    expect(set.get("x-frame-options")).toBe("DENY");
    // El navegador no adivina tipos de contenido.
    expect(set.get("x-content-type-options")).toBe("nosniff");
    // La referencia no se filtra a otros orígenes en claro.
    expect(set.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    // Sin permisos de hardware por defecto: no los pide ninguna pantalla.
    expect(set.get("permissions-policy") ?? "").toMatch(/geolocation=\(\)/);
  });
});
