import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { GrafoVinculos } from "./GrafoVinculos";
import type { NodoRed, AristaRed } from "@/services/network";
import { SIN_REGION } from "@/lib/regionesChile";

import { CATALOGO_REGIONES } from "@/mocks/catalogo-territorial";
import { crearCanon } from "@/lib/regionesChile";

/** El mismo canonizador que arma la pantalla, contra el catálogo de prueba. */
const canon = crearCanon(CATALOGO_REGIONES);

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
    render(<GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} />);
    const svg = screen.getByRole("img");
    /*
     * Un punto por organización, y su nombre SIEMPRE disponible en el `<title>`.
     * Se dejó de comprobar con `getByText` el 18-09-2026: desde que el grafo se
     * dibuja como la referencia, el nombre visible es sólo el de los
     * concentradores. Eso es una decisión visual; el nombre accesible no se
     * pierde, y esta prueba es de «hay un nodo por organización», no de
     * tipografía.
     */
    const puntos = [...svg.querySelectorAll("circle[data-kind]")];
    expect(puntos.length).toBe(nodes.length);
    const nombres = [...svg.querySelectorAll("title")].map((t) => t.textContent);
    expect(nombres.some((n) => n?.includes("Universidad Adventista"))).toBe(true);
    expect(nombres.some((n) => n?.includes("Agrícola Las Vegas"))).toBe(true);
    // Las aristas son <path data-arista> (curvas): dos, una por vínculo.
    const lineas = svg.querySelectorAll('path[data-arista]');
    expect(lineas.length).toBe(2);
  });

  it("pone la organización que registra los vínculos en el centro del lienzo", () => {
    // 'a' es origen de las dos aristas → es la propia, va al centro (280,280).
    render(<GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} />);
    const svg = screen.getByRole("img");
    const propia = svg.querySelector('[data-kind="universidad"]');
    expect(propia?.getAttribute("cx")).toBe("280");
    expect(propia?.getAttribute("cy")).toBe("280");
  });

  it("distingue el tipo de organización por color de nodo (data-kind)", () => {
    render(<GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} />);
    const svg = screen.getByRole("img");
    expect(svg.querySelector('[data-kind="universidad"]')).not.toBeNull();
    expect(svg.querySelector('[data-kind="empresa"]')).not.toBeNull();
    expect(svg.querySelector('[data-kind="estado"]')).not.toBeNull();
  });

  it("distingue convenio de proyecto en la arista (data-tipo)", () => {
    render(<GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} />);
    const svg = screen.getByRole("img");
    expect(svg.querySelector('path[data-tipo="convenio"]')).not.toBeNull();
    expect(svg.querySelector('path[data-tipo="proyecto"]')).not.toBeNull();
  });

  it("tiene nombre accesible: no es un dibujo mudo", () => {
    render(<GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} />);
    // role=img con aria-label que resume la red (3 organizaciones, 2 vínculos).
    const svg = screen.getByRole("img");
    expect(svg.getAttribute("aria-label") ?? "").toMatch(/3.*organiza.*2.*v[íi]nculo/i);
  });

  it("sin datos, dice que no hay red en vez de pintar un lienzo vacío", () => {
    render(<GrafoVinculos canonRegion={canon} nodes={[]} edges={[]} />);
    expect(screen.getByText(/sin v[íi]nculos|no hay red|todav[íi]a/i)).toBeDefined();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("el layout es determinista: dos renders dan las mismas posiciones", () => {
    const { unmount } = render(<GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} />);
    const pos1 = [...screen.getByRole("img").querySelectorAll("[data-kind]")].map(
      (n) => `${n.getAttribute("cx")},${n.getAttribute("cy")}`,
    );
    unmount();
    render(<GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} />);
    const pos2 = [...screen.getByRole("img").querySelectorAll("[data-kind]")].map(
      (n) => `${n.getAttribute("cx")},${n.getAttribute("cy")}`,
    );
    expect(pos2).toEqual(pos1);
  });

  // ─── Foco compartido con la coropleta: resaltar atenúa el resto ───

  it("enfocar un nodo lo resalta y atenúa los que no son vecinos", () => {
    render(<GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} />);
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
    render(<GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} onSelectNode={onSelect} />);
    const svg = screen.getByRole("img");
    fireEvent.click(svg.querySelector('[data-id="a"]')!);
    expect(onSelect).toHaveBeenCalledWith("a");
    expect(svg.querySelector('[data-id="a"]')?.getAttribute("data-selected")).toBe("true");
  });

  it("un aviso accesible nombra el nodo en foco y cuántos vínculos tiene", () => {
    render(<GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} />);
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
    render(<GrafoVinculos canonRegion={canon} nodes={ns} edges={es} regionExterna="Ñuble" />);
    const svg = screen.getByRole("img");
    expect(svg.querySelector('[data-id="b"]')?.getAttribute("data-dim")).toBe("true"); // Biobío
    expect(svg.querySelector('[data-id="a"]')?.getAttribute("data-dim")).toBeNull(); // Ñuble
    expect(svg.querySelector('[data-id="c"]')?.getAttribute("data-dim")).toBeNull(); // Ñuble
  });

  it("al enfocar un nodo, avisa su región hacia afuera (onRegionHover)", () => {
    const onRegion = vi.fn();
    render(<GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} onRegionHover={onRegion} />);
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
    render(<GrafoVinculos canonRegion={canon} nodes={ns} edges={es} regionExterna={SIN_REGION} />);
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
    render(<GrafoVinculos canonRegion={canon} nodes={ns} edges={es} onRegionHover={onRegion} />);
    const svg = screen.getByRole("img");
    fireEvent.mouseEnter(svg.querySelector('[data-id="b"]')!);
    expect(onRegion).toHaveBeenCalledWith(SIN_REGION);
  });
});

/*
 * ─────────────────────── EL MARCO TIENE QUE CONTENER LO QUE DIBUJA (18-09-2026)
 *
 * Visto EN EL NAVEGADOR con once nodos: la vista «por tipo» reparte las
 * contrapartes en dos columnas y el `viewBox` estaba escrito a mano
 * (`8 132 544 316`), así que a partir de cierto número de nodos los de arriba y
 * los de abajo quedaban CORTADOS por el borde de la tarjeta. La suite no podía
 * verlo: con tres o cuatro nodos el recorte no llega, y ningún test miraba la
 * relación entre las posiciones y el marco.
 *
 * Esto lo fija: sea cual sea el número de nodos, todos caen dentro del `viewBox`.
 */
describe("GrafoVinculos · el marco contiene el dibujo", () => {
  const conNodos = (n: number) => {
    const nodes = Array.from({ length: n }, (_, i) => ({
      id: `n${i}`,
      nombre: `Organización ${i}`,
      kind: i % 2 === 0 ? "universidad" : "empresa",
      region: "Ñuble",
    }));
    // Todas cuelgan de la primera: es el caso que abre las columnas al máximo.
    const edges = nodes.slice(1).map((n, i) => ({
      desde: "n0",
      hasta: n.id,
      tipo: (i % 2 === 0 ? "convenio" : "proyecto") as "convenio" | "proyecto",
    }));
    return { nodes, edges };
  };

  it.each([4, 11, 20])("con %i nodos ninguno queda fuera del marco", (n) => {
    const { nodes, edges } = conNodos(n);
    render(<GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} />);
    const svg = screen.getByRole("img");
    const [vx, vy, vw, vh] = (svg.getAttribute("viewBox") ?? "")
      .split(/\s+/)
      .map(Number) as [number, number, number, number];

    const cuerpos = [...svg.querySelectorAll("circle[data-kind]")];
    expect(cuerpos.length).toBe(n);
    for (const c of cuerpos) {
      const cx = Number(c.getAttribute("cx"));
      const cy = Number(c.getAttribute("cy"));
      const r = Number(c.getAttribute("r"));
      expect(cx - r, `${c.getAttribute("data-kind")} se sale por la izquierda`)
        .toBeGreaterThanOrEqual(vx);
      expect(cx + r, "se sale por la derecha").toBeLessThanOrEqual(vx + vw);
      expect(cy - r, "se sale por ARRIBA").toBeGreaterThanOrEqual(vy);
      expect(cy + r, "se sale por ABAJO").toBeLessThanOrEqual(vy + vh);
    }
  });
});

/*
 * ────────────────── EL GRAFO ES LA RED DE «CHILE VINCULADO» (18-09-2026, tarde)
 *
 * El dueño miró la pantalla y dijo que los nodos no se parecían a la referencia:
 * allí son PUNTOS con halo, dispersos por una simulación de fuerzas, con el
 * tamaño contando los vínculos y el nombre sólo en los concentradores. Aquí eran
 * esferas grandes con iniciales dentro, en dos columnas, y con el nombre y la
 * región de CADA una. Autorizó quitar la vista «por tipo» para conseguirlo.
 *
 * Lo que estas pruebas fijan no es el aspecto —eso se mira en el navegador— sino
 * las tres decisiones que lo sostienen y que un refactor puede deshacer sin
 * querer: no hay dos vistas, el radio CUENTA vínculos, y el nombre no se escribe
 * en todos porque cuarenta nombres son una mancha, no un mapa.
 */
describe("GrafoVinculos · la red como la referencia", () => {
  const red = (n: number, extra: { desde: string; hasta: string }[] = []) => {
    const nodes = Array.from({ length: n }, (_, i) => ({
      id: `n${i}`,
      nombre: `Organización ${i}`,
      kind: "empresa",
      region: "Ñuble",
    }));
    const edges = [
      ...nodes.slice(1).map((x) => ({ desde: "n0", hasta: x.id, tipo: "convenio" as const })),
      ...extra.map((e) => ({ ...e, tipo: "proyecto" as const })),
    ];
    return { nodes, edges };
  };

  it("no hay dos vistas que elegir: la red es una sola", () => {
    const { nodes, edges } = red(6);
    render(<GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} />);
    expect(screen.queryByRole("button", { name: /por tipo/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^fuerza$/i })).toBeNull();
  });

  it("el radio del nodo cuenta sus vínculos: el concentrador es MAYOR que una hoja", () => {
    const { nodes, edges } = red(6);
    render(<GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} />);
    const svg = screen.getByRole("img");
    const radio = (id: string) =>
      Number(svg.querySelector(`[data-id="${id}"] circle[data-kind]`)?.getAttribute("r"));
    // n0 tiene cinco vínculos; n1 tiene uno.
    expect(radio("n0")).toBeGreaterThan(radio("n1"));
  });

  it("el nombre se escribe en los concentradores, no en cada punto", () => {
    // n0 es el ancla (5 vínculos) y n1 tiene DOS (uno extra): los dos llevan
    // nombre. n2..n5 tienen uno solo y se quedan en punto, como en la referencia.
    const { nodes, edges } = red(6, [{ desde: "n1", hasta: "n2" }]);
    render(<GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} />);
    const svg = screen.getByRole("img");
    const conNombre = [...svg.querySelectorAll("[data-etiqueta]")].map((e) =>
      e.getAttribute("data-etiqueta"),
    );
    expect(conNombre).toContain("n0");
    expect(conNombre).toContain("n1");
    expect(conNombre).not.toContain("n3");
    // Pero el nombre SIGUE estando para quien no ve el dibujo: cada punto lleva
    // su <title>. Quitar la etiqueta es una decisión visual, no de accesibilidad.
    expect(svg.querySelector('[data-id="n3"] title')?.textContent).toMatch(/Organización 3/);
  });

  it("al señalar un punto sin nombre, aparece el suyo", () => {
    const { nodes, edges } = red(6);
    render(<GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} />);
    const svg = screen.getByRole("img");
    fireEvent.mouseEnter(svg.querySelector('[data-id="n3"]')!);
    const conNombre = [...svg.querySelectorAll("[data-etiqueta]")].map((e) =>
      e.getAttribute("data-etiqueta"),
    );
    expect(conNombre).toContain("n3");
  });
});

/**
 * Decisión 3 de ADR-075: el mapa realza por cobertura, o no, y las DOS ramas
 * están implementadas.
 *
 * Lo que se fija aquí no es que «se ilumine» —eso sería una afirmación sobre
 * píxeles— sino POR QUÉ se ilumina cada nodo, que es lo que el atributo
 * `data-alcance` hace comprobable. Una organización de otra región que declara
 * operar en Ñuble tiene que iluminarse al señalar Ñuble **sin moverse de su
 * sitio**: el mapa sigue diciendo dónde está cada una.
 */
describe("GrafoVinculos · realce por cobertura (decisión 3 de ADR-075)", () => {
  const conCobertura: NodoRed[] = [
    { id: "a", nombre: "Universidad Adventista", kind: "universidad", region: "Ñuble" },
    // Está en Biobío y declara operar en Ñuble: la fila que separa las dos ramas.
    { id: "b", nombre: "Consultora de Concepción", kind: "empresa", region: "Biobío", cubre: ["Ñuble"] },
  ];
  const vinculo: AristaRed[] = [{ desde: "a", hasta: "b", tipo: "convenio" }];

  const alcanceDe = (svg: HTMLElement, id: string) =>
    svg.querySelector(`g[data-id="${id}"]`)?.getAttribute("data-alcance") ?? null;

  it("POR DEFECTO no realza: señalar Ñuble ilumina sólo a quien ESTÁ en Ñuble", () => {
    render(
      <GrafoVinculos canonRegion={canon} nodes={conCobertura} edges={vinculo} regionExterna="Ñuble" />,
    );
    const svg = screen.getByRole("img");

    expect(alcanceDe(svg, "a")).toBe("domicilio");
    expect(alcanceDe(svg, "b")).toBe(null);
    expect(svg.querySelector('g[data-id="b"]')?.getAttribute("data-dim")).toBe("true");
  });

  it("LA OTRA RAMA: con el realce encendido, la de cobertura se ilumina y DICE por qué", () => {
    render(
      <GrafoVinculos
        canonRegion={canon}
        nodes={conCobertura}
        edges={vinculo}
        regionExterna="Ñuble"
        realzaCobertura
      />,
    );
    const svg = screen.getByRole("img");

    expect(alcanceDe(svg, "a")).toBe("domicilio");
    expect(alcanceDe(svg, "b")).toBe("cobertura");
    expect(svg.querySelector('g[data-id="b"]')?.getAttribute("data-dim")).toBe(null);
  });

  it("quien está Y opera en la misma región sale como «ambas»", () => {
    const nodos: NodoRed[] = [
      { id: "a", nombre: "UnACh", kind: "universidad", region: "Ñuble", cubre: ["Ñuble"] },
      { id: "b", nombre: "Otra", kind: "empresa", region: "Ñuble" },
    ];
    render(
      <GrafoVinculos
        canonRegion={canon}
        nodes={nodos}
        edges={[{ desde: "a", hasta: "b", tipo: "convenio" }]}
        regionExterna="Ñuble"
        realzaCobertura
      />,
    );

    expect(alcanceDe(screen.getByRole("img"), "a")).toBe("ambas");
  });

  /*
   * CUBRIR UNA REGIÓN NO UBICA A NADIE.
   *
   * «Sin ubicar» agrupa a las organizaciones que no han declarado comuna. Si la
   * cobertura contara ahí, esa cifra bajaría sin que nadie hubiera declarado
   * nada, y el mapa diría que el corpus está más completo de lo que está.
   */
  it("el realce NO alcanza a «sin ubicar», ni con la política encendida", () => {
    const nodos: NodoRed[] = [
      { id: "a", nombre: "Sin comuna", kind: "empresa", region: null },
      { id: "b", nombre: "Cubre Ñuble", kind: "empresa", region: "Biobío", cubre: ["Ñuble"] },
    ];
    render(
      <GrafoVinculos
        canonRegion={canon}
        nodes={nodos}
        edges={[{ desde: "a", hasta: "b", tipo: "convenio" }]}
        regionExterna={SIN_REGION}
        realzaCobertura
      />,
    );
    const svg = screen.getByRole("img");

    expect(alcanceDe(svg, "a")).toBe("domicilio");
    expect(alcanceDe(svg, "b")).toBe(null);
  });

  it("sin cobertura declarada el nodo no se rompe: ausente es lista vacía, no «cubre todo»", () => {
    render(
      <GrafoVinculos canonRegion={canon} nodes={nodes} edges={edges} regionExterna="Ñuble" realzaCobertura />,
    );
    const svg = screen.getByRole("img");

    for (const id of ["a", "b", "c"]) expect(alcanceDe(svg, id)).toBe("domicilio");
  });
});
