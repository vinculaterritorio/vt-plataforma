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

// La fábrica del mock tiene que declarar TODO lo que el componente importa
// del módulo: si falta un nombre, Vitest no lo deja `undefined`, revienta el
// módulo entero y la pantalla no renderiza NADA. Pasó al extraer el aviso a
// `ListaCortada`, que trajo consigo el import de `TOPE_DEL_LISTADO`.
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

  it("sin cabecera avisa del tope, pero NO se inventa un total", async () => {
    /*
     * `total: null` es «no lo sé», no cero.
     *
     * Esta prueba afirmaba antes que en ese caso no se dijera NADA, y eso era
     * peor: con 200 filas y un tope de 200 puede faltar de todo, y callarlo es
     * el mismo defecto que este aviso vino a cerrar. Desde que la lógica vive
     * en `ListaCortada` se dice el tope —cierto pase lo que pase— y se sigue
     * sin afirmar una cifra que nadie mandó.
     */
    mock.mockResolvedValue({ items: muchas(200) as never, total: null });
    render(<NeedsList />);

    expect(await screen.findByText(/se muestran las primeras 200/i)).toBeDefined();
    expect(
      screen.queryByText(/de 2\d\d/i),
      "se inventó un total que el API no mandó",
    ).toBeNull();
  });
});

/**
 * La tabla tiene que llamarse de alguna manera.
 *
 * MEDIDO CONDUCIENDO EL PRODUCTO el 09-09-2026. En «Mi trabajo», `WorkQueue`
 * escribe «Pendientes · No hay nada pendiente en esta organización» y justo
 * debajo esta lista pintaba una tabla con una necesidad dentro. Leído seguido,
 * es una contradicción: la línea de arriba dice que no hay nada y la de abajo
 * enseña algo. No lo eran —son dos cosas distintas—, pero nada lo decía: la
 * tabla era un `<table>` pelado, sin título ni nombre accesible.
 *
 * axe no lo marca, porque no es una infracción WCAG. Es peor: se entiende mal.
 * Y para quien navega con lector de pantalla, una tabla sin nombre en una
 * página con dos tablas no se distingue de la otra.
 */
describe("NeedsList — la tabla dice qué lista es", () => {
  beforeEach(() => vi.clearAllMocks());

  it("siempre tiene nombre accesible, aunque no se le pase título", async () => {
    mock.mockResolvedValue({ items: [necesidad()], total: 1 } as never);
    render(<NeedsList />);
    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    const tabla = screen.getByRole("table");
    expect(
      tabla.getAttribute("aria-label") ?? tabla.getAttribute("aria-labelledby"),
      "la tabla no se llama de ninguna manera",
    ).toBeTruthy();
  });

  it("con título, lo escribe como encabezado y la tabla lo toma como nombre", async () => {
    mock.mockResolvedValue({ items: [necesidad()], total: 1 } as never);
    render(<NeedsList titulo="Borradores" />);
    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());

    // Visible, para quien lee la pantalla y necesita saber qué lista es ésta.
    expect(screen.getByRole("heading", { name: "Borradores" })).toBeTruthy();
    // Y atado a la tabla, para quien no la ve.
    expect(screen.getByRole("table", { name: "Borradores" })).toBeTruthy();
  });

  it("sin título no inventa un encabezado en la pantalla", async () => {
    // El otro lado: en `/needs` el `<h1>` ya dice «Necesidades», y un segundo
    // encabezado repitiéndolo sería ruido.
    mock.mockResolvedValue({ items: [necesidad()], total: 1 } as never);
    render(<NeedsList />);
    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    expect(screen.queryByRole("heading")).toBeNull();
  });
});
