/**
 * Ningún fichero `.bak` versionado (deuda T-12 de la épica #4).
 *
 * Hasta el 02-10-2026 había cinco en `apps/api/src/`: pruebas «apartadas» en el
 * merge del 07-09 y un arnés de carga. Un `.bak` versionado es código que nadie
 * compila ni ejecuta y que aun así se lee como si dijera algo del producto: tres
 * de ellos afirmaban sobre una implementación que ya no existe. La historia
 * sigue en git; el árbol no la necesita.
 *
 * Probado por los dos lados: con una lista sintética (el control puede ponerse
 * rojo) y contra el índice real (hoy está verde). `.gitignore` sólo impide que
 * entren por descuido con `git add -A`; quien fuerce `git add -f` cae aquí.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** De una lista de rutas, las que son copias apartadas. */
export function apartados(rutas) {
  return rutas.filter((r) => /\.bak$/i.test(r));
}

test("el control ve un .bak, también en mayúsculas y en subdirectorios", () => {
  assert.deepEqual(
    apartados(["a.ts", "apps/api/src/x.test.ts.bak", "db/y.sql.BAK", "bak/z.ts", "a.bak.ts"]),
    ["apps/api/src/x.test.ts.bak", "db/y.sql.BAK"],
  );
});

test("el índice de git no lleva ningún .bak", () => {
  const rutas = execFileSync("git", ["ls-files"], { cwd: raiz, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\n")
    .filter(Boolean);
  assert.ok(rutas.length > 100, `git ls-files devolvió ${rutas.length} rutas: no se midió nada`);
  assert.deepEqual(apartados(rutas), []);
});

test(".gitignore los excluye, para que no vuelvan con un `git add -A`", () => {
  const lineas = readFileSync(join(raiz, ".gitignore"), "utf8").split(/\r?\n/).map((l) => l.trim());
  assert.ok(lineas.includes("*.bak"), "falta la línea `*.bak` en .gitignore");
});
