/**
 * LEARN-011 (#178): lo que el API escribe al arrancar sobre su configuración.
 *
 * La versión anterior de este archivo copiaba la lógica dentro de la prueba y
 * llamaba ella misma a `console.log`: medía la copia, no `main.ts`, y además
 * caía porque `vi.restoreAllMocks()` desarmaba los espías tras la primera
 * prueba. Ahora mide `lineasDeArranque`, que es lo que `bootstrap()` usa.
 */
import { describe, it, expect } from "vitest";
import { lineasDeArranque, urlDeBaseSinCredenciales } from "./arranque-config";

describe("lineasDeArranque — configuración al arrancar, sin credenciales", () => {
  it("la URL de la base sale sin usuario ni contraseña", () => {
    const { log } = lineasDeArranque({
      DATABASE_URL: "postgresql://vt_app:secreta@db.interno:5432/vt",
      NODE_ENV: "production",
      PGSSLMODE: "require",
    });
    const todo = log.join("\n");
    expect(todo).toContain("[build] database_url=postgresql://***@db.interno:5432/vt");
    expect(todo).not.toContain("secreta");
    expect(todo).not.toContain("vt_app");
  });

  it("una contraseña con arroba no deja un trozo en el log", () => {
    const linea = urlDeBaseSinCredenciales("postgresql://vt_app:p@ss@db.interno:5432/vt");
    expect(linea).not.toContain("ss@");
    expect(linea).not.toContain("p@");
  });

  it("una URL que no se puede leer no se escribe", () => {
    expect(urlDeBaseSinCredenciales("no es una url con clave123")).toBe("(no se pudo leer)");
  });

  it("escribe entorno y pgsslmode", () => {
    const { log } = lineasDeArranque({ NODE_ENV: "staging", PGSSLMODE: "allow" });
    expect(log).toContain("[build] environment=staging");
    expect(log).toContain("[build] pgsslmode=allow");
  });

  it("avisa si producción o staging arrancan con PGSSLMODE=disable", () => {
    expect(lineasDeArranque({ NODE_ENV: "production", PGSSLMODE: "disable" }).error).toEqual([
      "[ERROR] PGSSLMODE=disable in production environment — SSL verification disabled!",
    ]);
    expect(lineasDeArranque({ NODE_ENV: "staging", PGSSLMODE: "disable" }).error).toHaveLength(1);
  });

  it("no avisa con require, ni en desarrollo", () => {
    expect(lineasDeArranque({ NODE_ENV: "production", PGSSLMODE: "require" }).error).toEqual([]);
    expect(lineasDeArranque({ NODE_ENV: "development", PGSSLMODE: "disable" }).error).toEqual([]);
  });

  it("sin variables, dice los valores por defecto", () => {
    const { log } = lineasDeArranque({});
    expect(log).toContain("[build] environment=development");
    expect(log).toContain("[build] database_url=(not set)");
    expect(log).toContain("[build] pgsslmode=not set");
  });
});
