import { describe, expect, it } from "vitest";
import type { RequestContext } from "@vt/contracts";
import { snapshotOperacional, aplicarSmallNTerritorial } from "./snapshot.service";

describe("C-17 M-06: población de la mediana", () => {
  it("cuenta los pares del mes aunque sus necesidades sean de meses anteriores", async () => {
    const ctx = { organizationId: "org-test" } as RequestContext;
    const tx = {
      async query(sql: string) {
        if (sql.includes("percentile_cont") && sql.includes("pares")) {
          return [{ pares: "2", dias: 40 }];
        }
        if (sql.includes("AS convertidas")) return [{ creadas: "0", convertidas: "0" }];
        return [];
      },
    };
    const result = await snapshotOperacional(tx, ctx);
    expect(result.indicators.find((row) => row.id === "M-05"))
      .toMatchObject({ numerador: 0, denominador: 0 });
    expect(result.indicators.find((row) => row.id === "M-06"))
      .toMatchObject({ numerador: 40, nCelda: 2, suprimidoSmallN: true });
  });

  it("calcula M-08 (tasa de disposición sobre emitidas de ai_suggestion) y M-12 (mediana días a admisibilidad)", async () => {
    const ctx = { organizationId: "org-test" } as RequestContext;
    const tx = {
      async query(sql: string) {
        if (sql.includes("ai_suggestion")) {
          return [{ emitidas: "10" }];
        }
        if (sql.includes("SuggestionApplied")) {
          return [
            { event_type: "SuggestionApplied", n: 4 },
            { event_type: "SuggestionAppliedWithEdits", n: 2 },
            { event_type: "SuggestionDiscarded", n: 1 },
          ];
        }
        if (sql.includes("dias_revision")) {
          return [{ total_admisibles: "6", dias_revision: 3.5 }];
        }
        if (sql.includes("territory")) {
          return [
            { territorio: "San Carlos", total: "12" },
            { territorio: "Chillán", total: "8" },
            { territorio: "Quirihue", total: "2" },
            { territorio: "Trehuaco", total: "1" },
          ];
        }
        return [];
      },
    };

    const result = await snapshotOperacional(tx, ctx);

    // M-08
    const m08 = result.indicators.find((row) => row.id === "M-08");
    expect(m08).toBeDefined();
    expect(m08?.numerador).toBe(7); // 4 + 2 + 1
    expect(m08?.denominador).toBe(10);
    expect(m08?.nCelda).toBe(10);
    expect(m08?.suprimidoSmallN).toBe(false);

    // M-12
    const m12 = result.indicators.find((row) => row.id === "M-12");
    expect(m12).toBeDefined();
    expect(m12?.numerador).toBe(3.5);
    expect(m12?.nCelda).toBe(6);
    expect(m12?.suprimidoSmallN).toBe(false);

    // porTerritorio con small-N
    expect(result.porTerritorio).toEqual([
      { territorio: "San Carlos", total: 12 },
      { territorio: "Chillán", total: 8 },
      { territorio: "Otras comunas (< 5)", total: 3 }, // 2 + 1 agrupados
    ]);
  });
});

describe("aplicarSmallNTerritorial (k=5)", () => {
  it("agrupa celdas con total < 5 en 'Otras comunas (< 5)'", () => {
    const entrada = [
      { territorio: "Chillán", total: 10 },
      { territorio: "San Carlos", total: 5 },
      { territorio: "Pinto", total: 4 },
      { territorio: "Coihueco", total: 2 },
      { territorio: "Cobquecura", total: 1 },
    ];
    const salida = aplicarSmallNTerritorial(entrada, 5);
    expect(salida).toEqual([
      { territorio: "Chillán", total: 10 },
      { territorio: "San Carlos", total: 5 },
      { territorio: "Otras comunas (< 5)", total: 7 }, // 4 + 2 + 1
    ]);
  });
});
