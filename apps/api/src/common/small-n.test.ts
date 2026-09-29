import { describe, expect, it } from "vitest";
import { K_SMALL_N, celdaPublicable, umbralSmallN } from "./small-n";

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

  it("la variable sólo endurece", () => {
    expect(umbralSmallN({ VT_SMALL_N_THRESHOLD: "3" })).toBe(5);
    expect(umbralSmallN({ VT_SMALL_N_THRESHOLD: "9" })).toBe(9);
  });
});
