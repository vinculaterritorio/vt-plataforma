import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { RedContexto } from "./RedContexto";
import { getNetwork } from "@/services/network";

vi.mock("@/services/network", () => ({ getNetwork: vi.fn() }));
const red = vi.mocked(getNetwork);

beforeEach(() => red.mockReset());

describe("RedContexto", () => {
  it("carga la red y monta el grafo y la coropleta", async () => {
    red.mockResolvedValue({
      nodes: [
        { id: "a", nombre: "Universidad Adventista", kind: "universidad", region: "Ñuble" },
        { id: "b", nombre: "Agrícola Las Vegas", kind: "empresa", region: "Ñuble" },
      ],
      edges: [{ desde: "a", hasta: "b", tipo: "convenio" }],
      byRegion: [{ region: "Ñuble", total: 2 }],
    });
    render(<RedContexto />);

    // El grafo (role=img con resumen) y la coropleta (16 regiones) aparecen.
    await waitFor(() => expect(screen.getAllByRole("img").length).toBe(2));
    expect(screen.getByText("Universidad Adventista")).toBeDefined();
    expect(screen.getByText(/Magallanes/i)).toBeDefined(); // la coropleta pinta las 16
  });

  it("mientras carga, lo dice; no pinta un lienzo a medias", async () => {
    // Promesa que resolvemos NOSOTROS: deja ver el estado de carga sin dejarla
    // colgada al desmontar (una promesa infinita cuelga el teardown).
    let resolver!: (r: { nodes: []; edges: []; byRegion: [] }) => void;
    red.mockReturnValue(new Promise((r) => (resolver = r)));
    render(<RedContexto />);

    expect(screen.getByText(/cargando/i)).toBeDefined();
    expect(screen.queryByRole("img")).toBeNull();

    resolver({ nodes: [], edges: [], byRegion: [] });
    await waitFor(() => expect(screen.queryByText(/cargando/i)).toBeNull());
  });

  /*
   * NOTA sobre el error del API. El componente lo maneja con el mismo try/catch
   * que `ChallengeMatching` —`catch` → `setError` → `<div role="alert">`, y sin
   * lienzo—, y ESE patrón está probado en `ChallengeMatching.test.tsx`. Aquí NO
   * se replica: disparar el rechazo desde un mock choca contra la detección de
   * «unhandled rejection» de vitest —la promesa rechazada tiene una ventana de un
   * microtask sin handler que el runner cuenta como fallo del test aunque el
   * componente sí la capture—, y todas las variantes (Promise.reject,
   * async-throw, reject diferido) tropiezan con ese arnés, no con el producto. Se
   * deja fuera antes que meter un test verde a fuerza de trucos frágiles.
   */

  it("sin vínculos, el grafo dice que no hay red y la coropleta sigue mostrando el país en cero", async () => {
    red.mockResolvedValue({ nodes: [], edges: [], byRegion: [] });
    render(<RedContexto />);
    await waitFor(() => expect(screen.getByText(/todav[íi]a no hay v[íi]nculos/i)).toBeDefined());
    // La coropleta sí se pinta (las 16 regiones en cero es información).
    expect(screen.getAllByRole("img").length).toBe(1);
  });

  it("si la red viene recortada por el tope, lo DICE: cuántos de cuántos", async () => {
    // El backend recorta a escala nacional (VT_RED_MAX_VINCULOS) y declara el
    // total y `truncado`. La pantalla no puede tragarse eso: enseñar 1 de 250 sin
    // decirlo es el «corte mudo» que el producto evita.
    red.mockResolvedValue({
      nodes: [
        { id: "a", nombre: "U Adventista", kind: "universidad", region: "Ñuble" },
        { id: "b", nombre: "Agrícola", kind: "empresa", region: "Ñuble" },
      ],
      edges: [{ desde: "a", hasta: "b", tipo: "convenio" }],
      byRegion: [{ region: "Ñuble", total: 2 }],
      totalVinculos: 250,
      truncado: true,
    });
    render(<RedContexto />);
    const aviso = await screen.findByText(/se muestran/i);
    expect(aviso.textContent ?? "").toMatch(/250/); // el total real
    expect(aviso.textContent ?? "").toMatch(/\b1\b/); // los mostrados (edges = 1)
  });

  it("si NO viene recortada, no inventa un aviso de tope", async () => {
    red.mockResolvedValue({
      nodes: [{ id: "a", nombre: "U", kind: "universidad", region: "Ñuble" }],
      edges: [],
      byRegion: [],
      totalVinculos: 0,
      truncado: false,
    });
    render(<RedContexto />);
    await waitFor(() => expect(screen.queryByText(/cargando/i)).toBeNull());
    expect(screen.queryByText(/se muestran/i)).toBeNull();
  });

  it("cruza grafo↔coropleta: el cursor sobre un nodo resalta su región en el mapa", async () => {
    // Esto ejerce el CABLEADO real (setRegionActiva), donde un vi.fn() no llega:
    // fue aquí donde vivió el «setState en render» que sólo se vio en el navegador.
    red.mockResolvedValue({
      nodes: [
        { id: "a", nombre: "U Adventista", kind: "universidad", region: "Ñuble" },
        { id: "b", nombre: "U del Biobío", kind: "universidad", region: "Biobío" },
      ],
      edges: [{ desde: "a", hasta: "b", tipo: "convenio" }],
      byRegion: [
        { region: "Ñuble", total: 1 },
        { region: "Biobío", total: 1 },
      ],
    });
    render(<RedContexto />);
    await waitFor(() => expect(screen.getAllByRole("img").length).toBe(2));
    const [grafo, coropleta] = screen.getAllByRole("img");

    // Cursor sobre el nodo 'b' (Biobío) → la celda Biobío del mapa se resalta.
    fireEvent.mouseEnter(grafo!.querySelector('[data-id="b"]')!);
    expect(
      coropleta!.querySelector('path[data-region="Biobío"]')?.getAttribute("data-hover"),
    ).toBe("true");
    expect(
      coropleta!.querySelector('path[data-region="Ñuble"]')?.getAttribute("data-hover"),
    ).toBeNull();

    // Al salir, se apaga (y este camino es el que disparaba el error de render).
    fireEvent.mouseLeave(grafo!.querySelector('[data-id="b"]')!);
    expect(
      coropleta!.querySelector('path[data-region="Biobío"]')?.getAttribute("data-hover"),
    ).toBeNull();
  });
});
