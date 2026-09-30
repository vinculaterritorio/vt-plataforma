/**
 * Pruebas de Small-N para conteos territoriales en /network (P-16, #245, #265).
 * Directriz: ENCARGO_AGY.md §3.
 * Probar n=0..4 suprimido y n=5 visible con k=5, y resistencia a reconstrucción.
 */
import { describe, it, expect } from "vitest";
import { aplicarSmallNPorRegion, aplicarSmallNPorComuna } from "./network.service";

describe("P-16 / #265 · Small-N territorial (k=5) en byRegion", () => {
  const regionesPrueba = [
    { region: "Arica y Parinacota", total: 0 },
    { region: "Tarapacá", total: 1 },
    { region: "Antofagasta", total: 2 },
    { region: "Atacama", total: 3 },
    { region: "Coquimbo", total: 4 },
    { region: "Ñuble", total: 5 },
    { region: "Biobío", total: 6 },
    { region: "Metropolitana", total: 42 },
    { region: null, total: 3 }, // Sin comuna/región asignada
  ];

  it("con k=5, n=0..4 queda suprimido y n>=5 queda visible", () => {
    const k = 5;
    const filtrado = aplicarSmallNPorRegion(regionesPrueba, k);

    // n=0..4 deben estar suprimidos
    expect(filtrado.find((r) => r.region === "Arica y Parinacota")).toBeUndefined(); // 0
    expect(filtrado.find((r) => r.region === "Tarapacá")).toBeUndefined(); // 1
    expect(filtrado.find((r) => r.region === "Antofagasta")).toBeUndefined(); // 2
    expect(filtrado.find((r) => r.region === "Atacama")).toBeUndefined(); // 3
    expect(filtrado.find((r) => r.region === "Coquimbo")).toBeUndefined(); // 4
    expect(filtrado.find((r) => r.region === null)).toBeUndefined(); // 3

    // n=5 y n>5 deben estar visibles
    expect(filtrado.find((r) => r.region === "Ñuble")).toEqual({ region: "Ñuble", total: 5 });
    expect(filtrado.find((r) => r.region === "Biobío")).toEqual({ region: "Biobío", total: 6 });
    expect(filtrado.find((r) => r.region === "Metropolitana")).toEqual({
      region: "Metropolitana",
      total: 42,
    });

    expect(filtrado).toHaveLength(3);
  });

  it.each([0, 1, 2, 3, 4])("suprime celda con tamaño exacto n=%i bajo umbral k=5", (n) => {
    const entrada = [{ region: `Region-${n}`, total: n }];
    const resultado = aplicarSmallNPorRegion(entrada, 5);
    expect(resultado, `Celda con n=${n} no debió publicarse`).toHaveLength(0);
  });

  it("publica celda con tamaño exacto n=5 bajo umbral k=5 (borde)", () => {
    const entrada = [{ region: "Region-5", total: 5 }];
    const resultado = aplicarSmallNPorRegion(entrada, 5);
    expect(resultado).toHaveLength(1);
    expect(resultado[0]).toEqual({ region: "Region-5", total: 5 });
  });

  it("sin umbral (undefined) no suprime nada: compatibilidad hacia atrás", () => {
    const resultado = aplicarSmallNPorRegion(regionesPrueba, undefined);
    expect(resultado).toHaveLength(regionesPrueba.length);
  });

  it("con umbral inválido (0, negativo o no numérico) se trata como no configurado", () => {
    expect(aplicarSmallNPorRegion(regionesPrueba, 0)).toHaveLength(regionesPrueba.length);
    expect(aplicarSmallNPorRegion(regionesPrueba, -1)).toHaveLength(regionesPrueba.length);
  });

  it("ataque de reconstrucción: ninguna región con <5 revela su identidad ni conteo", () => {
    const k = 5;
    const filtrado = aplicarSmallNPorRegion(regionesPrueba, k);
    for (const item of filtrado) {
      expect(item.total).toBeGreaterThanOrEqual(k);
    }
  });
});

describe("Small-N por comuna (k=5)", () => {
  it("agrupa comunas con <5 en 'Otras comunas (< 5)'", () => {
    const entrada = [
      { comuna: "Chillán", total: 14 },
      { comuna: "San Carlos", total: 6 },
      { comuna: "Yungay", total: 3 },
      { comuna: "Bulnes", total: 1 },
    ];
    const salida = aplicarSmallNPorComuna(entrada, 5);
    expect(salida).toEqual([
      { comuna: "Chillán", total: 14 },
      { comuna: "San Carlos", total: 6 },
      { comuna: "Otras comunas (< 5)", total: 4 }, // 3 + 1
    ]);
  });
});
