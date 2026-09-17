import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { GrafoVinculos } from "./GrafoVinculos";
import type { NodoRed, AristaRed } from "@/services/network";
import { SIN_REGION } from "@/lib/regionesChile";

const nodes: NodoRed[] = [
  { id: "a", nombre: "Universidad Adventista", kind: "universidad", region: "Ñuble" },
  { id: "b", nombre: "Agrícola Las Vegas", kind: "empresa", region: "Ñuble" },
  { id: "c", nombre: "Secretaría Técnica", kind: "estado", region: "Ñuble" },
];
const edges: AristaRed[] = [
  { desde: "a", hasta: "b", tipo: "convenio" },
  { desde: "a", hasta: "c", tipo: "proyecto" },
];

describe("GrafoVinculos", () => {
  it("pinta un nodo por organización y una arista por vínculo", () => {
    render(<GrafoVinculos nodes={nodes} edges={edges} />);
    // Cada nodo se etiqueta con su nombre.
    expect(screen.getByText("Universidad Adventista")).toBeDefined();
    expect(screen.getByText("Agrícola Las Vegas")).toBeDefined();
    // Las aristas son <path data-arista> (curvas): dos, una por vínculo.
    const svg = screen.getByRole("img");
    const lineas = svg.querySelectorAll('path[data-arista]');
    expect(lineas.length).toBe(2);
  });

  it("pone la organización que registra los vínculos en el centro del lienzo", () => {
    // 'a' es origen de las dos aristas → es la propia, va al centro (280,280).
    render(<GrafoVinculos nodes={nodes} edges={edges} />);
    const svg = screen.getByRole("img");
    const propia = svg.querySelector('[data-kind="universidad"]');
    expect(propia?.getAttribute("cx")).toBe("280");
    expect(propia?.getAttribute("cy")).toBe("280");
  });

  it("distingue el tipo de organización por color de nodo (data-kind)", () => {
    render(<GrafoVinculos nodes={nodes} edges={edges} />);
    const svg = screen.getByRole("img");
    expect(svg.querySelector('[data-kind="universidad"]')).not.toBeNull();
    expect(svg.querySelector('[data-kind="empresa"]')).not.toBeNull();
    expect(svg.querySelector('[data-kind="estado"]')).not.toBeNull();
  });

  it("distingue convenio de proyecto en la arista (data-tipo)", () => {
    render(<GrafoVinculos nodes={nodes} edges={edges} />);
    const svg = screen.getByRole("img");
    expect(svg.querySelector('path[data-tipo="convenio"]')).not.toBeNull();
    expect(svg.querySelector('path[data-tipo="proyecto"]')).not.toBeNull();
  });

  it("tiene nombre accesible: no es un dibujo mudo", () => {
    render(<GrafoVinculos nodes={nodes} edges={edges} />);
    // role=img con aria-label que resume la red (3 organizaciones, 2 vínculos).
    const svg = screen.getByRole("img");
    expect(svg.getAttribute("aria-label") ?? "").toMatch(/3.*organiza.*2.*v[íi]nculo/i);
  });

  it("sin datos, dice que no hay red en vez de pintar un lienzo vacío", () => {
    render(<GrafoVinculos nodes={[]} edges={[]} />);
    expect(screen.getByText(/sin v[íi]nculos|no hay red|todav[íi]a/i)).toBeDefined();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("el layout es determinista: dos renders dan las mismas posiciones", () => {
    const { unmount } = render(<GrafoVinculos nodes={nodes} edges={edges} />);
    const pos1 = [...screen.getByRole("img").querySelectorAll("[data-kind]")].map(
      (n) => `${n.getAttribute("cx")},${n.getAttribute("cy")}`,
    );
    unmount();
    render(<GrafoVinculos nodes={nodes} edges={edges} />);
    const pos2 = [...screen.getByRole("img").querySelectorAll("[data-kind]")].map(
      (n) => `${n.getAttribute("cx")},${n.getAttribute("cy")}`,
    );
    expect(pos2).toEqual(pos1);
  });

  // ─── Foco compartido con la coropleta: resaltar atenúa el resto ───

  it("enfocar un nodo lo resalta y atenúa los que no son vecinos", () => {
    render(<GrafoVinculos nodes={nodes} edges={edges} />);
    const svg = screen.getByRole("img");
    fireEvent.mouseEnter(svg.querySelector('[data-id="b"]')!);
    expect(svg.querySelector('[data-id="b"]')?.getAttribute("data-focus")).toBe("true");
    // 'c' solo comparte a 'a' con 'b' → no es vecino de 'b' → atenuado
    expect(svg.querySelector('[data-id="c"]')?.getAttribute("data-dim")).toBe("true");
    // 'a' sí es vecino de 'b' → no atenuado
    expect(svg.querySelector('[data-id="a"]')?.getAttribute("data-dim")).toBeNull();
    // la arista a–c (proyecto) no incide en 'b' → atenuada
    expect(svg.querySelector('path[data-tipo="proyecto"]')?.getAttribute("data-dim")).toBe("true");
    fireEvent.mouseLeave(svg.querySelector('[data-id="b"]')!);
    expect(svg.querySelector('[data-id="b"]')?.getAttribute("data-focus")).toBeNull();
  });

  it("clic en un nodo lo selecciona y lo avisa por callback", () => {
    const onSelect = vi.fn();
    render(<GrafoVinculos nodes={nodes} edges={edges} onSelectNode={onSelect} />);
    const svg = screen.getByRole("img");
    fireEvent.click(svg.querySelector('[data-id="a"]')!);
    expect(onSelect).toHaveBeenCalledWith("a");
    expect(svg.querySelector('[data-id="a"]')?.getAttribute("data-selected")).toBe("true");
  });

  it("un aviso accesible nombra el nodo en foco y cuántos vínculos tiene", () => {
    render(<GrafoVinculos nodes={nodes} edges={edges} />);
    const svg = screen.getByRole("img");
    fireEvent.mouseEnter(svg.querySelector('[data-id="a"]')!);
    const aviso = screen.getByRole("status");
    expect(aviso.textContent ?? "").toMatch(/Universidad Adventista/);
    expect(aviso.textContent ?? "").toMatch(/2/); // 'a' tiene grado 2
  });

  // ─── Cruce con la coropleta: región externa ↔ nodos ───

  it("resalta por región externa: ilumina los nodos de esa región y atenúa el resto", () => {
    const ns: NodoRed[] = [
      { id: "a", nombre: "U Uno", kind: "universidad", region: "Ñuble" },
      { id: "b", nombre: "Empresa Dos", kind: "empresa", region: "Biobío" },
      { id: "c", nombre: "Estado Tres", kind: "estado", region: "Ñuble" },
    ];
    const es: AristaRed[] = [
      { desde: "a", hasta: "b", tipo: "convenio" },
      { desde: "a", hasta: "c", tipo: "proyecto" },
    ];
    render(<GrafoVinculos nodes={ns} edges={es} regionExterna="Ñuble" />);
    const svg = screen.getByRole("img");
    expect(svg.querySelector('[data-id="b"]')?.getAttribute("data-dim")).toBe("true"); // Biobío
    expect(svg.querySelector('[data-id="a"]')?.getAttribute("data-dim")).toBeNull(); // Ñuble
    expect(svg.querySelector('[data-id="c"]')?.getAttribute("data-dim")).toBeNull(); // Ñuble
  });

  it("al enfocar un nodo, avisa su región hacia afuera (onRegionHover)", () => {
    const onRegion = vi.fn();
    render(<GrafoVinculos nodes={nodes} edges={edges} onRegionHover={onRegion} />);
    const svg = screen.getByRole("img");
    fireEvent.mouseEnter(svg.querySelector('[data-id="a"]')!);
    expect(onRegion).toHaveBeenCalledWith("Ñuble"); // region de 'a' canoniza a Ñuble
    fireEvent.mouseLeave(svg.querySelector('[data-id="a"]')!);
    expect(onRegion).toHaveBeenLastCalledWith(null);
  });

  // ─── «Sin ubicar»: los nodos sin región también se cruzan con la coropleta ───

  it("con SIN_REGION externo, ilumina los nodos sin región y atenúa los ubicados", () => {
    const ns: NodoRed[] = [
      { id: "a", nombre: "U Uno", kind: "universidad", region: "Ñuble" },
      { id: "b", nombre: "Empresa Dos", kind: "empresa", region: null },
      { id: "c", nombre: "Estado Tres", kind: "estado", region: null },
    ];
    const es: AristaRed[] = [
      { desde: "a", hasta: "b", tipo: "convenio" },
      { desde: "a", hasta: "c", tipo: "proyecto" },
    ];
    render(<GrafoVinculos nodes={ns} edges={es} regionExterna={SIN_REGION} />);
    const svg = screen.getByRole("img");
    expect(svg.querySelector('[data-id="a"]')?.getAttribute("data-dim")).toBe("true"); // Ñuble: ubicada
    expect(svg.querySelector('[data-id="b"]')?.getAttribute("data-dim")).toBeNull(); // sin región
    expect(svg.querySelector('[data-id="c"]')?.getAttribute("data-dim")).toBeNull(); // sin región
  });

  it("al enfocar un nodo sin región, avisa SIN_REGION hacia afuera", () => {
    const ns: NodoRed[] = [
      { id: "a", nombre: "U Uno", kind: "universidad", region: "Ñuble" },
      { id: "b", nombre: "Empresa Sin Región", kind: "empresa", region: null },
    ];
    const es: AristaRed[] = [{ desde: "a", hasta: "b", tipo: "convenio" }];
    const onRegion = vi.fn();
    render(<GrafoVinculos nodes={ns} edges={es} onRegionHover={onRegion} />);
    const svg = screen.getByRole("img");
    fireEvent.mouseEnter(svg.querySelector('[data-id="b"]')!);
    expect(onRegion).toHaveBeenCalledWith(SIN_REGION);
  });
});
