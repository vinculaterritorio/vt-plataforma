import { describe, expect, it } from "vitest";
import { K_SMALL_N, celdaPublicable, suprimirConComplemento, umbralSmallN } from "./small-n";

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

  it("complementaria: con cero o con dos escondidas no toca nada; una celda sola tampoco", () => {
    expect(suprimirConComplemento([{ total: 5 }, { total: 6 }], 5).map((c) => c.total)).toEqual([5, 6]);
    expect(
      suprimirConComplemento([{ total: 1 }, { total: 2 }, { total: 9 }], 5).map((c) => c.total),
    ).toEqual([null, null, 9]);
    expect(suprimirConComplemento([{ total: 3 }], 5).map((c) => c.total)).toEqual([null]);
  });

  it("la variable sólo endurece", () => {
    expect(umbralSmallN({ VT_SMALL_N_THRESHOLD: "3" })).toBe(5);
    expect(umbralSmallN({ VT_SMALL_N_THRESHOLD: "9" })).toBe(9);
  });
});
