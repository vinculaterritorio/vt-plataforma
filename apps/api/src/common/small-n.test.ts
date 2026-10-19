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

/*
 * #395 — la prueba de cotas. La regla «dos o más celdas que suman k» NO protege
 * si quien lee conoce la suma S de lo escondido: cada celda escondida vale
 * menos de k, así que con n escondidas cada una queda acotada entre
 * S−(n−1)(k−1) y k−1, y con S = n·(k−1) la cota colapsa a un punto. Estos casos
 * miden esa aritmética contra las funciones REALES: son la especificación
 * ejecutable del residual que el inventario de #395
 * (docs/architecture/INVENTARIO_SMALL_N_TOTALES_395.md) analiza sitio por sitio
 * y la trinquete que la hace visible si alguien publica mañana un total junto
 * a celdas suprimidas con estas funciones. La corrección, cuando un artefacto
 * publica el total, es la de la 0116: total sólo si no hay celdas escondidas.
 */
describe("#395 · cotas: con el total conocido, la garantía se acota", () => {
  const k = 5;

  /**
   * Las cotas que un lector con S conocida puede deducir para las celdas
   * escondidas, aplicando sólo «cada celda vale menos de k» (la regla sólo
   * esconde celdas bajo k; el complemento plegado entra a lo sumo una vez).
   */
  const cotasConocidas = (escondidas: number[], s: number) => {
    const n = escondidas.length;
    return escondidas.map((real) => {
      const inferior = Math.max(1, s - (n - 1) * (k - 1));
      return { real, inferior, superior: k - 1 };
    });
  };

  it("medido en la 0116: real 4/4/4/4 con S = 16 publicada → las cuatro celdas exactas", () => {
    const celdas = [4, 4, 4, 4];
    // Lo que el artefacto publica junto a las celdas: la suma real (S = 16).
    const s = celdas.reduce((a, b) => a + b, 0);
    for (const { real, inferior, superior } of cotasConocidas(celdas, s)) {
      expect(inferior, "la cota inferior alcanza al real").toBe(real);
      expect(superior, "la cota superior alcanza al real").toBe(real);
    }
  });

  it("con n = 2 y S = k + 2, la cota inferior ya se come al 0: un 0 escondido deja de protegerse", () => {
    // S = 7 sobre 2 celdas: cada una ∈ [3, 4]. El mundo «1 + 6» queda fuera por
    // la cota superior, y «0 + 7» queda fuera por la inferior: saber que UNA
    // vale 3 o 4 es casi saberla.
    const s = k + 2;
    const [a, b] = cotasConocidas([3, 4], s);
    expect(a.inferior).toBe(3);
    expect(a.superior).toBe(4);
    expect(b.inferior).toBe(3);
  });

  it("las funciones NUNCA publican la suma: el agujero sólo abre si el llamador la publica", () => {
    // Pin estructural: ninguna salida lleva un campo que sea el total del
    // conjunto. Si alguien añade uno, este caso lo detiene y lo manda al
    // inventario de #395.
    const s1 = suprimirConComplemento([{ total: 1 }, { total: 4 }, { total: 9 }], k);
    for (const celda of s1) expect(Object.keys(celda).sort()).toEqual(["total"]);
    const s2 = agruparBajoUmbral(
      [
        { id: 1, total: 4 },
        { id: 2, total: 4 },
        { id: 3, total: 9 },
      ],
      k,
    );
    for (const celda of s2.visibles) expect(Object.keys(celda).sort()).toEqual(["id", "total"]);
    expect(Object.keys(s2.resto!).sort()).toEqual(["celdas", "total"]);
    // Y el «resto» con total publicado entrega exactamente las dos piezas de la
    // fórmula (n y S): es la forma en que la agrupación hoy las da visibles.
    expect(s2.resto).toEqual({ celdas: 2, total: 8 });
  });

  it("con S = n·(k−1) la agrupación publica S y n, y la cota revela cada celda exacta", () => {
    // 4 celdas de 4: la agrupación publica { celdas: 4, total: 16 }.
    const r = agruparBajoUmbral([4, 4, 4, 4].map((total, i) => ({ id: i, total })), k);
    expect(r.resto).toEqual({ celdas: 4, total: 16 });
    const s = r.resto!.total!;
    const n = r.resto!.celdas;
    expect(n * (k - 1)).toBe(s);
    // Quien lee conoce S = 16 y n = 4: cada celda ∈ [16 − 3·4, 4] = [4, 4].
    for (const { real, inferior, superior } of cotasConocidas([4, 4, 4, 4], s)) {
      expect(inferior).toBe(real);
      expect(superior).toBe(real);
    }
  });
});
