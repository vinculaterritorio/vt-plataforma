import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { GrafoVinculos } from "./GrafoVinculos";
import type { NodoRed, AristaRed } from "@/services/network";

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
    // Las aristas son <line data-arista>: dos, una por vínculo.
    const svg = screen.getByRole("img");
    const lineas = svg.querySelectorAll('line[data-arista]');
    expect(lineas.length).toBe(2);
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
    expect(svg.querySelector('line[data-tipo="convenio"]')).not.toBeNull();
    expect(svg.querySelector('line[data-tipo="proyecto"]')).not.toBeNull();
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
});
