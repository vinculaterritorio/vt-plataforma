/**
 * El canario del esquema — #175.
 *
 * La regla se ejerce sin base a propósito: lo que hay que poder probar es
 * «¿esto distingue una base migrada de una vacía?», y eso es una decisión, no
 * una consulta. La consulta la hace el controlador de salud.
 */
import { describe, it, expect, vi } from "vitest";
import { TABLAS_MINIMAS, evaluarEsquema } from "./esquema-minimo";

describe("evaluar el esquema mínimo", () => {
  it("con las siete presentes, está completo", () => {
    expect(evaluarEsquema(TABLAS_MINIMAS)).toEqual({ completo: true, faltan: [] });
  });

  it("una base VACÍA no pasa, y es el caso que motiva todo esto", () => {
    // El 17-09-2026 `/health` decía `base-de-datos: ok` sobre una base que podía
    // estar vacía, porque hacía `SELECT 1`. Éste es el lado que faltaba.
    const v = evaluarEsquema([]);
    expect(v.completo).toBe(false);
    expect(v.faltan).toEqual([...TABLAS_MINIMAS]);
  });

  it("falta UNA y ya no está completo", () => {
    // Nada de «casi migrada»: o están las siete o el API no puede atender.
    for (const quitada of TABLAS_MINIMAS) {
      const v = evaluarEsquema(TABLAS_MINIMAS.filter((t) => t !== quitada));
      expect(v.completo, `sin «${quitada}» debería estar incompleto`).toBe(false);
      expect(v.faltan).toEqual([quitada]);
    }
  });

  it("tablas de sobra no molestan", () => {
    // Producción tiene 69 tablas y una más que el árbol local
    // (`vt_schema_migration`). Lo que se mide es que estén las mínimas, no que
    // no haya otras.
    const v = evaluarEsquema([...TABLAS_MINIMAS, "vt_schema_migration", "capability", "project"]);
    expect(v.completo).toBe(true);
  });

  it("el nombre se compara sin distinguir mayúsculas", () => {
    expect(evaluarEsquema(TABLAS_MINIMAS.map((t) => t.toUpperCase())).completo).toBe(true);
  });

  it("las siete cubren el recorrido entero, no una capa", () => {
    // Si alguien recorta esta lista a «person» y ya, el canario deja de serlo:
    // una base con la mitad del esquema pasaría. Las siete sostienen ingreso,
    // contexto, dato y rastro.
    expect(TABLAS_MINIMAS).toContain("vt_session"); // ingreso
    expect(TABLAS_MINIMAS).toContain("membership"); // contexto
    expect(TABLAS_MINIMAS).toContain("need"); // dato
    expect(TABLAS_MINIMAS).toContain("audit_event"); // rastro
    expect(TABLAS_MINIMAS.length).toBeGreaterThanOrEqual(7);
  });

  it("todas existen de verdad en las migraciones del repositorio", () => {
    // Una lista con un nombre inventado pondría la salud en rojo para siempre y
    // nadie sabría por qué. Se comprueba contra el DDL, no contra la memoria.
    const { readdirSync, readFileSync } = require("node:fs") as typeof import("node:fs");
    const { resolve } = require("node:path") as typeof import("node:path");
    const dir = resolve(import.meta.dirname, "../../../db/migrations");
    const ddl = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .map((f) => readFileSync(resolve(dir, f), "utf8"))
      .join("\n");

    for (const tabla of TABLAS_MINIMAS) {
      expect(
        // `tabla` sale de TABLAS_MINIMAS, una lista constante de identificadores; sin entrada externa.
        // eslint-disable-next-line security/detect-non-literal-regexp
        new RegExp(`CREATE TABLE (IF NOT EXISTS )?${tabla}\\b`, "i").test(ddl),
        `«${tabla}» no se crea en ninguna migración`,
      ).toBe(true);
    }
  });
});

/**
 * Y que el controlador de salud lo USE, que es distinto de que la regla exista.
 *
 * Sin esto, `evaluarEsquema` puede quedar perfecta y `/health` seguir haciendo
 * `SELECT 1`. Se simula la consulta para poder poner la base en el estado que
 * importa —viva pero sin esquema— sin necesitar una base vacía de verdad.
 */
describe("la salud afirma el esquema, no sólo la conexión", () => {
  it("base viva y SIN esquema → caido, y lo dice sin nombrar tablas", async () => {
    vi.resetModules();
    vi.doMock("./db/pool", () => ({
      hayBaseDeDatos: () => true,
      // La conexión responde; simplemente no hay ninguna de las siete.
      consultar: async () => [],
    }));
    const { HealthController, olvidarSalud } = await import("./controllers/health.controller");
    olvidarSalud();

    const avisos: string[] = [];
    const espia = vi.spyOn(console, "error").mockImplementation((...p: unknown[]) => {
      avisos.push(p.map(String).join(" "));
    });

    let cuerpo: any;
    let codigo = 0;
    const res: any = {
      status(c: number) {
        codigo = c;
        return res;
      },
      json(c: unknown) {
        cuerpo = c;
      },
    };
    await new HealthController().ready(res);
    espia.mockRestore();

    const base = cuerpo.comprobaciones.find((c: any) => c.nombre === "base-de-datos");
    expect(base.estado, "una base sin esquema no puede decir ok").toBe("caido");
    expect(base.nota).toBe("esquema incompleto");
    // 503 y no 500: el servicio no está roto, no puede atender todavía.
    expect(codigo).toBe(503);

    // El cliente no ve nombres de tabla; el servidor sí sabe cuáles faltan.
    expect(JSON.stringify(cuerpo)).not.toContain("vt_session");
    expect(avisos.join(" ")).toContain("vt_session");
    expect(avisos.join(" ")).toContain("DATABASE_URL");

    vi.doUnmock("./db/pool");
    vi.resetModules();
  });
});
