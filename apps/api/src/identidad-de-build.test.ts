/**
 * De dónde sale el commit que publica `/health` y anuncia el arranque — #237.
 *
 * Lo que se fija: el fichero horneado en la imagen manda sobre la variable del
 * servicio (así una vuelta atrás desde el panel de Railway no miente), pero sólo
 * si trae un SHA; y nada que no sea un SHA sale nunca, venga de donde venga.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FICHERO_DE_COMMIT, commitDeBuild, comoSha } from "./identidad-de-build";

const NUEVO = "a".repeat(40);
const VIEJO = "b".repeat(40);
const sinFichero = () => null;
const conFichero = (contenido: string) => (ruta: string) =>
  ruta === FICHERO_DE_COMMIT ? contenido : null;

describe("#237 · identidad del build", () => {
  it("el fichero de la imagen manda sobre la variable: una vuelta atrás no miente", () => {
    // Imagen vieja (fichero = VIEJO) con la variable del servicio ya en NUEVO.
    expect(commitDeBuild({ VT_COMMIT: NUEVO }, conFichero(`${VIEJO}\n`))).toBe(VIEJO);
  });

  it("sin fichero, o con el fichero en `desconocido`, manda la variable", () => {
    expect(commitDeBuild({ VT_COMMIT: NUEVO }, sinFichero)).toBe(NUEVO);
    expect(commitDeBuild({ VT_COMMIT: NUEVO }, conFichero("desconocido\n"))).toBe(NUEVO);
    expect(commitDeBuild({ VT_COMMIT: ` ${NUEVO.slice(0, 7)}\n` }, sinFichero)).toBe(NUEVO.slice(0, 7));
  });

  it("sin ninguna de las dos, null: nunca un valor inventado", () => {
    expect(commitDeBuild({}, sinFichero)).toBeNull();
    expect(commitDeBuild({ VT_COMMIT: "" }, conFichero(""))).toBeNull();
    expect(commitDeBuild({ VT_COMMIT: "desconocido" }, conFichero("desconocido"))).toBeNull();
  });

  it("sólo SHA hexadecimal en minúsculas de 7 a 40: todo lo demás es null", () => {
    for (const malo of [
      "abc1234-sucio",
      "ABCDEF1",
      "abc123", // 6
      "a".repeat(41),
      "abc1234 NODE_ENV=production",
      "abc1234\nX-Inyectada: 1",
      "<script>alert(1)</script>",
      "g".repeat(40),
    ]) {
      expect(comoSha(malo), JSON.stringify(malo)).toBeNull();
      expect(commitDeBuild({ VT_COMMIT: malo }, conFichero(malo)), JSON.stringify(malo)).toBeNull();
    }
    expect(comoSha(undefined)).toBeNull();
    expect(comoSha(40 as unknown)).toBeNull();
  });

  it("el fichero es apps/api/.vt-commit, que es donde lo escribe el Dockerfile", () => {
    expect(FICHERO_DE_COMMIT.replace(/\\/g, "/")).toMatch(/\/apps\/api\/\.vt-commit$/);
    // Y el Dockerfile de producción (railway.json → `Dockerfile`) lo escribe ahí,
    // DESPUÉS de copiar apps/api: al revés, el COPY lo pisaría o no existiría.
    const dockerfile = readFileSync(join(__dirname, "..", "..", "..", "Dockerfile"), "utf8");
    const copia = dockerfile.indexOf("COPY apps/api ./apps/api");
    const escritura = dockerfile.indexOf("> /app/apps/api/.vt-commit");
    expect(copia).toBeGreaterThan(-1);
    expect(escritura).toBeGreaterThan(copia);
    // Y queda de root y de sólo lectura DESPUÉS del `chown -R node:node /app`:
    // al revés, el proceso podría reescribirlo en ejecución (ataque de QA a 19dd393).
    const chownNode = dockerfile.indexOf("RUN chown -R node:node /app");
    const sellado = dockerfile.search(
      /RUN chown root:root \/app\/apps\/api\/\.vt-commit && chmod 0444 \/app\/apps\/api\/\.vt-commit/,
    );
    expect(chownNode).toBeGreaterThan(escritura);
    expect(sellado).toBeGreaterThan(chownNode);
    expect(sellado).toBeLessThan(dockerfile.indexOf("USER node"));
  });
});
