/**
 * La decisión de CORS — #174.
 *
 * Esto vivía dentro de `main.ts`, que ninguna prueba ejecuta, y por ese hueco
 * llegó a producción un rechazo que devolvía 500. La prueba existe para que el
 * hueco no vuelva: lo que decide quién entra se ejerce aquí.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";
import { construirOrigenesPermitidos, decidirOrigen } from "./cors";

/** El cableado vive en `main.ts`, que ninguna prueba ejecuta: se lee. */
const mainTs = readFileSync(resolve(import.meta.dirname, "main.ts"), "utf8");

/**
 * `main.ts` sin comentarios.
 *
 * Las comprobaciones de abajo son sobre lo que el proceso ejecuta, no sobre la
 * prosa que lo explica: el comentario que documenta el arreglo **cita** la forma
 * prohibida —«y NO `callback(new Error(...), false)`»— y hacía saltar su propia
 * guarda. Una comprobación que se dispara con su propia documentación enseña a
 * borrar la documentación.
 */
const codigo = mainTs.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

const PROPIO = "https://plataforma.vinculaterritorio.cl";

describe("orígenes permitidos", () => {
  it("toma APP_BASE_URL y normaliza a origen", () => {
    // `https://x.cl/algo` y `https://x.cl` son el MISMO origen: si no se
    // normalizara, una barra de más dejaría fuera al propio front.
    const p = construirOrigenesPermitidos({
      APP_BASE_URL: `${PROPIO}/algo?x=1`,
      NODE_ENV: "production",
    });
    expect([...p]).toEqual([PROPIO]);
  });

  it("suma la lista separada por comas y tolera espacios", () => {
    const p = construirOrigenesPermitidos({
      APP_BASE_URL: PROPIO,
      CORS_ALLOWED_ORIGINS: " https://a.cl , https://b.cl ",
      NODE_ENV: "production",
    });
    expect(p.has("https://a.cl")).toBe(true);
    expect(p.has("https://b.cl")).toBe(true);
  });

  it("un valor mal formado se ignora y NO abre el CORS", () => {
    const p = construirOrigenesPermitidos({
      CORS_ALLOWED_ORIGINS: "esto no es una url,://roto, ,",
      NODE_ENV: "production",
    });
    // «esto no es una url» sí es interpretable como host y entra como
    // `https://esto no es una url`… no: `new URL` la rechaza. Lo que importa es
    // que ninguna entrada rota produzca un comodín ni reviente el arranque.
    expect(p.has("*")).toBe(false);
    for (const o of p) expect(o.startsWith("http")).toBe(true);
  });

  it("localhost entra fuera de producción y NO en producción", () => {
    const fuera = construirOrigenesPermitidos({ NODE_ENV: "development" });
    expect(fuera.has("http://localhost:3000")).toBe(true);

    const dentro = construirOrigenesPermitidos({ NODE_ENV: "production" });
    expect(dentro.has("http://localhost:3000")).toBe(false);
    expect(dentro.has("http://127.0.0.1:3000")).toBe(false);
  });

  it("sin nada configurado, en producción la lista queda VACÍA", () => {
    // Fallo cerrado: mejor que no entre nadie a que entre cualquiera.
    expect(construirOrigenesPermitidos({ NODE_ENV: "production" }).size).toBe(0);
  });
});

describe("decidir un origen", () => {
  const permitidos = construirOrigenesPermitidos({
    APP_BASE_URL: PROPIO,
    NODE_ENV: "production",
  });

  it("sin Origin se permite: es same-origin, curl o SSR", () => {
    expect(decidirOrigen(undefined, permitidos)).toEqual({
      permitido: true,
      motivo: "sin-origen",
    });
  });

  it("el origen propio entra", () => {
    expect(decidirOrigen(PROPIO, permitidos).permitido).toBe(true);
  });

  it("un origen ajeno NO entra, y se rechaza sin error", () => {
    // Éste es el corazón de #174: el rechazo es una decisión, no una excepción.
    // Con `new Error(...)` el filtro global lo convertía en 500 y `/health`
    // —que es público— se caía por llevar una cabecera Origin.
    const d = decidirOrigen("https://evil.example.com", permitidos);
    expect(d.permitido).toBe(false);
    expect(d.motivo).toBe("fuera-de-la-lista");
  });

  it("ni por sufijo, ni por prefijo, ni con «null»", () => {
    // `https://plataforma.vinculaterritorio.cl.evil.com` contiene el dominio
    // propio como prefijo. Si la comprobación fuera `includes`, entraría.
    for (const impostor of [
      "https://plataforma.vinculaterritorio.cl.evil.com",
      "https://evil.com/plataforma.vinculaterritorio.cl",
      "http://plataforma.vinculaterritorio.cl",
      "null",
      "",
    ]) {
      const d = decidirOrigen(impostor, permitidos);
      if (impostor === "") {
        // La cadena vacía es «sin Origin», no un origen a validar.
        expect(d.permitido).toBe(true);
      } else {
        expect(d.permitido, `«${impostor}» no debería entrar`).toBe(false);
      }
    }
  });

  it("http y https del mismo host son orígenes distintos", () => {
    expect(decidirOrigen("http://plataforma.vinculaterritorio.cl", permitidos).permitido).toBe(
      false,
    );
  });
});

describe("el cableado de main.ts, que ninguna prueba ejecuta", () => {
  /*
   * Estas dos comprobaciones son de código fuente y no de comportamiento, y eso
   * es deliberado: `main.ts` sólo corre en el arranque real. La función de
   * arriba puede quedar perfecta y el `bootstrap` seguir tirando un `Error`, que
   * es exactamente el defecto que llegó a producción (#174). Lo que se vigila
   * aquí es que el cableado no se desvíe de la decisión.
   */
  it("el rechazo de CORS NO construye un Error", () => {
    const bloque = codigo.slice(codigo.indexOf("app.enableCors("), codigo.indexOf("setGlobalPrefix"));
    expect(bloque).toContain("decidirOrigen");
    expect(bloque, "un Error aquí vuelve a convertir el rechazo en 500").not.toMatch(
      /callback\(\s*new Error/,
    );
    expect(bloque).toContain("callback(null, false)");
  });

  it("nunca se refleja cualquier origen", () => {
    // `origin: true` reflejaría el Origin recibido, y junto a
    // `credentials: true` eso es abrir el API a cualquier sitio.
    const bloque = codigo.slice(codigo.indexOf("app.enableCors("), codigo.indexOf("setGlobalPrefix"));
    expect(bloque).not.toMatch(/origin:\s*true/);
    expect(bloque).not.toMatch(/origin:\s*["'`]\*/);
  });

  it("CSP y X-Frame-Options dicen lo mismo", () => {
    // Decían cosas distintas: XFO `DENY` y CSP `frame-ancestors 'self'` por
    // omisión. Gana CSP, así que el efecto era más laxo que lo declarado (#178).
    expect(codigo).toContain("frameAncestors");
    expect(codigo).toMatch(/frameAncestors:\s*\["'none'"\]/);
    expect(codigo).toMatch(/frameguard:\s*\{\s*action:\s*'deny'/);
  });

  it("X-Correlation-Id se admite en la petición y se expone en la respuesta", () => {
    // Sin exponerla, el identificador viaja y `fetch` lo devuelve vacío desde
    // otro origen: el mismo defecto que ya costó las tres de paginación.
    expect(codigo).toMatch(/allowedHeaders:[^\]]*X-Correlation-Id/);
    expect(codigo).toMatch(/exposedHeaders:[^\]]*X-Correlation-Id/);
  });
});
