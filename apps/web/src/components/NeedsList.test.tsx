/**
 * NeedsList — el primer eslabón de la cadena tiene que tener puerta.
 *
 * `canRegister` se calculaba en la página y sólo se consumía en la rama vacía.
 * Con la lista llena la pantalla «Necesidades» no ofrecía ningún camino a
 * `/needs/new`, así que el representante empresarial —el único rol que puede
 * registrar— tenía que saberse el atajo por «Mi trabajo». Medido el 05-09-2026
 * en http://localhost:3000/needs con la sesión de Rodrigo: siete filas y cero
 * enlaces a /needs/new.
 *
 * Los dos lados en el mismo archivo: quien puede lo ve, quien no puede no lo
 * ve. Un enlace que aparece para todos sería el defecto contrario —le ofrece a
 * una gestora institucional una pantalla que va a rechazarla.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { NeedsList } from "./NeedsList";
import { listNeeds } from "@/services/needs";

vi.mock("@/services/needs", () => ({ listNeeds: vi.fn() }));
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
  originalText: "Se pierde fruta entre el predio y el packing.",
  territory: "San Carlos",
  status: "draft",
  visibility: "private",
  createdAt: "2026-09-01T12:00:00.000Z",
  updatedAt: "2026-09-01T12:00:00.000Z",
  ...over,
});

beforeEach(() => {
  mock.mockReset();
});

/** El enlace a registrar, mirando el href y no el texto: el texto cambia. */
const enlaceRegistrar = () =>
  screen.queryAllByRole("link").find((a) => a.getAttribute("href") === "/needs/new");

describe("NeedsList — puerta a registrar", () => {
  it("con la lista LLENA y permiso, ofrece registrar otra", async () => {
    mock.mockResolvedValue([necesidad() as never]);
    render(<NeedsList canRegister />);

    expect(await screen.findByText("Pérdidas post-cosecha en frambuesa")).toBeDefined();
    expect(enlaceRegistrar(), "la lista llena se quedaba sin puerta a /needs/new").toBeDefined();
  });

  it("el otro lado: con la lista llena y SIN permiso, no ofrece nada", async () => {
    mock.mockResolvedValue([necesidad() as never]);
    render(<NeedsList canRegister={false} />);

    expect(await screen.findByText("Pérdidas post-cosecha en frambuesa")).toBeDefined();
    expect(enlaceRegistrar()).toBeUndefined();
  });

  it("con la lista VACÍA sigue habiendo puerta, y sólo con permiso", async () => {
    mock.mockResolvedValue([]);
    const { unmount } = render(<NeedsList canRegister />);
    await waitFor(() => expect(enlaceRegistrar()).toBeDefined());
    unmount();

    mock.mockResolvedValue([]);
    render(<NeedsList canRegister={false} />);
    expect(await screen.findByText(/representante empresarial/i)).toBeDefined();
    expect(enlaceRegistrar()).toBeUndefined();
  });
});
