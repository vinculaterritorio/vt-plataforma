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

/*
 * #296 — la celda dice si ES una comuna del catálogo. El API manda `communeCut`
 * por fila; sin él, una comuna oficial y «lo que alguien escribió» se leían
 * igual, y quien compara territorios no sabía cuál era cuál.
 */
describe("IndicadoresPorTerritorio — comuna oficial o texto (#296)", () => {
  const filas = [
    { territorio: "Chillán", communeCut: "16101", total: 6 },
    { territorio: "Valle del Itata", communeCut: null, total: 5 },
    { territorio: "Otros territorios (agrupados)", communeCut: null, total: 5 },
  ];
  const celdas = (territorio: string) =>
    within(screen.getByText(territorio).closest("tr")!)
      .getAllByRole("cell")
      .map((c) => c.textContent);

  it("pinta el código de la comuna en su columna, y «Sin código» donde no lo hay", () => {
    render(<IndicadoresPorTerritorio filas={filas} umbral={5} />);
    expect(screen.getByRole("columnheader", { name: "Código de comuna" })).toBeDefined();
    expect(celdas("Chillán")).toEqual(["Chillán", "16101", "6"]);
    expect(celdas("Valle del Itata")).toEqual(["Valle del Itata", "Sin código", "5"]);
  });

  it("explica con palabras qué es una fila sin código", () => {
    render(<IndicadoresPorTerritorio filas={filas} umbral={5} />);
    expect(screen.getByText(/se agrupan por ese código, no por\s+cómo se escribió/)).toBeDefined();
    expect(screen.getByText(/«Sin código» es un grupo, o un territorio escrito como texto/)).toBeDefined();
  });

  it("si todas son comunas no explica un «Sin código» que no hay", () => {
    render(<IndicadoresPorTerritorio filas={filas.slice(0, 1)} umbral={5} />);
    expect(document.body.textContent ?? "").not.toContain("Sin código");
  });

  it("con un API anterior, que no manda el código, no pinta la columna ni afirma nada", () => {
    render(
      <IndicadoresPorTerritorio filas={[{ territorio: "San Carlos", total: 12 }]} umbral={5} />,
    );
    expect(screen.queryByRole("columnheader", { name: "Código de comuna" })).toBeNull();
    expect(document.body.textContent ?? "").not.toContain("Sin código");
    expect(document.body.textContent ?? "").not.toContain("catálogo oficial");
  });
});
