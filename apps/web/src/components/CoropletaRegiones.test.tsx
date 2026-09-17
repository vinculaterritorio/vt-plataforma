import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CoropletaRegiones } from "./CoropletaRegiones";
import { SIN_REGION } from "@/lib/regionesChile";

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

  // ─── Chile de verdad: silueta geográfica, no una grilla de rectángulos ───

  it("cada región es una celda con forma geográfica (un path), no un rectángulo", () => {
    render(<CoropletaRegiones byRegion={byRegion} />);
    const svg = screen.getByRole("img");
    expect(svg.querySelectorAll('path[data-region]').length).toBe(16);
    // Una silueta, no tiles: ninguna región se dibuja como <rect>.
    expect(svg.querySelector('rect[data-region]')).toBeNull();
  });

  it("las celdas van de norte a sur: Arica queda por encima de Magallanes", () => {
    render(<CoropletaRegiones byRegion={byRegion} />);
    const svg = screen.getByRole("img");
    const yDe = (r: string): number => {
      const d = svg.querySelector(`path[data-region="${r}"]`)?.getAttribute("d") ?? "";
      const m = d.match(/M\s*[-\d.]+[ ,]+([-\d.]+)/); // la y del primer moveTo
      return m ? parseFloat(m[1]!) : NaN;
    };
    expect(yDe("Arica y Parinacota")).toBeLessThan(yDe("Magallanes"));
  });

  it("las regiones no tienen todas el mismo ancho: la silueta se estrecha y se ensancha", () => {
    // El centro (Metropolitana) es angosto; el extremo sur (Magallanes) es ancho.
    render(<CoropletaRegiones byRegion={byRegion} />);
    const svg = screen.getByRole("img");
    const anchoDe = (r: string): number => {
      const d = svg.querySelector(`path[data-region="${r}"]`)?.getAttribute("d") ?? "";
      const xs = [...d.matchAll(/[ML]\s*([-\d.]+)[ ,]/g)].map((m) => parseFloat(m[1]!));
      return xs.length ? Math.max(...xs) - Math.min(...xs) : NaN;
    };
    expect(anchoDe("Magallanes")).toBeGreaterThan(anchoDe("Metropolitana"));
  });

  it("clic en una región la selecciona y lo avisa por callback", () => {
    const onSelect = vi.fn();
    render(<CoropletaRegiones byRegion={byRegion} onSelectRegion={onSelect} />);
    const svg = screen.getByRole("img");
    const nuble = svg.querySelector('path[data-region="Ñuble"]')!;
    fireEvent.click(nuble);
    expect(onSelect).toHaveBeenCalledWith("Ñuble");
    expect(
      svg.querySelector('path[data-region="Ñuble"]')?.getAttribute("data-selected"),
    ).toBe("true");
  });

  it("al seleccionar, un aviso accesible nombra la región y su total", () => {
    render(<CoropletaRegiones byRegion={byRegion} />);
    const svg = screen.getByRole("img");
    fireEvent.click(svg.querySelector('path[data-region="Ñuble"]')!);
    const aviso = screen.getByRole("status");
    expect(aviso.textContent ?? "").toMatch(/Ñuble/);
    expect(aviso.textContent ?? "").toMatch(/2/);
  });

  // ─── Resaltado cruzado: mapa ↔ lista se iluminan entre sí ───

  it("pasar el cursor por una fila de la lista ilumina su región en el mapa", () => {
    render(<CoropletaRegiones byRegion={byRegion} />);
    const svg = screen.getByRole("img");
    const filaNuble = screen.getByRole("button", { name: /Ñuble/ });
    fireEvent.mouseEnter(filaNuble);
    expect(svg.querySelector('path[data-region="Ñuble"]')?.getAttribute("data-hover")).toBe("true");
    fireEvent.mouseLeave(filaNuble);
    expect(svg.querySelector('path[data-region="Ñuble"]')?.getAttribute("data-hover")).toBeNull();
  });

  it("pasar el cursor por una región del mapa ilumina su fila en la lista", () => {
    render(<CoropletaRegiones byRegion={byRegion} />);
    const svg = screen.getByRole("img");
    fireEvent.mouseEnter(svg.querySelector('path[data-region="Biobío"]')!);
    const filaBiobio = screen.getByRole("button", { name: /Biobío/ });
    expect(filaBiobio.getAttribute("data-hover")).toBe("true");
  });

  // ─── Cruce con el grafo: región externa ↔ celda ───

  it("una región externa (del grafo) se resalta como si pasaran el cursor", () => {
    render(<CoropletaRegiones byRegion={byRegion} regionExterna="Ñuble" />);
    const svg = screen.getByRole("img");
    expect(svg.querySelector('path[data-region="Ñuble"]')?.getAttribute("data-hover")).toBe("true");
  });

  it("al pasar el cursor por una región, lo avisa hacia afuera (onRegionHover)", () => {
    const onRegion = vi.fn();
    render(<CoropletaRegiones byRegion={byRegion} onRegionHover={onRegion} />);
    const svg = screen.getByRole("img");
    fireEvent.mouseEnter(svg.querySelector('path[data-region="Ñuble"]')!);
    expect(onRegion).toHaveBeenCalledWith("Ñuble");
  });

  // ─── «Sin ubicar» es un vínculo vivo, no un pie de página muerto ───

  it("la línea de «sin ubicar» avisa hacia afuera con SIN_REGION al pasar el cursor", () => {
    const onRegion = vi.fn();
    render(
      <CoropletaRegiones
        byRegion={[{ region: null, total: 2 }, ...byRegion]}
        onRegionHover={onRegion}
      />,
    );
    const sinUbic = screen.getByRole("button", { name: /sin ubicar/i });
    fireEvent.mouseEnter(sinUbic);
    expect(onRegion).toHaveBeenCalledWith(SIN_REGION);
    fireEvent.mouseLeave(sinUbic);
    expect(onRegion).toHaveBeenLastCalledWith(null);
  });

  it("SIN_REGION desde fuera (el grafo) resalta la línea de «sin ubicar» y la anuncia", () => {
    render(
      <CoropletaRegiones
        byRegion={[{ region: null, total: 2 }, ...byRegion]}
        regionExterna={SIN_REGION}
      />,
    );
    const sinUbic = screen.getByRole("button", { name: /sin ubicar/i });
    expect(sinUbic.getAttribute("data-hover")).toBe("true");
    const aviso = screen.getByRole("status");
    expect(aviso.textContent ?? "").toMatch(/sin ubicar/i);
    expect(aviso.textContent ?? "").toMatch(/2/);
  });
});
