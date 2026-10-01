import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { IndicadoresPorTerritorio } from "./IndicadoresPorTerritorio";

/*
 * #315 — `porTerritorio` se servía y ninguna pantalla lo pintaba. Lo que se
 * prueba es la celda sin número: `total: null` es «hay y no se dice cuántas»,
 * y la pantalla no puede dejar que se lea como cero ni como «sin datos».
 */
describe("IndicadoresPorTerritorio", () => {
  const filas = [
    { territorio: "San Carlos", total: 12 },
    { territorio: "Chillán", total: 8 },
    { territorio: "Otros territorios (agrupados)", total: null },
  ];

  const celdaDe = (territorio: string) => {
    const fila = screen.getByText(territorio).closest("tr")!;
    return within(fila).getAllByRole("cell")[1]!;
  };

  it("pinta territorio y total, y dice que es M-03 y que es propuesta", () => {
    render(<IndicadoresPorTerritorio filas={filas} umbral={5} />);
    expect(screen.getByRole("heading", { name: /M-03 · .*por territorio · Propuesta/ })).toBeDefined();
    expect(screen.getAllByRole("row").length).toBe(4); // cabecera + 3
    expect(celdaDe("San Carlos").textContent).toBe("12");
    expect(celdaDe("Chillán").textContent).toBe("8");
  });

  it("una celda null sale «—» con su explicación y el k del servidor; nunca como 0", () => {
    render(<IndicadoresPorTerritorio filas={filas} umbral={5} />);
    const celda = celdaDe("Otros territorios (agrupados)").textContent ?? "";
    expect(celda).toContain("—");
    expect(celda).toContain("menos de 5");
    expect(celda).not.toMatch(/\b0\b/);
    // Y la nota de la tabla lo explica: no es cero.
    const nota = screen.getByText(/no se publica por separado/).textContent ?? "";
    expect(nota).toContain("menos de 5 necesidades");
    expect(nota).toContain("No es cero");
  });

  it("el umbral es el que manda el API, no un 5 escrito en la pantalla", () => {
    render(<IndicadoresPorTerritorio filas={filas} umbral={10} />);
    expect(celdaDe("Otros territorios (agrupados)").textContent).toContain("menos de 10");
    expect(screen.queryByText(/menos de 5/)).toBeNull();
  });

  it("sin umbral declarado no inventa una cifra", () => {
    render(<IndicadoresPorTerritorio filas={filas} />);
    const celda = celdaDe("Otros territorios (agrupados)").textContent ?? "";
    expect(celda).toContain("—");
    expect(celda).toContain("bajo el mínimo publicable");
    expect(document.body.textContent ?? "").not.toMatch(/menos de \d/);
  });

  it("sin celdas suprimidas no explica un guion que no hay", () => {
    render(<IndicadoresPorTerritorio filas={filas.slice(0, 2)} umbral={5} />);
    expect(document.body.textContent ?? "").not.toContain("—");
    expect(document.body.textContent ?? "").not.toContain("No es cero");
  });

  it("sin filas lo dice; no pinta una tabla vacía", () => {
    render(<IndicadoresPorTerritorio filas={[]} umbral={5} />);
    expect(screen.getByText("Sin necesidades registradas en el mes.")).toBeDefined();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
