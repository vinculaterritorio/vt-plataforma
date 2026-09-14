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
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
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

describe("NeedsList — la dirección 40: territorio y filtro de estado", () => {
  it("pinta el territorio, que ya viajaba en el listado y nadie enseñaba", async () => {
    /*
     * `comoNecesidadDeListado` lo devuelve y el tipo `Need` lo declara desde
     * siempre: era una columna de datos que la tabla no tenía. En un producto
     * cuyo objeto es la vinculación con el TERRITORIO, enseñarlo sólo al abrir
     * la ficha es esconder el eje.
     */
    mock.mockResolvedValue({ items: [necesidad({ territory: "San Carlos" }) as never], total: 1 });
    render(<NeedsList />);
    await waitFor(() => expect(screen.getByText("San Carlos")).toBeTruthy());
    expect(screen.getByRole("columnheader", { name: "Territorio" })).toBeTruthy();
  });

  it("sin territorio escribe una raya, no deja la celda en blanco", async () => {
    // Vacía se lee como «no cargó»; la raya dice «no se indicó», que es lo cierto.
    mock.mockResolvedValue({ items: [necesidad({ territory: null }) as never], total: 1 });
    render(<NeedsList />);
    await waitFor(() => expect(screen.getByText("—")).toBeTruthy());
  });

  it("el filtro no se pinta si no se pide: «Mi trabajo» no lo quiere", async () => {
    mock.mockResolvedValue({ items: [necesidad() as never], total: 1 });
    render(<NeedsList />);
    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Todas" })).toBeNull();
  });

  it("filtrar vuelve a PREGUNTAR AL SERVIDOR, no recorta lo ya traído", async () => {
    /*
     * Con el listado cortado en el tope, un `.filter()` sobre lo ya traído
     * buscaría sólo dentro de la primera página y diría «no hay» de lo que sí
     * hay. Por eso se afirma la llamada y no las filas.
     */
    mock.mockResolvedValue({ items: [necesidad() as never], total: 1 });
    const { getByRole } = render(<NeedsList conFiltroDeEstado />);
    await waitFor(() => expect(mock).toHaveBeenCalledWith(undefined));

    fireEvent.click(getByRole("button", { name: "Estructurada" }));
    await waitFor(() => expect(mock).toHaveBeenCalledWith("structured"));

    fireEvent.click(getByRole("button", { name: "Todas" }));
    await waitFor(() => expect(mock).toHaveBeenLastCalledWith(undefined));
  });

  it("vacío POR FILTRO no dice «no hay necesidades aún», y deja la salida puesta", async () => {
    /*
     * El defecto que esto fija, medido al conducirlo: la rama vacía salía antes
     * que el filtro y se lo llevaba por delante. Para volver a «Todas» había que
     * recargar, y el mensaje afirmaba que la organización no tenía ninguna
     * cuando tenía siete, ninguna en ese estado.
     */
    mock.mockResolvedValue({ items: [necesidad() as never], total: 1 });
    const { getByRole } = render(<NeedsList conFiltroDeEstado canRegister />);
    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());

    mock.mockResolvedValue({ items: [], total: 0 });
    fireEvent.click(getByRole("button", { name: "Estructurada" }));

    await waitFor(() => expect(screen.getByText(/Ninguna necesidad en estado/)).toBeTruthy());
    expect(screen.queryByText("No hay necesidades aún")).toBeNull();
    // La salida sigue ahí: un filtro que se esconde cuando no encuentra nada es
    // peor que no tener filtro.
    expect(screen.getByRole("button", { name: "Todas" })).toBeTruthy();
  });

  it("el grupo de estados tiene nombre: cuatro botones sueltos no son un control", async () => {
    mock.mockResolvedValue({ items: [necesidad() as never], total: 1 });
    render(<NeedsList conFiltroDeEstado />);
    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    const grupo = screen.getByRole("group", { name: "Filtrar por estado" });
    expect(grupo).toBeTruthy();
    // `aria-pressed` dice CUÁL está aplicado sin abrir nada.
    expect(screen.getByRole("button", { name: "Todas" }).getAttribute("aria-pressed")).toBe("true");
  });
});
