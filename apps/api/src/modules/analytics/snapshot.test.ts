import { describe, expect, it } from "vitest";
import type { RequestContext } from "@vt/contracts";
import { porcentaje, snapshotOperacional } from "./snapshot.service";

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

describe("C-17 M-08: porcentaje sobre emitidas (P-03, #264)", () => {
  const ctx = { organizationId: "org-test" } as RequestContext;
  const conM08 = (fila: Record<string, unknown>) => ({
    async query(sql: string) {
      if (sql.includes("FROM ai_suggestion")) return [fila];
      return [];
    },
  });

  it("cero emitidas: denominador 0 y SIN valor, no 0 %", async () => {
    const r = await snapshotOperacional(
      conM08({ emitidas: 0, applied: 0, applied_edited: 0, discarded: 0 }),
      ctx,
    );
    const m08 = r.indicators.find((i) => i.id === "M-08")!;
    expect(m08.denominador).toBe(0);
    expect(m08.valor).toBeNull();
    expect(m08.desglose!.every((d) => d.valor === null)).toBe(true);
  });

  it("1 aplicada, 2 editadas, 1 descartada de 8 emitidas: 50 %, y 12,5 / 25 / 12,5", async () => {
    const r = await snapshotOperacional(
      conM08({ emitidas: 8, applied: 1, applied_edited: 2, discarded: 1 }),
      ctx,
    );
    const m08 = r.indicators.find((i) => i.id === "M-08")!;
    expect([m08.numerador, m08.denominador, m08.valor]).toEqual([4, 8, 50]);
    expect(m08.desglose!.map((d) => d.valor)).toEqual([12.5, 25, 12.5]);
  });

  it("porcentaje: denominador cero es null; un decimal", () => {
    expect(porcentaje(0, 0)).toBeNull();
    expect(porcentaje(1, 3)).toBe(33.3);
    expect(porcentaje(3, 3)).toBe(100);
  });
});

describe("C-17 M-12: sin admitidos no hay mediana (P-03, #264)", () => {
  it("cero casos: valor null", async () => {
    const ctx = { organizationId: "org-test" } as RequestContext;
    const tx = {
      async query(sql: string) {
        if (sql.includes("ChallengeAdmitted")) return [{ casos: 0, dias: null }];
        return [];
      },
    };
    const m12 = (await snapshotOperacional(tx, ctx)).indicators.find((i) => i.id === "M-12")!;
    expect(m12.nCelda).toBe(0);
    expect(m12.valor).toBeNull();
  });
});
