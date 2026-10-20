/**
 * #388 (0113, CONTRA O-6): trinquete estático. `withPlatformScope` declara el
 * alcance de plataforma, y con él la base deja escribir el nombre legal, el
 * tipo y la región de cualquier organización y darlas de alta. La base exige
 * además que la identidad administre la plataforma (dos barreras), pero la
 * primera es el guard: cada uso de `withPlatformScope` en el API tiene que
 * estar en un manejador cuya política más cercana hacia arriba sea
 * `@RequirePolicy("platform.admin")`. Un uso nuevo en otra ruta, o fuera de un
 * controlador, pone esto en rojo.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const RAIZ = join(__dirname);

const fuentes = (): string[] => {
  const salida: string[] = [];
  const recorrer = (d: string) => {
    // Las rutas salen de __dirname y de lo que devuelve el propio directorio
    // de fuentes: no hay entrada externa.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      if (statSync(p).isDirectory()) recorrer(p);
      else if (p.endsWith(".ts") && !p.endsWith(".test.ts")) salida.push(p);
    }
  };
  recorrer(RAIZ);
  return salida;
};

describe("#388 · withPlatformScope sólo bajo @RequirePolicy(\"platform.admin\")", () => {
  it("cada uso tiene como política más cercana platform.admin", () => {
    const usos: { donde: string; politica: string | null }[] = [];
    for (const f of fuentes()) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      const lineas = readFileSync(f, "utf8").split("\n");
      lineas.forEach((l, i) => {
        if (!/\bwithPlatformScope\(/.test(l)) return;
        let politica: string | null = null;
        for (let j = i; j >= 0; j--) {
          const m = lineas[j]!.match(/@RequirePolicy\("([^"]+)"\)/);
          if (m) {
            politica = m[1]!;
            break;
          }
        }
        usos.push({ donde: `${relative(RAIZ, f)}:${i + 1}`, politica });
      });
    }
    // Hoy son tres: el alta, la importación y la edición de /admin/organizations.
    expect(usos.length, "se encontraron los usos de withPlatformScope").toBeGreaterThanOrEqual(3);
    // `organization.manage` vale lo mismo que `platform.admin` mientras ningún
    // rol de organización la administre (#342, L-196): el guard la concede sólo
    // a la plataforma si `ROLES_DE_ORGANIZACION_QUE_ADMINISTRAN` está vacía.
    // Si alguien le añade un rol, esta excepción se cae sola y el trinquete
    // vuelve a exigir platform.admin (#391, `PUT /organizations/mine/cobertura`).
    const guard = readFileSync(join(RAIZ, "guards/policy.guard.ts"), "utf8");
    const soloPlataforma = /ROLES_DE_ORGANIZACION_QUE_ADMINISTRAN:\s*readonly string\[\]\s*=\s*\[\s*\];/.test(guard);
    const admitidas = new Set(soloPlataforma ? ["platform.admin", "organization.manage"] : ["platform.admin"]);
    const fuera = usos
      .filter((u) => !admitidas.has(u.politica ?? ""))
      .map((u) => `${u.donde} (${u.politica ?? "sin política"})`);
    expect(fuera, "withPlatformScope fuera de una ruta platform.admin").toEqual([]);
  });
});
