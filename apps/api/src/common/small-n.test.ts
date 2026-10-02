import { describe, expect, it } from "vitest";
import { K_SMALL_N, celdaPublicable, suprimirConComplemento, umbralSmallN, agruparBajoUmbral } from "./small-n";

describe("small-N: k = 5 (P-16, #245)", () => {
  it("k es 5", () => {
    expect(K_SMALL_N).toBe(5);
    expect(umbralSmallN({})).toBe(5);
  });

  it("frontera k-1 / k / k+1: 4 se calla, 5 y 6 se publican", () => {
    expect(celdaPublicable(4, 5)).toBeNull();
    expect(celdaPublicable(5, 5)).toBe(5);
    expect(celdaPublicable(6, 5)).toBe(6);
  });

  it("complementaria: con UNA escondida se esconde también la publicada menor (empate: la primera)", () => {
    const r = suprimirConComplemento(
      [
        { region: "A", total: 7 },
        { region: "B", total: 5 },
        { region: "C", total: 3 },
        { region: "D", total: 5 },
      ],
      5,
    );
    expect(r.map((c) => c.total)).toEqual([7, null, null, 5]);
  });

  it("complementaria: con cero escondidas no toca nada; una celda sola se calla", () => {
    expect(suprimirConComplemento([{ total: 5 }, { total: 6 }], 5).map((c) => c.total)).toEqual([5, 6]);
    expect(suprimirConComplemento([{ total: 3 }], 5).map((c) => c.total)).toEqual([null]);
  });

  it("complementaria: dos escondidas que suman k o más ya no necesitan complemento", () => {
    // 3 + 2 = 5: la resta sólo da la suma, y esa suma alcanza k.
    expect(
      suprimirConComplemento([{ total: 3 }, { total: 2 }, { total: 9 }], 5).map((c) => c.total),
    ).toEqual([null, null, 9]);
  });

  it("complementaria: varias escondidas que suman MENOS de k también se complementan (dictamen BI H-01)", () => {
    // 1 + 2 = 3 < 5: restando al total se sabe que entre las dos hay 3. Antes se
    // dejaba pasar; ahora se esconde además la publicada menor.
    expect(
      suprimirConComplemento([{ total: 1 }, { total: 2 }, { total: 9 }], 5).map((c) => c.total),
    ).toEqual([null, null, null]);
    // El caso que lo destapó: 1 + 1 = 2, y cada una vale exactamente 1.
    expect(
      suprimirConComplemento([{ total: 1 }, { total: 1 }, { total: 6 }, { total: 8 }], 5).map((c) => c.total),
    ).toEqual([null, null, null, 8]);
  });

  it("complementaria: lo escondido reúne siempre dos o más celdas que suman al menos k, o no se publica nada", () => {
    const casos = [[1, 1, 1, 2, 5], [4, 9, 12], [1, 6], [2, 2, 2], [1, 1, 1, 1, 7, 7], [3, 3, 20]];
    for (const totales of casos) {
      const r = suprimirConComplemento(totales.map((total) => ({ total })), 5);
      const escondidas = totales.filter((_, i) => r[i]!.total === null);
      const publicadas = r.filter((c) => c.total !== null);
      if (escondidas.length === 0) continue;
      const cumple = escondidas.length >= 2 && escondidas.reduce((a, b) => a + b, 0) >= 5;
      expect(cumple || publicadas.length === 0, `falla con ${totales.join("+")}`).toBe(true);
    }
  });

  it("la variable sólo endurece", () => {
    expect(umbralSmallN({ VT_SMALL_N_THRESHOLD: "3" })).toBe(5);
    expect(umbralSmallN({ VT_SMALL_N_THRESHOLD: "9" })).toBe(9);
  });
});

describe("agruparBajoUmbral: agregar hacia arriba sin dejar una celda reconstruible", () => {
  const c = (...ns: number[]) => ns.map((total, i) => ({ id: i, total }));

  it("nada bajo k: sin resto", () => {
    expect(agruparBajoUmbral(c(9, 5), 5)).toEqual({ visibles: c(9, 5), resto: null });
  });

  it("dos bajo k que suman k: se publican agrupadas", () => {
    const r = agruparBajoUmbral(c(9, 3, 2), 5);
    expect(r.visibles.map((x) => x.total)).toEqual([9]);
    expect(r.resto).toEqual({ celdas: 2, total: 5 });
  });

  it.each([1, 2, 3, 4])("una sola celda de n=%i bajo k=5 nunca sale con su número", (n) => {
    const r = agruparBajoUmbral(c(12, 8, n), 5);
    expect(r.visibles.map((x) => x.total)).toEqual([12]);
    expect(r.resto).toEqual({ celdas: 2, total: 8 + n });
  });

  it("varias que no suman k: absorben la publicada más pequeña", () => {
    const r = agruparBajoUmbral(c(12, 6, 2, 1), 5);
    expect(r.visibles.map((x) => x.total)).toEqual([12]);
    expect(r.resto).toEqual({ celdas: 3, total: 9 });
  });

  it("sin publicadas que absorber: el resto existe y no dice cuánto", () => {
    expect(agruparBajoUmbral(c(3), 5).resto).toEqual({ celdas: 1, total: null });
    expect(agruparBajoUmbral(c(2, 1), 5).resto).toEqual({ celdas: 2, total: null });
  });

  it("no toca el arreglo recibido", () => {
    const entrada = c(12, 8, 3);
    agruparBajoUmbral(entrada, 5);
    expect(entrada.map((x) => x.total)).toEqual([12, 8, 3]);
  });
});
