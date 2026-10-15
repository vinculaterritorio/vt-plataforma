/**
 * La regla única de la dirección oficial (#314, CONTRA R1 y O3 del 15-10-2026).
 * La usan el alta, la edición y la bitácora; si una de las tres se separa, una
 * URL legítima vuelve a pasar una y a romper otra.
 */
import { describe, it, expect } from "vitest";
import { esUrlDeBitacora, esUrlOficial, problemaDeUrlOficial, urlParaBitacora } from "./url-oficial";

describe("url-oficial", () => {
  it("admite lo que publican las instituciones: arroba en la ruta, consulta, largo", () => {
    for (const v of [
      "https://www.corfo.cl",
      "https://medium.com/@sercotec/fondo",
      "https://www.youtube.com/@corfo",
      "https://www.sercotec.cl/capital-semilla?anio=2026&tramo=1",
      `https://a.cl/${"a".repeat(2000)}`,
    ]) {
      expect(problemaDeUrlOficial(v), v.slice(0, 60)).toBeNull();
    }
  });

  it("rechaza espacios de los dos motores, invisibles, credencial y más de 2048", () => {
    for (const v of [
      "https://a.cl/a b",
      "https://a.cl/a\u0085b",
      "https://a.cl/a\u00a0b",
      "https://a.cl/a\u200bb",
      "https://a.cl/a\u2028b",
      "https://a.cl/a\u0000b",
      "https://a.cl/a\ufeffb",
      "https://ana@a.cl/x",
      "https://ana:clave@a.cl/x",
      `https://a.cl/${"a".repeat(2100)}`,
      "ftp://a.cl/x",
      "https://",
    ]) {
      expect(esUrlOficial(v), JSON.stringify(v).slice(0, 60)).toBe(false);
      expect(problemaDeUrlOficial(v)).not.toMatch(/officialUrl|previousUrl|audit|CHECK/);
    }
  });

  it("a la bitácora va esquema, host y ruta: ni consulta ni fragmento (O3)", () => {
    const v = "https://www.sercotec.cl/fondo?email=ana.perez%40gmail.com&rut=12345678-9&token=eyJ#s";
    expect(urlParaBitacora(v)).toBe("https://www.sercotec.cl/fondo");
    expect(urlParaBitacora("https://www.sercotec.cl/")).toBe("https://www.sercotec.cl");
    expect(esUrlDeBitacora(urlParaBitacora(v))).toBe(true);
    expect(esUrlDeBitacora(v)).toBe(false);
  });

  it("una URL guardada antes de la regla va sólo con su host; si ni eso, nada", () => {
    expect(urlParaBitacora("https://ana:clave@sercotec.cl/vieja")).toBe("https://sercotec.cl");
    expect(urlParaBitacora("https://sercotec.cl/a\u0085b")).toBe("https://sercotec.cl");
    expect(urlParaBitacora("no es una url")).toBeNull();
  });
});
