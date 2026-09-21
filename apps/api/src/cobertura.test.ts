/**
 * La normalización de la cobertura territorial — ADR-075.
 *
 * Una fila de región entera SUBSUME a las comunas de esa región: declarar Ñuble
 * y además Chillán no dice más que declarar Ñuble. El esquema no lo prohíbe —una
 * restricción así sería un disparador con estado—, así que la regla vive en el
 * único sitio por el que se escribe, y por eso se prueba aquí y sin base.
 */
import { describe, expect, it } from "vitest";
import { normalizar } from "./db/cobertura.repository";

describe("normalizar · la región entera subsume a sus comunas", () => {
  it("quita la comuna cuya región ya está declarada entera", () => {
    const { quedan, subsumidas } = normalizar([
      { regionCodigo: "16", comunaCut: null },
      { regionCodigo: "16", comunaCut: "16101" },
    ]);

    expect(quedan).toEqual([{ regionCodigo: "16", comunaCut: null }]);
    expect(subsumidas).toEqual([{ regionCodigo: "16", comunaCut: "16101" }]);
  });

  it("no se lleva por delante las comunas de OTRA región", () => {
    const { quedan } = normalizar([
      { regionCodigo: "16", comunaCut: null },
      { regionCodigo: "08", comunaCut: "08101" },
    ]);

    expect(quedan).toHaveLength(2);
    expect(quedan).toContainEqual({ regionCodigo: "08", comunaCut: "08101" });
  });

  it("da igual el orden: la región puede venir DESPUÉS de su comuna", () => {
    const { quedan, subsumidas } = normalizar([
      { regionCodigo: "16", comunaCut: "16101" },
      { regionCodigo: "16", comunaCut: null },
    ]);

    expect(quedan).toEqual([{ regionCodigo: "16", comunaCut: null }]);
    expect(subsumidas).toHaveLength(1);
  });

  it("una repetida en la misma petición no es un error: se colapsa", () => {
    const { quedan } = normalizar([
      { regionCodigo: "16", comunaCut: "16101" },
      { regionCodigo: "16", comunaCut: "16101" },
    ]);

    expect(quedan).toEqual([{ regionCodigo: "16", comunaCut: "16101" }]);
  });

  /*
   * EL LADO QUE DEBE FALLAR si alguien quita la regla.
   *
   * Sin él, un `normalizar` que devolviera su entrada tal cual pasaría las
   * cuatro de arriba menos la primera... y ésa es justo la que alguien podría
   * "arreglar" relajando la aserción. Éste dice lo que NO puede quedar, que es
   * más difícil de ablandar sin darse cuenta.
   */
  it("lo subsumido NO puede seguir en lo que queda", () => {
    const { quedan } = normalizar([
      { regionCodigo: "16", comunaCut: null },
      { regionCodigo: "16", comunaCut: "16101" },
      { regionCodigo: "16", comunaCut: "16103" },
    ]);

    expect(quedan.some((e) => e.comunaCut !== null)).toBe(false);
  });

  it("sin regiones enteras no quita nada", () => {
    const entradas = [
      { regionCodigo: "16", comunaCut: "16101" },
      { regionCodigo: "16", comunaCut: "16103" },
    ];
    const { quedan, subsumidas } = normalizar(entradas);

    expect(quedan).toEqual(entradas);
    expect(subsumidas).toEqual([]);
  });
});
