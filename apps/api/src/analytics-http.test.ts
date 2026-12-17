/**
 * HTTP mínimo de `/analytics/*` y cálculos de estadística (importados).
 */
import { describe, expect, it } from "vitest";
import {
  detectarAnomalias,
  indiceBrecha,
  p50,
  p90,
  priorizarDesafio,
} from "./modules/analytics/estadistica";

describe("analytics · cálculos (fase 3)", () => {
  it("p50 y p90 sobre serie conocida", () => {
    const v = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(p50(v)).toBe(5.5);
    expect(p90(v)).toBeGreaterThanOrEqual(9);
  });

  it("índice de brecha y priorización son transparentes", () => {
    expect(indiceBrecha(10, 1, 60)).toBeGreaterThan(40);
    const p = priorizarDesafio({
      urgencia: "alta",
      antiguedadDias: 45,
      beneficiarios: 50,
      afinidadMatching: 0.7,
    });
    expect(p.puntaje).toBeGreaterThan(40);
    expect(p.factores).toHaveLength(4);
  });

  it("detecta anomalías en serie", () => {
    const alertas = detectarAnomalias([
      { periodo: "a", valor: 5 },
      { periodo: "b", valor: 5 },
      { periodo: "c", valor: 5 },
      { periodo: "d", valor: 5 },
      { periodo: "e", valor: 5 },
      { periodo: "f", valor: 80 },
    ]);
    expect(alertas.some((a) => a.tipo === "pico")).toBe(true);
  });
});
