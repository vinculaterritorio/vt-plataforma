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
    mock.mockResolvedValue({ items: [necesidad() as never], total: 1 });
    render(<NeedsList canRegister />);

    expect(await screen.findByText("Pérdidas post-cosecha en frambuesa")).toBeDefined();
    expect(enlaceRegistrar(), "la lista llena se quedaba sin puerta a /needs/new").toBeDefined();
  });

  it("el otro lado: con la lista llena y SIN permiso, no ofrece nada", async () => {
    mock.mockResolvedValue({ items: [necesidad() as never], total: 1 });
    render(<NeedsList canRegister={false} />);

    expect(await screen.findByText("Pérdidas post-cosecha en frambuesa")).toBeDefined();
    expect(enlaceRegistrar()).toBeUndefined();
  });

  it("con la lista VACÍA sigue habiendo puerta, y sólo con permiso", async () => {
    mock.mockResolvedValue({ items: [], total: 0 });
    const { unmount } = render(<NeedsList canRegister />);
    await waitFor(() => expect(enlaceRegistrar()).toBeDefined());
    unmount();

    mock.mockResolvedValue({ items: [], total: 0 });
    render(<NeedsList canRegister={false} />);
    expect(await screen.findByText(/representante empresarial/i)).toBeDefined();
    expect(enlaceRegistrar()).toBeUndefined();
  });
});

/**
 * El corte de la lista se dice, y sólo cuando lo hay.
 *
 * Hasta el 08-09-2026 esta lista se cortaba en el tope del API sin avisar: con
 * 213 necesidades se veían 200 y la pantalla se leía igual que si hubiera 200 en
 * total. El dato para decirlo ya viajaba —`X-Total-Count`— y el cliente HTTP lo
 * tiraba.
 *
 * Las tres comprobaciones son el mismo control por sus tres lados. La segunda es
 * la que más importa: un aviso que sale siempre se deja de leer, y entonces no
 * avisa de nada el día que sí sobra algo.
 */
describe("NeedsList — el corte no es mudo", () => {
  const muchas = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ ...necesidad(), id: `n-${i}`, title: `Necesidad ${i}` }));

  it("dice cuántas hay de verdad cuando la lista viene cortada", async () => {
    mock.mockResolvedValue({ items: muchas(200) as never, total: 213 });
    render(<NeedsList />);

    expect(
      await screen.findByText(/se muestran 200 de 213/i),
      "la lista venía cortada y la pantalla no lo decía",
    ).toBeDefined();
  });

  it("y NO lo dice cuando están todas: un aviso permanente se ignora", async () => {
    mock.mockResolvedValue({ items: muchas(7) as never, total: 7 });
    render(<NeedsList />);

    await screen.findByText("Necesidad 0");
    expect(
      screen.queryByText(/se muestran/i),
      "avisa de un corte que no existe",
    ).toBeNull();
  });

  it("y tampoco afirma un número cuando el API no lo manda", async () => {
    // `total: null` es «no lo sé», no cero. Inventar un total sería peor que
    // callarse: la pantalla estaría afirmando algo que nadie le dijo.
    mock.mockResolvedValue({ items: muchas(200) as never, total: null });
    render(<NeedsList />);

    await screen.findByText("Necesidad 0");
    expect(
      screen.queryByText(/se muestran/i),
      "se inventó un total que el API no mandó",
    ).toBeNull();
  });
});
