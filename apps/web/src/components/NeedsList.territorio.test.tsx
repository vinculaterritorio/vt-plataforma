/**
 * NeedsList — el territorio como dato (#296).
 *
 * Las necesidades anteriores al catálogo guardan el territorio como texto. La
 * conciliación casa las que nombran exactamente una comuna; a las demás les
 * falta que una persona elija la comuna en la ficha. Esta lista es donde se
 * encuentran: las marca y deja filtrarlas. Y la descarga se lleva el filtro
 * que se está mirando.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { NeedsList } from "./NeedsList";
import { listNeeds } from "@/services/needs";

expect.extend(toHaveNoViolations);

vi.mock("@/services/needs", () => ({ listNeeds: vi.fn(), TOPE_DEL_LISTADO: 200 }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const mock = vi.mocked(listNeeds);

const necesidad = (over: Record<string, unknown> = {}) => ({
  id: "n-1",
  title: "Pérdidas post-cosecha en frambuesa",
  description: "Se pierde fruta entre el predio y el packing.",
  territory: "San Carlos",
  communeCut: "16301",
  status: "draft",
  visibility: "private",
  createdAt: "2026-09-01T12:00:00.000Z",
  updatedAt: "2026-09-01T12:00:00.000Z",
  // #329: el listado dice de quién es cada fila y falla cerrado. Sin `true`
  // explícito la fila no se trata como propia (ver NeedsList.propiedad.test).
  organizationName: "Agrícola Las Vegas",
  ownedByActiveOrganization: true,
  ...over,
});

const filaDe = (titulo: string) => screen.getByText(titulo).closest("tr")!;

beforeEach(() => {
  mock.mockReset();
});

describe("NeedsList — qué territorio es una comuna y cuál es texto (#296)", () => {
  it("marca con palabras el territorio que es texto sin código, y no marca la comuna", async () => {
    mock.mockResolvedValue({
      items: [
        necesidad() as never,
        necesidad({ id: "n-2", title: "Riego en el valle", territory: "Valle del Itata", communeCut: null }) as never,
      ],
      total: 2,
    });
    render(<NeedsList />);
    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());

    expect(within(filaDe("Riego en el valle")).getByText("texto sin comuna")).toBeTruthy();
    expect(within(filaDe("Pérdidas post-cosecha en frambuesa")).queryByText("texto sin comuna")).toBeNull();
  });

  it("sin territorio no hay nada que marcar, y si el API no manda el código no se afirma nada", async () => {
    const { communeCut: _sinCampo, ...antigua } = necesidad({ id: "n-3", title: "API anterior" });
    mock.mockResolvedValue({
      items: [
        necesidad({ id: "n-2", title: "Sin territorio", territory: null, communeCut: null }) as never,
        antigua as never,
      ],
      total: 2,
    });
    render(<NeedsList />);
    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    expect(screen.queryByText("texto sin comuna")).toBeNull();
  });
});

describe("NeedsList — filtrar por territorio (#296)", () => {
  it("el filtro pregunta AL SERVIDOR con `territorio`, y se combina con el estado", async () => {
    mock.mockResolvedValue({ items: [necesidad() as never], total: 1 });
    render(<NeedsList conFiltroDeEstado />);
    await waitFor(() => expect(mock).toHaveBeenCalledWith(undefined));

    fireEvent.click(screen.getByRole("button", { name: "Texto sin comuna" }));
    await waitFor(() => expect(mock).toHaveBeenLastCalledWith(undefined, { territorio: "texto" }));

    fireEvent.click(screen.getByRole("button", { name: "Borrador" }));
    await waitFor(() => expect(mock).toHaveBeenLastCalledWith("draft", { territorio: "texto" }));

    fireEvent.click(screen.getByRole("button", { name: "Cualquier territorio" }));
    await waitFor(() => expect(mock).toHaveBeenLastCalledWith("draft"));
  });

  it("el grupo tiene nombre y dice cuál está aplicado; se opera con el teclado", async () => {
    const user = userEvent.setup();
    mock.mockResolvedValue({ items: [necesidad() as never], total: 1 });
    render(<NeedsList conFiltroDeEstado />);
    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());

    const grupo = screen.getByRole("group", { name: "Filtrar por territorio" });
    const boton = within(grupo).getByRole("button", { name: "Con comuna" });
    expect(within(grupo).getByRole("button", { name: "Cualquier territorio" }).getAttribute("aria-pressed")).toBe("true");

    boton.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(mock).toHaveBeenLastCalledWith(undefined, { territorio: "comuna" }));
    await waitFor(() =>
      expect(
        within(screen.getByRole("group", { name: "Filtrar por territorio" }))
          .getByRole("button", { name: "Con comuna" })
          .getAttribute("aria-pressed"),
      ).toBe("true"),
    );
  });

  it("vacío por el filtro de territorio lo dice, y deja la salida puesta", async () => {
    mock.mockResolvedValue({ items: [necesidad() as never], total: 1 });
    render(<NeedsList conFiltroDeEstado canRegister />);
    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());

    mock.mockResolvedValue({ items: [], total: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Texto sin comuna" }));

    await waitFor(() =>
      expect(screen.getByText("Ninguna necesidad con el filtro «Texto sin comuna»")).toBeTruthy(),
    );
    expect(screen.queryByText("No hay necesidades aún")).toBeNull();
    expect(screen.getByRole("button", { name: "Cualquier territorio" })).toBeTruthy();
  });

  it("la descarga CSV se lleva los filtros que se están mirando", async () => {
    mock.mockResolvedValue({ items: [necesidad() as never], total: 1 });
    render(<NeedsList conFiltroDeEstado canExport />);
    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    const enlace = () => screen.getByRole("link", { name: /Descargar CSV/ }).getAttribute("href");
    expect(enlace()).toBe("/api/v1/exports/needs.csv");

    fireEvent.click(screen.getByRole("button", { name: "Texto sin comuna" }));
    await waitFor(() => expect(enlace()).toBe("/api/v1/exports/needs.csv?territorio=texto"));

    fireEvent.click(screen.getByRole("button", { name: "Borrador" }));
    await waitFor(() => expect(enlace()).toBe("/api/v1/exports/needs.csv?status=draft&territorio=texto"));
  });

  it("sin `conFiltroDeEstado` no se pinta: «Mi trabajo» no lo quiere", async () => {
    mock.mockResolvedValue({ items: [necesidad() as never], total: 1 });
    render(<NeedsList />);
    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    expect(screen.queryByRole("group", { name: "Filtrar por territorio" })).toBeNull();
  });

  it("axe sin violaciones con los dos filtros y una fila marcada", async () => {
    mock.mockResolvedValue({
      items: [necesidad({ territory: "Valle del Itata", communeCut: null }) as never],
      total: 1,
    });
    const { container } = render(<NeedsList conFiltroDeEstado canExport />);
    await waitFor(() => expect(screen.getByText("texto sin comuna")).toBeTruthy());
    expect(await axe(container)).toHaveNoViolations();
  });
});
