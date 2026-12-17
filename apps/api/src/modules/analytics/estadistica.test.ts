import { describe, expect, it } from "vitest";
import {
  detectarAnomalias,
  histograma,
  histogramaNotas,
  indiceBrecha,
  mesesDeVentana,
  p50,
  p75,
  p90,
  percentil,
  priorizarDesafio,
  variacionPorcentual,
} from "./estadistica";

describe("percentil / p50 / p75 / p90", () => {
  it("vacío → null", () => {
    expect(percentil([], 50)).toBeNull();
    expect(p50([])).toBeNull();
  });

  it("un solo valor", () => {
    expect(p50([7])).toBe(7);
    expect(p90([7])).toBe(7);
  });

  it("serie impar clásica", () => {
    const v = [1, 2, 3, 4, 5];
    expect(p50(v)).toBe(3);
    expect(p75(v)).toBe(4);
  });

  it("p90 interpolado", () => {
    const v = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    const r = p90(v);
    expect(r).not.toBeNull();
    expect(r!).toBeGreaterThanOrEqual(90);
    expect(r!).toBeLessThanOrEqual(100);
  });

  it("ignora no finitos", () => {
    expect(p50([1, Number.NaN, 3])).toBe(2);
  });
});

describe("histograma", () => {
  it("sin datos: bins en cero", () => {
    const h = histograma([], 4);
    expect(h).toHaveLength(4);
    expect(h.every((b) => b.cantidad === 0)).toBe(true);
  });

  it("reparte valores en tramos enteros uniformes", () => {
    const h = histograma([1, 2, 3, 4, 5, 6, 7, 8], 4);
    expect(h.reduce((a, b) => a + b.cantidad, 0)).toBe(8);
    // Bordes enteros: no colapsan a «6–6»
    expect(h.every((b) => Number.isInteger(b.desde) && Number.isInteger(b.hasta))).toBe(true);
    expect(h.every((b) => b.hasta > b.desde)).toBe(true);
  });
});

describe("histogramaNotas", () => {
  it("usa tramos chilenos fijos", () => {
    const h = histogramaNotas([3.5, 4.2, 5.5, 6.1, 6.8, 7]);
    expect(h.map((b) => b.etiqueta)).toEqual(["1,0–3,9", "4,0–4,9", "5,0–5,9", "6,0–7,0"]);
    expect(h.reduce((a, b) => a + b.cantidad, 0)).toBe(6);
    expect(h[3]!.cantidad).toBe(3);
  });
});

describe("indiceBrecha", () => {
  it("sin demanda ni oferta → 0", () => {
    expect(indiceBrecha(0, 0, null)).toBe(0);
  });

  it("alta demanda baja oferta y espera larga → alto", () => {
    const i = indiceBrecha(20, 2, 90);
    expect(i).toBeGreaterThan(50);
    expect(i).toBeLessThanOrEqual(100);
  });

  it("equilibrio → bajo", () => {
    expect(indiceBrecha(5, 5, 5)).toBeLessThan(40);
  });
});

describe("priorizarDesafio", () => {
  it("urgencia alta y afinidad suben el puntaje", () => {
    const alto = priorizarDesafio({
      urgencia: "alta",
      antiguedadDias: 60,
      beneficiarios: 100,
      afinidadMatching: 0.9,
    });
    const bajo = priorizarDesafio({
      urgencia: "baja",
      antiguedadDias: 1,
      beneficiarios: null,
      afinidadMatching: null,
    });
    expect(alto.puntaje).toBeGreaterThan(bajo.puntaje);
    expect(alto.factores.length).toBe(4);
    expect(alto.factores.every((f) => f.nombre && f.detalle)).toBe(true);
  });
});

describe("detectarAnomalias", () => {
  it("pocos puntos → sin alertas", () => {
    expect(detectarAnomalias([{ periodo: "a", valor: 1 }])).toEqual([]);
  });

  it("detecta pico claro", () => {
    const serie = [
      { periodo: "1", valor: 10 },
      { periodo: "2", valor: 10 },
      { periodo: "3", valor: 10 },
      { periodo: "4", valor: 10 },
      { periodo: "5", valor: 10 },
      { periodo: "6", valor: 100 },
    ];
    const a = detectarAnomalias(serie);
    expect(a.some((x) => x.tipo === "pico" && x.periodo === "6")).toBe(true);
  });
});

describe("variacionPorcentual y mesesDeVentana", () => {
  it("variación", () => {
    expect(variacionPorcentual(110, 100)).toBe(10);
    expect(variacionPorcentual(0, 0)).toBe(0);
    expect(variacionPorcentual(5, 0)).toBeNull();
  });

  it("ventana", () => {
    expect(mesesDeVentana("3m")).toBe(3);
    expect(mesesDeVentana("todo")).toBe(120);
  });
});
