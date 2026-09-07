import { describe, expect, it } from "vitest";
import type { RequestContext } from "@vt/contracts";
import { snapshotOperacional } from "./snapshot.service";

describe("C-17 M-06: población de la mediana", () => {
  it("cuenta los pares del mes aunque sus necesidades sean de meses anteriores", async () => {
    const ctx = { organizationId: "org-test" } as RequestContext;
    const tx = {
      async query(sql: string) {
        if (sql.includes("percentile_cont")) return [{ pares: "2", dias: 40 }];
        if (sql.includes("AS convertidas")) return [{ creadas: "0", convertidas: "0" }];
        return [];
      },
    };
    const result = await snapshotOperacional(tx, ctx);
    expect(result.indicators.find((row) => row.id === "M-05"))
      .toMatchObject({ numerador: 0, denominador: 0 });
    expect(result.indicators.find((row) => row.id === "M-06"))
      .toMatchObject({ numerador: 40, nCelda: 2 });
  });
});
