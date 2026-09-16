import { describe, it, expect } from "vitest";
import { canonRegion, REGIONES } from "./regionesChile";

describe("canonRegion", () => {
  it("casa el nombre exacto de cada una de las 16", () => {
    for (const r of REGIONES) expect(canonRegion(r)).toBe(r);
  });

  it("ignora tildes y mayúsculas (texto libre del backend)", () => {
    expect(canonRegion("nuble")).toBe("Ñuble");
    expect(canonRegion("BIOBIO")).toBe("Biobío");
    // «la» NO es palabra de relleno que se quite: hay que traerla para casar.
    expect(canonRegion("la araucania")).toBe("La Araucanía");
  });

  it("quita «región/de/del» — y DESPUÉS de despojar tildes, no antes", () => {
    // Si las palabras se quitaran ANTES que las combinantes, «Regió́n» llevaría
    // una combinante entre la o y la n, «region» literal no casaría, y «Región
    // del Biobío» caería a «regionbiobio». Es la regresión que estos casos fijan.
    expect(canonRegion("Región del Biobío")).toBe("Biobío");
    expect(canonRegion("Región de Los Ríos")).toBe("Los Ríos");
    expect(canonRegion("Region Metropolitana")).toBe("Metropolitana");
  });

  it("devuelve null para lo que no casa, para null y para vacío", () => {
    expect(canonRegion("Marte")).toBeNull();
    expect(canonRegion(null)).toBeNull();
    expect(canonRegion(undefined)).toBeNull();
    expect(canonRegion("")).toBeNull();
  });
});
