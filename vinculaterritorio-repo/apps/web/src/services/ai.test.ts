/**
 * VT-M12-RF-005, la aritmética del consumo. Aquí se decide si la pantalla dice
 * la verdad o una cifra tranquilizadora.
 *
 * **NULL no es cero.** El registro guarda `total_tokens` en NULL cuando el
 * proveedor no declara consumo —con `AI_PROVIDER=mock` es siempre— y la suma de
 * NULLs en PostgreSQL es NULL. Un `?? 0` en cualquier punto de esta cadena
 * convierte «no lo sabemos» en «no costó nada», y quien paga toma la decisión
 * contraria a la que tomaría con el dato real.
 *
 * Cada regla se mide por los DOS lados: el caso en que el dato falta y el caso
 * en que el dato es un cero de verdad. Un `?? 0` pasa el primero solo.
 */
import { describe, it, expect } from "vitest";
import { agruparPorAgente, latenciaMedia, type AiUsageRow } from "./ai";

const fila = (over: Partial<AiUsageRow> = {}): AiUsageRow => ({
  agentCode: "AI-01",
  agentName: "Estructuración de necesidades/desafíos",
  provider: "mock",
  model: "mock-1",
  outcome: "ok",
  calls: 1,
  tokens: null,
  latencyTotalMs: 10,
  lastAt: "2026-09-05T10:00:00.000Z",
  ...over,
});

describe("agruparPorAgente — NULL no es cero", () => {
  it("sin tokens declarados el total queda en NULL, no en 0", () => {
    const [a] = agruparPorAgente([fila({ calls: 3, tokens: null })]);
    expect(a.tokens, "«no lo sabemos» se convirtió en «no costó nada»").toBeNull();
    expect(a.callsWithoutTokens).toBe(3);
  });

  it("y un cero de verdad sigue siendo 0, no «se desconoce»", () => {
    // El otro lado: si la pantalla tratara 0 y NULL igual, este caso —un
    // proveedor que declara consumo cero— desaparecería del informe.
    const [a] = agruparPorAgente([fila({ calls: 2, tokens: 0 })]);
    expect(a.tokens).toBe(0);
    expect(a.callsWithoutTokens).toBe(0);
  });

  it("mezclando conocidos y desconocidos, la suma es PARCIAL y se dice cuánto falta", () => {
    const [a] = agruparPorAgente([
      fila({ calls: 2, tokens: 500 }),
      fila({ calls: 3, tokens: null, model: "mock-2" }),
    ]);
    expect(a.calls).toBe(5);
    // Ni 500 presentado como total sin más, ni 500 inflado con ceros: 500
    // conocidos y 3 llamadas sin declarar.
    expect(a.tokens).toBe(500);
    expect(a.callsWithoutTokens).toBe(3);
  });

  it("la latencia sigue la misma regla", () => {
    const [a] = agruparPorAgente([
      fila({ calls: 2, latencyTotalMs: 300 }),
      fila({ calls: 1, latencyTotalMs: null, model: "mock-2" }),
    ]);
    expect(a.latencyTotalMs).toBe(300);
    expect(a.callsWithoutLatency).toBe(1);
    // La media se calcula sobre lo MEDIDO (2 llamadas), no sobre las 3.
    expect(latenciaMedia(a)).toBe(150);
  });

  it("sin ninguna latencia medida la media es NULL y no NaN", () => {
    const [a] = agruparPorAgente([fila({ calls: 2, latencyTotalMs: null })]);
    expect(latenciaMedia(a)).toBeNull();
  });
});

describe("agruparPorAgente — el agregado", () => {
  it("junta proveedor, modelo y desenlace del mismo agente en una fila", () => {
    const filas = agruparPorAgente([
      fila({ calls: 4, outcome: "ok" }),
      fila({ calls: 1, outcome: "no_disponible", provider: "gemini", model: "flash" }),
    ]);
    expect(filas).toHaveLength(1);
    expect(filas[0].calls).toBe(5);
    // Las caídas son consumo y se cuentan aparte: es lo que dice si conviene
    // seguir pagando este proveedor.
    expect(filas[0].failedCalls).toBe(1);
    expect(filas[0].providers).toEqual(["mock", "gemini"]);
    expect(filas[0].models).toEqual(["mock-1", "flash"]);
  });

  it("las filas sin agente van juntas y en su propia entrada", () => {
    // Anteriores a la migración 0024. Atribuirlas a un agente sería inventar; y
    // si `String(null)` fuera la clave, se mezclarían con un agente que se
    // llamara literalmente «null».
    const filas = agruparPorAgente([
      fila({ agentCode: null, agentName: null, calls: 2 }),
      fila({ agentCode: null, agentName: null, calls: 1, model: "mock-2" }),
      fila({ calls: 7 }),
    ]);
    expect(filas).toHaveLength(2);
    const huerfanas = filas.find((f) => f.agentCode === null)!;
    expect(huerfanas.calls).toBe(3);
    expect(huerfanas.agentName).toBeNull();
  });

  /*
   * El caso que el comentario de arriba nombraba y ningún caso ejercía. Sin él,
   * cambiar el centinela por `String(null)` deja la suite en verde: el defecto
   * sólo aparece cuando existe de verdad un agente llamado "null".
   *
   * ANX-09 no permite ese código hoy. Da igual: el centinela está puesto para
   * que la agrupación no dependa de que el catálogo siga siendo el de hoy.
   */
  it("un agente llamado literalmente «null» NO se mezcla con las huérfanas", () => {
    const filas = agruparPorAgente([
      fila({ agentCode: null, agentName: null, calls: 2 }),
      fila({ agentCode: "null", agentName: "Agente llamado null", calls: 5 }),
    ]);

    expect(filas).toHaveLength(2);
    expect(filas.find((f) => f.agentCode === null)!.calls).toBe(2);
    expect(filas.find((f) => f.agentCode === "null")!.calls).toBe(5);
  });

  it("ordena por la última fecha: lo que se está gastando ahora va primero", () => {
    const filas = agruparPorAgente([
      fila({ agentCode: "AI-01", lastAt: "2026-09-01T10:00:00.000Z" }),
      fila({ agentCode: "AI-03", agentName: "Matching", lastAt: "2026-09-05T10:00:00.000Z" }),
    ]);
    expect(filas.map((f) => f.agentCode)).toEqual(["AI-03", "AI-01"]);
  });

  it("la fecha del agente es la MÁS RECIENTE de sus filas", () => {
    const [a] = agruparPorAgente([
      fila({ lastAt: "2026-09-01T10:00:00.000Z" }),
      fila({ lastAt: "2026-09-04T10:00:00.000Z", model: "mock-2" }),
      fila({ lastAt: "2026-08-30T10:00:00.000Z", model: "mock-3" }),
    ]);
    expect(a.lastAt).toBe("2026-09-04T10:00:00.000Z");
  });

  it("sin consumo devuelve la lista vacía, no una fila inventada", () => {
    expect(agruparPorAgente([])).toEqual([]);
  });
});
