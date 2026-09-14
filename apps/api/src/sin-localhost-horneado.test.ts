/**
 * Producción no inventa a dónde vuelve el navegador ni a qué base se conecta.
 *
 * ──────────────────────────────────────────────────────── QUÉ SE ROMPÍA
 *
 * Medido el 14-09-2026 sobre el árbol en marcha, había tres literales de
 * localhost dentro del código que se usaban como valor por defecto de una
 * variable de entorno:
 *
 *   auth.controller.ts:349  process.env.APP_BASE_URL || "http://localhost:3000"
 *   auth.controller.ts:413  process.env.APP_BASE_URL || "http://localhost:3000"
 *   oidc.config.ts          DEFAULT_REDIRECT_URI = "http://localhost:3000/..."
 *
 * Hoy Railway tiene `APP_BASE_URL=https://www.vinculaterritorio.cl`, así que
 * ninguno se dispara y nada está roto. Ese es exactamente el problema: el fallo
 * está armado y no se ve. El día que la variable falte —un servicio nuevo, una
 * migración de proyecto, un typo— el despliegue arranca en verde, contesta a
 * todo, y lo único que se rompe es el último paso de cada trayecto: quien
 * termina de autenticarse desde Chillán aterriza en `localhost:3000` y quien
 * cierra sesión, también. No hay log de error porque el servidor hizo su
 * trabajo. Llega como «la plataforma no me deja entrar».
 *
 * Lo mismo con `DATABASE_URL` en `packages/auth`: sin ella el pool apuntaba a
 * `127.0.0.1:55432`, la base de desarrollo de otra máquina.
 *
 * ─────────────────────────────────────────── POR QUÉ SE PRUEBA ASÍ Y NO CON GREP
 *
 * Un grep de «localhost» daría rojo con los comentarios, con el mock OIDC y con
 * el arnés de demo, que son legítimos. Lo que importa no es dónde aparece la
 * cadena sino qué devuelve el resolver cuando la variable no está: en
 * producción tiene que negarse, y el mensaje tiene que nombrar la variable, que
 * es lo único que le sirve a quien está mirando el despliegue caído.
 */
import { describe, it, expect, afterEach } from "vitest";
import { baseDeLaAplicacion } from "./modules/auth/oidc.config";

const ENTORNO = { ...process.env };

afterEach(() => {
  process.env = { ...ENTORNO };
});

describe("el origen público no se hornea en el código", () => {
  it("en producción, sin APP_BASE_URL, se niega y nombra la variable", () => {
    process.env.NODE_ENV = "production";
    delete process.env.APP_BASE_URL;

    let mensaje = "";
    expect(() => {
      try {
        baseDeLaAplicacion();
      } catch (error) {
        mensaje = error instanceof Error ? error.message : String(error);
        throw error;
      }
    }).toThrow();

    expect(mensaje, "el mensaje tiene que decir QUÉ variable falta").toContain("APP_BASE_URL");
    expect(
      mensaje.toLowerCase(),
      "y no puede proponer localhost como salida: es el defecto que esto elimina",
    ).not.toContain("localhost:3000");
  });

  it("en producción, con APP_BASE_URL, devuelve ese origen y le quita la barra final", () => {
    process.env.NODE_ENV = "production";
    process.env.APP_BASE_URL = "https://www.vinculaterritorio.cl/";
    expect(baseDeLaAplicacion()).toBe("https://www.vinculaterritorio.cl");
  });

  it("fuera de producción sí deduce el local, porque ahí sí es el valor correcto", () => {
    process.env.NODE_ENV = "development";
    delete process.env.APP_BASE_URL;
    expect(baseDeLaAplicacion()).toBe("http://localhost:3000");
  });

  it("una variable presente pero en blanco cuenta como ausente", () => {
    // `APP_BASE_URL=` en un panel de despliegue es un error más común que
    // omitirla, y con `||` se comportaba igual que ausente por casualidad, no
    // por decisión. Aquí es por decisión.
    process.env.NODE_ENV = "production";
    process.env.APP_BASE_URL = "   ";
    expect(() => baseDeLaAplicacion()).toThrow(/APP_BASE_URL/);
  });
});
