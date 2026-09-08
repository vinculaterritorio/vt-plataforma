/**
 * VT-M12-RF-005 — la pantalla del consumo de IA, que no existía.
 *
 * `GET /needs/ai/usage` devolvía el agregado y no lo llamaba nadie: el gasto
 * sólo se veía con psql. Lo que se mide aquí es que la pantalla dice la verdad,
 * no que pinta una tabla.
 *
 * ─── El defecto que esta suite existe para impedir ──────────────────────────
 *
 * Con `AI_PROVIDER=mock` los tokens llegan en NULL A PROPÓSITO: el proveedor no
 * declara consumo y la suma de NULLs en PostgreSQL es NULL. Una tabla que pinte
 * «0» en esa celda le dice a quien paga que la IA no cuesta nada. Y una tabla
 * que pinte «sin dato» en un cero de verdad esconde un proveedor que sí declaró
 * consumo cero. Son dos hechos distintos y cada uno se comprueba por su lado.
 *
 * Lo demás que se mide, y también por los dos lados:
 *
 *  - Una suma PARCIAL —unas llamadas declaran tokens y otras no— se declara
 *    parcial. Presentarla como total es la forma silenciosa de mentir.
 *  - Las caídas (`outcome='no_disponible'`) se ven: son consumo y son la mitad
 *    de la decisión de si conviene seguir pagando un proveedor.
 *  - Sin consumo la pantalla lo dice; no se queda en «Cargando» ni enseña una
 *    tabla vacía que parece un fallo.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { AiUsagePanel } from "./AiUsagePanel";
import { listAiUsage, type AiUsageRow } from "@/services/ai";

vi.mock("@/services/ai", async (original) => {
  const real = (await original()) as Record<string, unknown>;
  return { ...real, listAiUsage: vi.fn() };
});

const leer = vi.mocked(listAiUsage);

const fila = (over: Partial<AiUsageRow> = {}): AiUsageRow => ({
  agentCode: "AI-01",
  agentName: "Estructuración de necesidades/desafíos",
  provider: "mock",
  model: "mock-1",
  outcome: "ok",
  calls: 4,
  tokens: null,
  latencyTotalMs: 800,
  lastAt: "2026-09-05T13:45:00.000Z",
  ...over,
});

/**
 * Monta el panel y devuelve la fila del agente pedido. Monta AQUÍ y no en un
 * `beforeEach` porque cada test decide antes qué devuelve el API.
 */
const filaDe = async (codigo: string) => {
  render(<AiUsagePanel />);
  return screen.findByTestId(`consumo-${codigo}`);
};

beforeEach(() => {
  leer.mockReset().mockResolvedValue([fila()]);
});

describe("AiUsagePanel — el consumo se puede leer", () => {
  it("enseña el NOMBRE del agente, no sólo «AI-01»", async () => {
    const f = await filaDe("AI-01");
    expect(within(f).getByText(/Estructuración de necesidades/)).toBeDefined();
    // El código sigue estando: es lo que se cita en ANX-09 y en la base.
    expect(within(f).getByText(/AI-01/)).toBeDefined();
  });

  it("cuenta las llamadas", async () => {
    const f = await filaDe("AI-01");
    expect(within(f).getByTestId("llamadas").textContent).toBe("4");
  });

  it("tokens NULL: dice que no se sabe y NO escribe un cero", async () => {
    const f = await filaDe("AI-01");
    const celda = within(f).getByTestId("tokens");
    expect(celda.textContent ?? "").toMatch(/no informad/i);
    expect(
      celda.textContent ?? "",
      "«no lo sabemos» se pintó como «no costó nada»",
    ).not.toMatch(/\b0\b/);
  });

  it("tokens 0: escribe el cero y NO dice que no se sabe", async () => {
    // El otro lado. Un proveedor que declara consumo cero es un hecho distinto
    // de un proveedor que no declara nada, y la tabla tiene que separarlos.
    leer.mockResolvedValue([fila({ tokens: 0 })]);
    const f = await filaDe("AI-01");
    const celda = within(f).getByTestId("tokens");
    expect(celda.textContent ?? "").toMatch(/\b0\b/);
    expect(celda.textContent ?? "").not.toMatch(/no informad/i);
  });

  it("una suma parcial se declara parcial", async () => {
    leer.mockResolvedValue([
      fila({ calls: 2, tokens: 900 }),
      fila({ calls: 3, tokens: null, model: "mock-2" }),
    ]);
    const celda = within(await filaDe("AI-01")).getByTestId("tokens");
    expect(celda.textContent ?? "").toMatch(/900/);
    // Y se dice cuántas llamadas quedaron fuera de esa suma.
    expect(
      celda.textContent ?? "",
      "900 se presentó como si fuera el total",
    ).toMatch(/3/);
  });

  it("las caídas del proveedor se ven: también son consumo", async () => {
    leer.mockResolvedValue([
      fila({ calls: 4, outcome: "ok" }),
      fila({ calls: 2, outcome: "no_disponible" }),
    ]);
    const f = await filaDe("AI-01");
    expect(within(f).getByTestId("llamadas").textContent).toBe("6");
    expect(within(f).getByTestId("fallidas").textContent).toBe("2");
  });

  it("y sin ninguna caída no se inventa una alarma", async () => {
    const f = await filaDe("AI-01");
    expect(within(f).getByTestId("fallidas").textContent).toBe("0");
  });

  it("la latencia media se calcula sobre lo medido", async () => {
    leer.mockResolvedValue([fila({ calls: 4, latencyTotalMs: 800 })]);
    expect(within(await filaDe("AI-01")).getByTestId("latencia").textContent).toMatch(/200/);
  });

  it("y sin medición dice que falta, en vez de escribir un cero o un NaN", async () => {
    leer.mockResolvedValue([fila({ calls: 4, latencyTotalMs: null })]);
    const celda = within(await filaDe("AI-01")).getByTestId("latencia");
    expect(celda.textContent ?? "").toMatch(/no medid|no informad/i);
    expect(celda.textContent ?? "").not.toMatch(/NaN/);
  });

  it("enseña proveedor y modelo: RF-005 los nombra los dos", async () => {
    leer.mockResolvedValue([
      fila({ provider: "gemini", model: "gemini-2.0-flash-lite" }),
    ]);
    const f = await filaDe("AI-01");
    expect(within(f).getByText(/gemini-2\.0-flash-lite/)).toBeDefined();
    expect(within(f).getByText(/gemini/)).toBeDefined();
  });

  it("si el API todavía no manda el nombre, el código NO se escribe dos veces", async () => {
    // Visto en el navegador contra el servidor compartido, que corre sin
    // recargar y aún no tiene el JOIN al catálogo: la celda decía «AI-01AI-01»,
    // que se lee como un dato corrupto y no como un nombre que falta.
    leer.mockResolvedValue([
      { ...fila(), agentName: null as unknown as string } as AiUsageRow,
    ]);
    const f = await filaDe("AI-01");
    expect((f.textContent ?? "").match(/AI-01/g) ?? []).toHaveLength(1);
  });

  it("una fila sin agente sale como tal y no atribuida a ninguno", async () => {
    leer.mockResolvedValue([fila({ agentCode: null, agentName: null, calls: 3 })]);
    render(<AiUsagePanel />);
    const f = await screen.findByTestId("consumo-sin-agente");
    expect(within(f).getByText(/sin agente/i)).toBeDefined();
    expect(f.textContent ?? "").not.toMatch(/AI-0/);
  });

  it("sin consumo lo dice, y no se queda cargando", async () => {
    leer.mockResolvedValue([]);
    render(<AiUsagePanel />);
    expect(await screen.findByText(/todavía no se ha pedido ayuda|no hay consumo/i)).toBeDefined();
    expect(screen.queryByText(/cargando/i)).toBeNull();
  });

  it("si el API falla lo dice, en vez de enseñar una tabla vacía", async () => {
    leer.mockRejectedValue(new Error("403 No tienes permiso"));
    render(<AiUsagePanel />);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent ?? "").toMatch(/permiso/i);
  });
});
