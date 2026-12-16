import { describe, expect, it } from "vitest";
import type { RequestContext } from "@vt/contracts";
import { exclusionesM08, OTROS_TERRITORIOS, porcentaje, snapshotOperacional } from "./snapshot.service";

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
      .toMatchObject({ numerador: 40, valor: 40, nCelda: 2, bajoUmbral: true });
  });

  it("sin pares en el mes no hay mediana: valor null, no «0 días»", async () => {
    const ctx = { organizationId: "org-test" } as RequestContext;
    const tx = {
      async query(sql: string) {
        // Lo que devuelve PostgreSQL con cero filas: percentile_cont es NULL.
        if (sql.includes("percentile_cont") && sql.includes("pares")) {
          return [{ pares: "0", dias: null }];
        }
        return [];
      },
    };
    const m06 = (await snapshotOperacional(tx, ctx)).indicators.find((row) => row.id === "M-06");
    expect(m06).toMatchObject({ valor: null, nCelda: 0 });
  });

});

describe("C-17 porTerritorio: agrupar hacia arriba sin reabrir la resta (P-16, #265)", () => {
  const ctx = { organizationId: "org-test" } as RequestContext;
  const conTerritorios = (filas: { territorio: string; total: string }[]) => ({
    async query(sql: string) {
      if (sql.includes("territory")) return filas;
      return [];
    },
  });
  const OTROS = OTROS_TERRITORIOS;

  it("dos o más celdas bajo k que suman k o más: se agrupan y sale la suma", async () => {
    const r = await snapshotOperacional(
      conTerritorios([
        { territorio: "San Carlos", total: "12" },
        { territorio: "Chillán", total: "8" },
        { territorio: "Quirihue", total: "3" },
        { territorio: "Trehuaco", total: "2" },
      ]),
      ctx,
    );
    expect(r.porTerritorio).toEqual([
      { territorio: "San Carlos", communeCut: null, total: 12 },
      { territorio: "Chillán", communeCut: null, total: 8 },
      { territorio: OTROS, communeCut: null, total: 5 },
    ]);
  });

  it("UNA sola celda bajo k: su número exacto no sale con otro nombre", async () => {
    const r = await snapshotOperacional(
      conTerritorios([
        { territorio: "San Carlos", total: "12" },
        { territorio: "Chillán", total: "8" },
        { territorio: "Quirihue", total: "3" },
      ]),
      ctx,
    );
    // Se le suma la publicada más pequeña (supresión complementaria): 8 + 3.
    expect(r.porTerritorio).toEqual([
      { territorio: "San Carlos", communeCut: null, total: 12 },
      { territorio: OTROS, communeCut: null, total: 11 },
    ]);
    expect(r.porTerritorio.some((c) => c.total === 3)).toBe(false);
  });

  it("el grupo que no llega a k tampoco se publica: 2 + 1 no sale como 3", async () => {
    const r = await snapshotOperacional(
      conTerritorios([
        { territorio: "Quirihue", total: "2" },
        { territorio: "Trehuaco", total: "1" },
      ]),
      ctx,
    );
    expect(r.porTerritorio).toEqual([{ territorio: OTROS, communeCut: null, total: null }]);
  });

  it("el umbral es el común: VT_SMALL_N_THRESHOLD=10 lo endurece, no hay un 5 escrito aquí", async () => {
    const previo = process.env.VT_SMALL_N_THRESHOLD;
    process.env.VT_SMALL_N_THRESHOLD = "10";
    try {
      const r = await snapshotOperacional(
        conTerritorios([
          { territorio: "San Carlos", total: "12" },
          { territorio: "Chillán", total: "8" },
          { territorio: "Quirihue", total: "7" },
        ]),
        ctx,
      );
      expect(r.porTerritorio).toEqual([
        { territorio: "San Carlos", communeCut: null, total: 12 },
        { territorio: OTROS, communeCut: null, total: 15 },
      ]);
    } finally {
      if (previo === undefined) delete process.env.VT_SMALL_N_THRESHOLD;
      else process.env.VT_SMALL_N_THRESHOLD = previo;
    }
  });
});

describe("C-17 M-08: porcentaje sobre emitidas (P-03, #264)", () => {
  const ctx = { organizationId: "org-test" } as RequestContext;
  /** La consulta de M-08 es la única que lee el registro de emisiones (#283). */
  const esLaDeM08 = (sql: string) => sql.includes("'SuggestionEmitted'");
  const conM08 = (fila: Record<string, unknown>) => {
    const consultas: string[] = [];
    return {
      consultas,
      async query(sql: string) {
        consultas.push(sql);
        if (esLaDeM08(sql)) return [fila];
        return [];
      },
    };
  };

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

  // ─────────────────────────────────────────────── #283: el registro de emisiones
  it("las emitidas salen del registro de emisiones, no de ai_suggestion", async () => {
    const tx = conM08({ emitidas: "8", applied: 1, applied_edited: 0, discarded: 0, primera_emision: null });
    const r = await snapshotOperacional(tx, ctx);
    const sql = tx.consultas.filter(esLaDeM08);
    expect(sql, "una sola consulta lee el registro").toHaveLength(1);
    // `ai_suggestion` guarda sólo el juego vigente: leerla aquí devolvería el
    // defecto que #283 cierra.
    expect(sql[0]).not.toContain("ai_suggestion");
    // El contador es `rowCount`, y viaja como numeric: llega como texto.
    expect(sql[0]).toContain("rowCount");
    const m08 = r.indicators.find((i) => i.id === "M-08")!;
    expect(m08.denominador, "«8» de la base es 8, no la cadena").toBe(8);
    expect(m08.fuente).toContain("SuggestionEmitted");
    expect(m08.fuente).not.toContain("ai_suggestion");
  });

  it("declara que lo anterior al registro no cuenta, y desde cuándo hay registro", async () => {
    const con = await snapshotOperacional(
      conM08({
        emitidas: 4,
        applied: 0,
        applied_edited: 0,
        discarded: 0,
        primera_emision: new Date("2026-10-07T15:02:11.456Z"),
      }),
      ctx,
    );
    const m08 = con.indicators.find((i) => i.id === "M-08")!;
    expect(m08.exclusiones).toContain("no se reconstruye hacia atrás");
    expect(m08.exclusiones).toContain("lo emitido antes no consta y no cuenta");
    expect(m08.exclusiones).toContain("Primera emisión registrada en esta organización: 2026-10-07T15:02:11Z.");

    const sin = await snapshotOperacional(
      conM08({ emitidas: 0, applied: 0, applied_edited: 0, discarded: 0, primera_emision: null }),
      ctx,
    );
    const vacio = sin.indicators.find((i) => i.id === "M-08")!;
    expect(vacio.valor, "sin emitidas no hay valor").toBeNull();
    expect(vacio.exclusiones).toContain("todavía no tiene ninguna emisión registrada");
    expect(vacio.exclusiones).not.toContain("Primera emisión registrada");
  });

  it("exclusionesM08: sin fecha dice que no hay registro; con fecha la cita, y no lleva una fija", () => {
    expect(exclusionesM08(null)).toContain("todavía no tiene ninguna emisión registrada");
    expect(exclusionesM08("2026-11-20T08:00:00Z")).toContain("2026-11-20T08:00:00Z");
    // La única fecha fija del texto es la de la DECISIÓN. El inicio del registro
    // depende de cuándo se desplegó el API en cada entorno: no se escribe aquí.
    const fechas = exclusionesM08(null).match(/\d{2}-\d{2}-\d{4}|\d{4}-\d{2}-\d{2}/g) ?? [];
    expect(fechas).toEqual(["06-10-2026"]);
  });
});

describe("C-17 M-07: uso de la asistencia de IA (PROPUESTA, #315)", () => {
  const ctx = { organizationId: "org-test" } as RequestContext;
  const conM07 = (fila: Record<string, unknown>) => {
    const consultas: string[] = [];
    return {
      consultas,
      async query(sql: string) {
        consultas.push(sql);
        if (sql.includes("AiAssistanceRequested")) return [fila];
        return [];
      },
    };
  };

  it("cero necesidades creadas: denominador 0 y SIN valor, no 0 %", async () => {
    const r = await snapshotOperacional(conM07({ creadas: 0, asistidas: 0, eventos: 0 }), ctx);
    const m07 = r.indicators.find((i) => i.id === "M-07")!;
    expect(m07, "M-07 se sirve").toBeDefined();
    expect([m07.numerador, m07.denominador, m07.valor]).toEqual([0, 0, null]);
    expect(m07.nCelda).toBe(0);
    expect(m07.propuesta).toBe(true);
  });

  it("3 necesidades asistidas de 8 creadas: 37,5 %, y los eventos no son el numerador", async () => {
    // Siete eventos sobre tres necesidades: con eventos en el numerador saldría 87,5 %.
    const r = await snapshotOperacional(conM07({ creadas: 8, asistidas: 3, eventos: 7 }), ctx);
    const m07 = r.indicators.find((i) => i.id === "M-07")!;
    expect([m07.numerador, m07.denominador, m07.valor]).toEqual([3, 8, 37.5]);
    expect(m07.nCelda).toBe(8);
    expect(m07.bajoUmbral).toBe(false);
    // La lectura literal del diccionario queda a la vista para quien firme.
    expect(m07.predicado).toContain("eventos AiAssistanceRequested del mes=7");
    expect(m07.exclusiones).toMatch(/AiAssistanceUnavailable no es uso/);
    expect(m07.exclusiones).toMatch(/no eventos/);
    expect(m07.fuente).toContain("audit_event");
  });

  it("la consulta sólo cuenta AiAssistanceRequested: ni la caída ni las disposiciones", async () => {
    const tx = conM07({ creadas: 1, asistidas: 1, eventos: 1 });
    await snapshotOperacional(tx, ctx);
    const sql = tx.consultas.find((q) => q.includes("AiAssistanceRequested"))!;
    expect(sql).not.toContain("AiAssistanceUnavailable");
    expect(sql).not.toContain("Suggestion");
    expect(sql).not.toContain("performed_by_ai");
  });

  it("va entre M-06 y M-08, y el snapshot declara el k de porTerritorio", async () => {
    const r = await snapshotOperacional(conM07({ creadas: 0, asistidas: 0, eventos: 0 }), ctx);
    expect(r.indicators.map((i) => i.id)).toEqual([
      "M-03", "M-04", "M-05", "M-06", "M-07", "M-08", "M-12",
      "PRAC-01", "PRAC-02", "PRAC-03", "PRAC-04",
    ]);
    expect(r.umbralSmallN).toBe(5);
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
