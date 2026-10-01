import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CoropletaRegiones } from "./CoropletaRegiones";
import { CATALOGO_REGIONES } from "@/mocks/catalogo-territorial";
import { SIN_REGION } from "@/lib/regionesChile";

describe("CoropletaRegiones", () => {
  const byRegion = [
    { region: "Ñuble", total: 2 },
    { region: "Biobío", total: 1 },
  ];

  it("pinta las 16 regiones de Chile, no sólo las que tienen datos", () => {
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} />);
    // Norte y sur extremos, y las dos con datos.
    expect(screen.getByText(/Arica y Parinacota/i)).toBeDefined();
    expect(screen.getByText(/Magallanes/i)).toBeDefined();
    expect(screen.getByText("Ñuble")).toBeDefined();
    // Cada región es una CELDA (un path) con data-region. Se acota a `path`
    // porque desde el 18-09 la sigla, los puntos y el conteo de cada celda
    // también llevan `data-region`: sin acotar, esto contaría marcas.
    const svg = screen.getByRole("img");
    expect(svg.querySelectorAll("path[data-region]").length).toBe(16);
  });

  it("una región con más organizaciones se pinta más intensa (data-total)", () => {
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} />);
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
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={[{ region: "nuble", total: 5 }]} />);
    const svg = screen.getByRole("img");
    expect(svg.querySelector('[data-region="Ñuble"]')?.getAttribute("data-total")).toBe("5");
  });

  it("una región del backend que no está en el mapa no se pierde en silencio", () => {
    // Si `region` trae algo que no casa ninguna de las 16, se dice —no se traga.
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={[{ region: "Otra Cosa", total: 3 }]} />);
    expect(screen.getByText(/sin ubicar|no reconocid|fuera del mapa/i)).toBeDefined();
  });

  it("tiene nombre accesible", () => {
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} />);
    const svg = screen.getByRole("img");
    expect(svg.getAttribute("aria-label") ?? "").toMatch(/regi[óo]n|Chile/i);
  });

  // ─── Chile de verdad: silueta geográfica, no una grilla de rectángulos ───

  it("cada región es una celda con forma geográfica (un path), no un rectángulo", () => {
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} />);
    const svg = screen.getByRole("img");
    expect(svg.querySelectorAll('path[data-region]').length).toBe(16);
    // Una silueta, no tiles: ninguna región se dibuja como <rect>.
    expect(svg.querySelector('rect[data-region]')).toBeNull();
  });

  it("las celdas van de norte a sur: Arica queda por encima de Magallanes", () => {
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} />);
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
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} />);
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
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} onSelectRegion={onSelect} />);
    const svg = screen.getByRole("img");
    const nuble = svg.querySelector('path[data-region="Ñuble"]')!;
    fireEvent.click(nuble);
    expect(onSelect).toHaveBeenCalledWith("Ñuble");
    expect(
      svg.querySelector('path[data-region="Ñuble"]')?.getAttribute("data-selected"),
    ).toBe("true");
  });

  it("al seleccionar, un aviso accesible nombra la región y su total", () => {
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} />);
    const svg = screen.getByRole("img");
    fireEvent.click(svg.querySelector('path[data-region="Ñuble"]')!);
    const aviso = screen.getByRole("status");
    expect(aviso.textContent ?? "").toMatch(/Ñuble/);
    expect(aviso.textContent ?? "").toMatch(/2/);
  });

  // ─── Resaltado cruzado: mapa ↔ lista se iluminan entre sí ───

  it("pasar el cursor por una fila de la lista ilumina su región en el mapa", () => {
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} />);
    const svg = screen.getByRole("img");
    const filaNuble = screen.getByRole("button", { name: /Ñuble/ });
    fireEvent.mouseEnter(filaNuble);
    expect(svg.querySelector('path[data-region="Ñuble"]')?.getAttribute("data-hover")).toBe("true");
    fireEvent.mouseLeave(filaNuble);
    expect(svg.querySelector('path[data-region="Ñuble"]')?.getAttribute("data-hover")).toBeNull();
  });

  it("pasar el cursor por una región del mapa ilumina su fila en la lista", () => {
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} />);
    const svg = screen.getByRole("img");
    fireEvent.mouseEnter(svg.querySelector('path[data-region="Biobío"]')!);
    const filaBiobio = screen.getByRole("button", { name: /Biobío/ });
    expect(filaBiobio.getAttribute("data-hover")).toBe("true");
  });

  // ─── Cruce con el grafo: región externa ↔ celda ───

  it("una región externa (del grafo) se resalta como si pasaran el cursor", () => {
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} regionExterna="Ñuble" />);
    const svg = screen.getByRole("img");
    expect(svg.querySelector('path[data-region="Ñuble"]')?.getAttribute("data-hover")).toBe("true");
  });

  it("al pasar el cursor por una región, lo avisa hacia afuera (onRegionHover)", () => {
    const onRegion = vi.fn();
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} onRegionHover={onRegion} />);
    const svg = screen.getByRole("img");
    fireEvent.mouseEnter(svg.querySelector('path[data-region="Ñuble"]')!);
    expect(onRegion).toHaveBeenCalledWith("Ñuble");
  });

  // ─── «Sin ubicar» es un vínculo vivo, no un pie de página muerto ───

  it("la línea de «sin ubicar» avisa hacia afuera con SIN_REGION al pasar el cursor", () => {
    const onRegion = vi.fn();
    render(
      <CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={[{ region: null, total: 2 }, ...byRegion]}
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
      <CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={[{ region: null, total: 2 }, ...byRegion]}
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

/*
 * ───────────────────────── LA CELDA DICE QUÉ REGIÓN ES Y CUÁNTAS HAY (18-09-2026)
 *
 * El dueño pidió que el mapa se lea como la demo «Chile Vinculado»: cada celda
 * con su sigla y las organizaciones como puntos dentro. El 15-09 se había
 * decidido lo contrario (sin siglas, el nombre vive en la lista); se revierte a
 * propósito, porque la referencia las lleva y sin ellas la silueta sola no se
 * puede leer sin recorrer la lista.
 *
 * Los puntos son un CONTEO, no un adorno, y por eso tienen tope: pasado el tope
 * la celda pone el número en vez de una cantidad de puntos que ya no cuadra.
 * Un dibujo que parece contar y no cuenta es la misma mentira que un listado
 * cortado en silencio.
 */
describe("CoropletaRegiones · la celda se lee sola", () => {
  const byRegion = [
    { region: "Ñuble", total: 2 },
    { region: "Biobío", total: 1 },
  ];

  it("cada una de las 16 celdas lleva la sigla de su región", () => {
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} />);
    const svg = screen.getByRole("img");
    const siglas = [...svg.querySelectorAll("[data-sigla]")].map((e) =>
      e.getAttribute("data-sigla"),
    );
    expect(siglas.length).toBe(16);
    expect(siglas).toContain("NB"); // Ñuble
    expect(siglas).toContain("MA"); // Magallanes
  });

  it("cada organización de una región es un punto dentro de su celda", () => {
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} />);
    const svg = screen.getByRole("img");
    expect(svg.querySelectorAll('[data-punto][data-region="Ñuble"]').length).toBe(2);
    expect(svg.querySelectorAll('[data-punto][data-region="Biobío"]').length).toBe(1);
    // Una región en cero no lleva ni un punto: cero es cero, no un punto pálido.
    expect(svg.querySelectorAll('[data-punto][data-region="Aysén"]').length).toBe(0);
  });

  it("pasado el tope de puntos pone el número, en vez de contar mal", () => {
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={[{ region: "Biobío", total: 40 }]} />);
    const svg = screen.getByRole("img");
    // Ni un punto: cuarenta no caben y dibujar nueve diría «nueve».
    expect(svg.querySelectorAll('[data-punto][data-region="Biobío"]').length).toBe(0);
    const conteo = svg.querySelector('[data-conteo][data-region="Biobío"]');
    expect(conteo?.textContent).toBe("40");
  });
});

/*
 * SMALL-N (P-16, k = 5, #245): el API manda `total: null` para una región con
 * menos de k organizaciones. La pantalla no puede convertirlo en cero ni en un
 * número: lo dice con palabras, sin puntos que lo cuenten, y con una forma
 * (borde discontinuo) además del tono.
 */
describe("CoropletaRegiones · celda bajo el umbral small-N", () => {
  const byRegion = [
    { region: "Ñuble", total: null },
    { region: "Biobío", total: 6 },
  ];

  it("una región protegida dice «menos de 5» (nombre accesible), no 0 ni un número", () => {
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} umbral={5} />);
    // El nombre accesible del botón lleva la frase entera…
    expect(screen.getByRole("button", { name: /Ñuble\s*menos de 5/ })).toBeDefined();
    expect(screen.getByRole("button", { name: /Biobío/ }).textContent).toMatch(/6/);
    expect(screen.getByText(/por privacidad, una región con menos de 5/)).toBeDefined();
  });

  it("en la columna se VE «< 5», corto, para no cortar el nombre de la región", () => {
    // «menos de 5» a la vista cortaba «Metropolitana» en 1440 (QA, 29-09).
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} umbral={5} />);
    const total = screen
      .getByRole("button", { name: /Ñuble/ })
      .querySelector('[data-protegida="true"]')!;
    const visible = total.querySelector('[aria-hidden="true"]')!;
    expect(visible.textContent).toBe("< 5");
    expect(total.textContent!.replace(visible.textContent!, "")).toBe("menos de 5");
  });

  it("el borde discontinuo es de 1 unidad con el token de 3:1, no border-subtle a 0.6", () => {
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} umbral={5} />);
    const nuble = screen.getByRole("img").querySelector('path[data-region="Ñuble"]')!;
    expect(nuble.getAttribute("stroke")).toBe("var(--vt-sem-border-control)");
    expect(Number(nuble.getAttribute("stroke-width"))).toBeGreaterThanOrEqual(1);
  });

  it("sin puntos que la cuenten, con forma distinta y sin pasar por región vacía", () => {
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} umbral={5} />);
    const svg = screen.getByRole("img");
    const nuble = svg.querySelector('path[data-region="Ñuble"]')!;
    expect(nuble.getAttribute("data-protegida")).toBe("true");
    expect(nuble.getAttribute("stroke-dasharray")).toBeTruthy();
    expect(nuble.getAttribute("fill")).not.toBe("var(--vt-sem-bg-sunken)");
    expect(svg.querySelectorAll('[data-punto][data-region="Ñuble"]').length).toBe(0);
    // Una región de verdad vacía sigue siendo cero y hundida.
    expect(svg.querySelector('path[data-region="Aysén"]')?.getAttribute("fill")).toBe(
      "var(--vt-sem-bg-sunken)",
    );
  });

  it("al señalarla, el aviso dice «menos de 5 organizaciones»", () => {
    render(<CoropletaRegiones regiones={CATALOGO_REGIONES} byRegion={byRegion} umbral={5} />);
    fireEvent.mouseEnter(screen.getByRole("button", { name: /Ñuble/ }));
    expect(screen.getByRole("status").textContent).toBe("Ñuble: menos de 5 organizaciones.");
  });

  it("«sin ubicar» protegido tampoco dice su número", () => {
    render(
      <CoropletaRegiones
        regiones={CATALOGO_REGIONES}
        byRegion={[{ region: null, total: null }]}
        umbral={5}
      />,
    );
    expect(screen.getByText(/menos de 5 organizaciones sin ubicar/)).toBeDefined();
  });
});
