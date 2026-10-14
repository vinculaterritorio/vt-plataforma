import { describe, expect, it } from "vitest";
import { formatIndicatorValue, indicatorTitle, type Indicator } from "./indicators";

const base = {
  ventana: { tipo: "mes", desde: "", hasta: "" },
  frescura: { corte: "", modo: "live" },
  propuesta: true,
  exclusiones: "",
  fuente: "",
  ambito: { organizationId: "org" },
  grano: "organizacion+tiempo",
  estado: "CALCULABLE-VS01",
  predicado: "",
} as const;

const fila = (x: Partial<Indicator> & { id: string }): Indicator => ({
  ...base,
  numerador: 0,
  denominador: null,
  nCelda: 0,
  ...x,
});

describe("formatIndicatorValue — M-05 sin denominador (#332, inventario §5.4)", () => {
  it("con 0 necesidades creadas dice que no hay, no «0 de 0»", () => {
    const t = formatIndicatorValue(fila({ id: "M-05", numerador: 0, denominador: 0 }));
    expect(t).toBe("Sin necesidades creadas en el mes");
    expect(t).not.toMatch(/0 de 0/);
  });
  it("con necesidades creadas sigue diciendo el cociente", () => {
    expect(formatIndicatorValue(fila({ id: "M-05", numerador: 2, denominador: 5 }))).toBe("2 de 5");
  });
});

describe("formatIndicatorValue — M-08 y M-12 (P-03, #264)", () => {
  it("M-08 sin emitidas dice que no hay, no «0 %»", () => {
    const t = formatIndicatorValue(
      fila({ id: "M-08", numerador: 0, denominador: 0, valor: null, desglose: [] }),
    );
    expect(t).toBe("Sin emisiones registradas en el mes");
    expect(t).not.toMatch(/0\s*%/);
  });

  it("M-08 con emitidas da el porcentaje, el cociente y cada disposición", () => {
    const t = formatIndicatorValue(
      fila({
        id: "M-08",
        numerador: 3,
        denominador: 4,
        valor: 75,
        desglose: [
          { disposicion: "applied", numerador: 1, valor: 25 },
          { disposicion: "applied_edited", numerador: 1, valor: 25 },
          { disposicion: "discarded", numerador: 1, valor: 25 },
        ],
      }),
    );
    expect(t).toContain("75 %");
    expect(t).toContain("3 de 4 emitidas");
    expect(t).toContain("aplicadas con edición 25 %");
    expect(t).toContain("descartadas 25 %");
  });

  it("M-12 sin admitidos lo dice con palabras; con valor, en días con coma decimal", () => {
    expect(formatIndicatorValue(fila({ id: "M-12", valor: null }))).toBe(
      "Sin desafíos admitidos en el mes",
    );
    expect(formatIndicatorValue(fila({ id: "M-12", numerador: 2.5, valor: 2.5, nCelda: 2 }))).toBe(
      "2,5 días",
    );
  });
});

describe("formatIndicatorValue — M-07 (PROPUESTA, #315)", () => {
  it("sin necesidades creadas dice que no hay, no «0 %»", () => {
    const t = formatIndicatorValue(fila({ id: "M-07", numerador: 0, denominador: 0, valor: null }));
    expect(t).toBe("Sin necesidades creadas en el mes");
    expect(t).not.toMatch(/%/);
  });

  it("con necesidades da el porcentaje y el cociente, con coma decimal", () => {
    expect(
      formatIndicatorValue(fila({ id: "M-07", numerador: 3, denominador: 8, valor: 37.5, nCelda: 8 })),
    ).toBe("37,5 % (3 de 8 necesidades creadas)");
  });

  it("creadas y ninguna asistida SÍ es 0 %: ahí el cero es un dato", () => {
    expect(
      formatIndicatorValue(fila({ id: "M-07", numerador: 0, denominador: 4, valor: 0, nCelda: 4 })),
    ).toBe("0 % (0 de 4 necesidades creadas)");
  });

  it("tiene título propio, no el código a secas", () => {
    expect(indicatorTitle("M-07")).toBe("Uso de la asistencia de IA (% de las necesidades creadas)");
  });
});

describe("formatIndicatorValue — M-06 sin pares", () => {
  it('redondea en español sin presentar una duración positiva como cero (#344)', () => {
    expect(formatIndicatorValue(fila({ id: 'M-06', valor: 3.141592, nCelda: 2 }))).toBe('3,1 días');
    expect(formatIndicatorValue(fila({ id: 'M-06', valor: 0.005784132899305556, nCelda: 2 }))).toBe('Menos de 0,1 días');
    expect(formatIndicatorValue(fila({ id: 'M-06', valor: 0, nCelda: 2 }))).toBe('0 días');
    expect(formatIndicatorValue(fila({ id: 'M-06', numerador: 2.71828, nCelda: 2 }))).toBe('2,7 días');
  });
  it("valor null dice que no hubo pares, no «0 días»", () => {
    const t = formatIndicatorValue(fila({ id: "M-06", numerador: 0, valor: null, nCelda: 0 }));
    expect(t).toBe("Sin pares en el mes");
  });

  it("con pares muestra la mediana", () => {
    expect(formatIndicatorValue(fila({ id: "M-06", numerador: 21, valor: 21, nCelda: 3 }))).toBe("21 días");
  });

  it("un API anterior, sin `valor`, sigue leyéndose por nCelda", () => {
    expect(formatIndicatorValue(fila({ id: "M-06", numerador: 0, nCelda: 0 }))).toBe("Sin pares en el mes");
    expect(formatIndicatorValue(fila({ id: "M-06", numerador: 9, nCelda: 2 }))).toBe("9 días");
  });
});
