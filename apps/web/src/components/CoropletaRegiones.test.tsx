import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { CoropletaRegiones } from "./CoropletaRegiones";

describe("CoropletaRegiones", () => {
  const byRegion = [
    { region: "Ñuble", total: 2 },
    { region: "Biobío", total: 1 },
  ];

  it("pinta las 16 regiones de Chile, no sólo las que tienen datos", () => {
    render(<CoropletaRegiones byRegion={byRegion} />);
    // Norte y sur extremos, y las dos con datos.
    expect(screen.getByText(/Arica y Parinacota/i)).toBeDefined();
    expect(screen.getByText(/Magallanes/i)).toBeDefined();
    expect(screen.getByText("Ñuble")).toBeDefined();
    // Cada región es una celda con data-region.
    const svg = screen.getByRole("img");
    expect(svg.querySelectorAll("[data-region]").length).toBe(16);
  });

  it("una región con más organizaciones se pinta más intensa (data-total)", () => {
    render(<CoropletaRegiones byRegion={byRegion} />);
    const svg = screen.getByRole("img");
    const nuble = svg.querySelector('[data-region="Ñuble"]');
    const biobio = svg.querySelector('[data-region="Biobío"]');
    const sinDatos = svg.querySelector('[data-region="Aysén"]');
    expect(nuble?.getAttribute("data-total")).toBe("2");
    expect(biobio?.getAttribute("data-total")).toBe("1");
    expect(sinDatos?.getAttribute("data-total")).toBe("0");
  });

  it("casa el nombre venga con tildes o sin ellas (dato de texto libre)", () => {
    // El backend guarda `region` como texto libre; "nuble" debe casar "Ñuble".
    render(<CoropletaRegiones byRegion={[{ region: "nuble", total: 5 }]} />);
    const svg = screen.getByRole("img");
    expect(svg.querySelector('[data-region="Ñuble"]')?.getAttribute("data-total")).toBe("5");
  });

  it("una región del backend que no está en el mapa no se pierde en silencio", () => {
    // Si `region` trae algo que no casa ninguna de las 16, se dice —no se traga.
    render(<CoropletaRegiones byRegion={[{ region: "Otra Cosa", total: 3 }]} />);
    expect(screen.getByText(/sin ubicar|no reconocid|fuera del mapa/i)).toBeDefined();
  });

  it("tiene nombre accesible", () => {
    render(<CoropletaRegiones byRegion={byRegion} />);
    const svg = screen.getByRole("img");
    expect(svg.getAttribute("aria-label") ?? "").toMatch(/regi[óo]n|Chile/i);
  });
});
