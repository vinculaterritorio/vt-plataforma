import { describe, it, expect } from "vitest";
import { crearCanon } from "./regionesChile";
import { CATALOGO_REGIONES } from "@/mocks/catalogo-territorial";

/*
 * El canonizador ya no lleva las regiones dentro: se le pasa el catálogo, que en
 * el producto llega del API. Aquí se le pasa el de prueba, que tiene la misma
 * forma. Lo que estas pruebas fijan no ha cambiado: cómo se normaliza el texto
 * libre del backend, que es lo único de todo esto que es del frontend.
 */
const canonRegion = crearCanon(CATALOGO_REGIONES);

describe("canonRegion", () => {
  it("casa el nombre exacto de cada una de las 16", () => {
    for (const r of CATALOGO_REGIONES) expect(canonRegion(r.nombreCorto)).toBe(r.nombreCorto);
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

  it("el CÓDIGO oficial también casa: una región puede venir ya resuelta", () => {
    // El API devuelve la región por nombre, pero una organización con comuna
    // declarada la trae resuelta desde el catálogo. Aceptar las dos formas evita
    // que el mismo territorio caiga en dos sitios según de dónde venga.
    expect(canonRegion("16")).toBe("Ñuble");
    expect(canonRegion("13")).toBe("Metropolitana");
  });

  it("devuelve null para lo que no casa, para null y para vacío", () => {
    expect(canonRegion("Marte")).toBeNull();
    expect(canonRegion(null)).toBeNull();
    expect(canonRegion(undefined)).toBeNull();
    expect(canonRegion("")).toBeNull();
  });
});
