/**
 * #355 (interina I-29) · El gobierno regional en el listado de necesidades.
 *
 * Con la relación de observación vigente, `GET /needs` le sirve las
 * convertidas de empresas de su región como FICHA MÍNIMA (`NeedObservada`):
 * `id, title, status, region, observada: true, ownedByActiveOrganization: false`.
 *
 * Lo que se mide:
 *  1. La fila observada lleva «Observada · sólo lectura» con texto y forma.
 *  2. No inventa lo que no llegó: ni nombre de organización, ni fecha
 *     («Invalid Date»), ni territorio; enseña la región.
 *  3. Nada se deduce de `kind` ni de ser ajena: sin `observada: true` no hay marca.
 *  4. Quien observa no recibe el filtro de territorio (el API responde 400).
 *  5. La fila sigue siendo un enlace real; axe sin violaciones.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { NeedsList } from "./NeedsList";
import { listNeeds } from "@/services/needs";
import { listChallenges } from "@/services/challenges";

expect.extend(toHaveNoViolations);

vi.mock("@/services/needs", () => ({ listNeeds: vi.fn(), TOPE_DEL_LISTADO: 200 }));
vi.mock("@/services/challenges", () => ({ listChallenges: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const mock = vi.mocked(listNeeds);

/** Exactamente lo que manda el API (gobierno-regional-observa-http.test.ts, G1). */
const OBSERVADA = {
  id: "n-observada",
  title: "Frío para el frigorífico",
  status: "converted",
  region: "Ñuble",
  observada: true,
  ownedByActiveOrganization: false,
};

/** Una ajena que lee una universidad: sin `observada`, no lleva la marca. */
const AJENA = {
  id: "n-ajena",
  title: "Pérdidas post-cosecha en frambuesa",
  description: "x",
  territory: "Chillán",
  communeCut: "16101",
  status: "converted",
  visibility: "private",
  createdAt: "2026-10-01T12:00:00.000Z",
  updatedAt: "2026-10-01T12:00:00.000Z",
  version: 1,
  organizationName: "Agrícola del Itata SpA",
  ownedByActiveOrganization: false,
};

beforeEach(() => {
  mock.mockReset();
  vi.mocked(listChallenges).mockReset().mockResolvedValue([]);
});

const filaDe = (titulo: string) =>
  screen
    .getAllByRole("row")
    .slice(1)
    .find((r) => within(r).queryByRole("link", { name: titulo }))!;

const celdaDe = (titulo: string, columna: string) => {
  const cabeceras = screen.getAllByRole("columnheader").map((c) => c.textContent ?? "");
  const i = cabeceras.findIndex((c) => c.includes(columna));
  expect(i, `columna «${columna}»`).toBeGreaterThanOrEqual(0);
  return within(filaDe(titulo)).getAllByRole("cell")[i]!;
};

describe("#355 · NeedsList — la necesidad observada", () => {
  it("lleva la marca «Observada · sólo lectura», con texto y un icono", async () => {
    mock.mockResolvedValue({ items: [OBSERVADA] as never, total: 1 });
    render(<NeedsList conFiltroDeEstado />);
    await screen.findByRole("table");
    const org = celdaDe(OBSERVADA.title, "Organización");
    expect(org.textContent).toContain("Observada · sólo lectura");
    // Forma además de texto: el icono existe y no se lee dos veces.
    expect(org.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(org.textContent).not.toContain("Otra organización");
  });

  it("no inventa lo que no llegó: sin nombre, sin fecha inválida, con la región", async () => {
    mock.mockResolvedValue({ items: [OBSERVADA] as never, total: 1 });
    render(<NeedsList conFiltroDeEstado />);
    await screen.findByRole("table");
    expect(celdaDe(OBSERVADA.title, "Organización").textContent).toContain("No se muestra");
    expect(celdaDe(OBSERVADA.title, "Organización").textContent).not.toContain("Sin dato");
    expect(celdaDe(OBSERVADA.title, "Territorio").textContent).toBe("Ñuble");
    expect(celdaDe(OBSERVADA.title, "Actualizado").textContent).toBe("—");
    expect(document.body.textContent).not.toMatch(/Invalid Date/);
    expect(celdaDe(OBSERVADA.title, "Quién puede verlo").textContent).toMatch(
      /la tuya la lee porque observa su región, sin poder cambiarla/,
    );
  });

  it("sin `observada: true` no hay marca, aunque sea ajena y convertida", async () => {
    mock.mockResolvedValue({ items: [AJENA, { ...OBSERVADA, id: "n-x", title: "Sin marca", observada: "true" }] as never, total: 2 });
    render(<NeedsList conFiltroDeEstado />);
    await screen.findByRole("table");
    expect(celdaDe(AJENA.title, "Organización").textContent).not.toContain("Observada");
    expect(celdaDe("Sin marca", "Organización").textContent).not.toContain("Observada");
  });

  it("a quien observa no se le ofrece el filtro de territorio; a la universidad sí", async () => {
    mock.mockResolvedValue({ items: [OBSERVADA] as never, total: 1 });
    const { unmount } = render(<NeedsList conFiltroDeEstado />);
    await screen.findByRole("table");
    expect(screen.queryByRole("group", { name: "Filtrar por territorio" })).toBeNull();
    expect(screen.getByRole("group", { name: "Filtrar por estado" })).toBeTruthy();
    unmount();
    mock.mockResolvedValue({ items: [AJENA] as never, total: 1 });
    render(<NeedsList conFiltroDeEstado />);
    await screen.findByRole("table");
    expect(screen.getByRole("group", { name: "Filtrar por territorio" })).toBeTruthy();
  });

  it("la fila es un enlace real a su ficha y se alcanza con el teclado; axe sin violaciones", async () => {
    mock.mockResolvedValue({ items: [OBSERVADA] as never, total: 1 });
    const { container } = render(<NeedsList />);
    await screen.findByRole("table");
    const enlace = screen.getByRole("link", { name: OBSERVADA.title });
    expect(enlace.getAttribute("href")).toBe("/needs/n-observada");
    await userEvent.tab();
    // El primer foco de la tabla es una cabecera ordenable; se llega al enlace tabulando.
    for (let i = 0; i < 10 && document.activeElement !== enlace; i++) await userEvent.tab();
    expect(document.activeElement).toBe(enlace);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("#355 · H1 del CONTRA — el filtro de territorio no deja sin salida", () => {
  it("organización `estado` (conFiltroDeTerritorio=false), cero filas y filtro de estado puesto: no se ofrece el de territorio", async () => {
    mock.mockResolvedValue({ items: [] as never, total: 0 });
    render(<NeedsList conFiltroDeEstado conFiltroDeTerritorio={false} />);
    await screen.findByText("No hay necesidades aún");
    expect(screen.queryByRole("group", { name: "Filtrar por territorio" })).toBeNull();
    const estados = screen.getByRole("group", { name: "Filtrar por estado" });
    await userEvent.click(within(estados).getByRole("button", { name: "Borrador" }));
    await screen.findByText(/Ninguna necesidad en estado «Borrador»/);
    expect(screen.queryByRole("group", { name: "Filtrar por territorio" })).toBeNull();
    // Nunca se pidió un filtro de territorio.
    for (const llamada of mock.mock.calls) expect(llamada[1]).toBeUndefined();
  });

  it("si el servidor rechaza un filtro, el error conserva los filtros y se sale sin recargar", async () => {
    mock
      .mockResolvedValueOnce({ items: [AJENA] as never, total: 1 })
      .mockRejectedValueOnce(new Error("La lectura de un organismo del Estado no se filtra por comuna ni por territorio."))
      .mockResolvedValueOnce({ items: [AJENA] as never, total: 1 });
    render(<NeedsList conFiltroDeEstado />);
    await screen.findByRole("table");
    const territorio = screen.getByRole("group", { name: "Filtrar por territorio" });
    await userEvent.click(within(territorio).getByRole("button", { name: "Con comuna" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/no se filtra por comuna/);
    expect(screen.getByRole("group", { name: "Filtrar por estado" })).toBeTruthy();
    // Sin recuento inventado («0 visibles») mientras hay error.
    expect(document.body.textContent).not.toMatch(/0 necesidades visibles/);
    await userEvent.click(
      within(screen.getByRole("group", { name: "Filtrar por territorio" })).getByRole("button", {
        name: "Cualquier territorio",
      }),
    );
    expect(await screen.findByRole("table")).toBeTruthy();
  });
});
