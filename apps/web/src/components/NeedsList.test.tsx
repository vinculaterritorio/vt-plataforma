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
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { NeedsList } from "./NeedsList";

expect.extend(toHaveNoViolations);
import { listNeeds } from "@/services/needs";
import { listChallenges } from "@/services/challenges";

// La fábrica del mock tiene que declarar TODO lo que el componente importa
// del módulo: si falta un nombre, Vitest no lo deja `undefined`, revienta el
// módulo entero y la pantalla no renderiza NADA. Pasó al extraer el aviso a
// `ListaCortada`, que trajo consigo el import de `TOPE_DEL_LISTADO`.
vi.mock("@/services/needs", () => ({ listNeeds: vi.fn(), TOPE_DEL_LISTADO: 200 }));
// La lista pregunta por los desafíos sólo cuando hay una necesidad convertida:
// es lo que decide si la Secretaría Técnica la lee (ver el último bloque).
vi.mock("@/services/challenges", () => ({ listChallenges: vi.fn() }));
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
  // #329: el listado dice de quién es cada fila y falla cerrado. Sin `true`
  // explícito la fila no se trata como propia (ver NeedsList.propiedad.test).
  organizationName: "Agrícola Las Vegas",
  ownedByActiveOrganization: true,
  ...over,
});

beforeEach(() => {
  mock.mockReset();
  vi.mocked(listChallenges).mockReset().mockResolvedValue([]);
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

describe("NeedsList — ordenar por columna (#225)", () => {
  /*
   * El orden existía aquí desde ceb71a1 y ninguna prueba lo tocaba, y no decía
   * nada a quien usa lector de pantalla: sin `aria-sort` en ninguna cabecera.
   * Ahora es el mismo `useOrden` que desafíos y proyectos.
   *
   * El API entrega las cuatro en un orden que no es ninguno de los probados.
   */
  const cuatro = () =>
    [
      necesidad({ id: "n-a", title: "Riego", status: "converted", territory: "Coihueco", updatedAt: "2026-09-02T12:00:00.000Z" }),
      necesidad({ id: "n-b", title: "Agua potable", status: "structured", territory: null, updatedAt: "2026-09-04T12:00:00.000Z" }),
      necesidad({ id: "n-c", title: "Éxodo juvenil", status: "draft", territory: "San Carlos", updatedAt: "2026-09-01T12:00:00.000Z" }),
      necesidad({ id: "n-d", title: "Bodega fría", status: "draft", territory: "Bulnes", updatedAt: "2026-09-03T12:00:00.000Z" }),
    ] as never[];

  const titulos = () =>
    screen
      .getAllByRole("row")
      .slice(1)
      .map((r) => within(r).getByRole("link").textContent);
  const cabecera = (nombre: string) => screen.getByRole("columnheader", { name: nombre });
  const botonDe = (nombre: string) => within(cabecera(nombre)).getByRole("button");

  it("por defecto manda «Actualizado», más reciente primero, y sólo esa cabecera lleva aria-sort", async () => {
    mock.mockResolvedValue({ items: cuatro(), total: 4 });
    render(<NeedsList />);
    await screen.findByRole("table");

    expect(cabecera("Actualizado").getAttribute("aria-sort")).toBe("descending");
    for (const otra of ["Título", "Estado", "Territorio", "Quién puede verlo"]) {
      expect(cabecera(otra).hasAttribute("aria-sort")).toBe(false);
    }
    expect(titulos()).toEqual(["Agua potable", "Bodega fría", "Riego", "Éxodo juvenil"]);
  });

  it("Título arranca A→Z, no Z→A, y al volver a pulsarlo invierte", async () => {
    mock.mockResolvedValue({ items: cuatro(), total: 4 });
    const user = userEvent.setup();
    render(<NeedsList />);
    await screen.findByRole("table");

    await user.click(botonDe("Título"));
    expect(cabecera("Título").getAttribute("aria-sort")).toBe("ascending");
    expect(cabecera("Actualizado").hasAttribute("aria-sort")).toBe(false);
    expect(titulos()).toEqual(["Agua potable", "Bodega fría", "Éxodo juvenil", "Riego"]);

    await user.click(botonDe("Título"));
    expect(cabecera("Título").getAttribute("aria-sort")).toBe("descending");
    expect(titulos()).toEqual(["Riego", "Éxodo juvenil", "Bodega fría", "Agua potable"]);
  });

  it("Estado sigue el ciclo de la necesidad; a igual estado, conserva el orden del servidor", async () => {
    mock.mockResolvedValue({ items: cuatro(), total: 4 });
    const user = userEvent.setup();
    render(<NeedsList />);
    await screen.findByRole("table");

    await user.click(botonDe("Estado"));
    expect(cabecera("Estado").getAttribute("aria-sort")).toBe("ascending");
    // Borrador (Éxodo, Bodega: en el orden en que llegaron) → Estructurada → Convertida.
    expect(titulos()).toEqual(["Éxodo juvenil", "Bodega fría", "Agua potable", "Riego"]);

    await user.click(botonDe("Estado"));
    expect(cabecera("Estado").getAttribute("aria-sort")).toBe("descending");
    expect(titulos()).toEqual(["Riego", "Agua potable", "Éxodo juvenil", "Bodega fría"]);
  });

  it("Territorio: A→Z y Z→A, y la que no lo indicó va al final en los dos sentidos", async () => {
    mock.mockResolvedValue({ items: cuatro(), total: 4 });
    const user = userEvent.setup();
    render(<NeedsList />);
    await screen.findByRole("table");

    await user.click(botonDe("Territorio"));
    expect(cabecera("Territorio").getAttribute("aria-sort")).toBe("ascending");
    expect(titulos()).toEqual(["Bodega fría", "Riego", "Éxodo juvenil", "Agua potable"]);

    await user.click(botonDe("Territorio"));
    expect(cabecera("Territorio").getAttribute("aria-sort")).toBe("descending");
    expect(titulos()).toEqual(["Éxodo juvenil", "Riego", "Bodega fría", "Agua potable"]);
  });

  it("se ordena con el teclado: Intro y Espacio sobre el botón de la cabecera", async () => {
    mock.mockResolvedValue({ items: cuatro(), total: 4 });
    const user = userEvent.setup();
    render(<NeedsList />);
    await screen.findByRole("table");

    // El orden de tabulación es el orden visual de las columnas. Desde #329
    // «Organización» va junto al título.
    await user.tab();
    expect(document.activeElement).toBe(botonDe("Título"));
    await user.tab();
    expect(document.activeElement).toBe(botonDe("Organización"));
    await user.tab();
    expect(document.activeElement).toBe(botonDe("Estado"));
    await user.keyboard("{Enter}");
    expect(cabecera("Estado").getAttribute("aria-sort")).toBe("ascending");
    await user.keyboard(" ");
    expect(cabecera("Estado").getAttribute("aria-sort")).toBe("descending");
  });

  it("la tabla ordenable no tiene violaciones de axe", async () => {
    mock.mockResolvedValue({ items: cuatro(), total: 4 });
    const { container } = render(<NeedsList conFiltroDeEstado />);
    await screen.findByRole("table");
    expect(await axe(container)).toHaveNoViolations();
  });
});

/*
 * «Quién puede verlo» decía «Privada · solo tu organización» de TODA necesidad.
 * Desde que enviar un desafío a revisión lo comparte con la Secretaría Técnica,
 * ella lee también la necesidad de la que nació, y la sigue leyendo después de
 * decidir. La lista lo deduce del estado del desafío, que el API ya entrega.
 */
describe("NeedsList — quién puede ver una necesidad convertida", () => {
  const desafio = (over: Record<string, unknown>) =>
    ({ id: "ch-1", needId: "n-conv", status: "draft", visibility: "private", ...over }) as never;
  const dos = () => ({
    items: [
      necesidad({ id: "n-borr", title: "Sin convertir" }),
      necesidad({ id: "n-conv", title: "Convertida", status: "converted" }),
    ] as never,
    total: 2,
  });
  const celda = (titulo: string) => {
    const fila = screen
      .getAllByRole("row")
      .slice(1)
      .find((r) => within(r).queryByRole("link", { name: titulo }))!;
    return within(fila).getAllByRole("cell").at(-1)!.textContent;
  };

  it("con su desafío enviado, la lee también la Secretaría Técnica; la que no se convirtió, no", async () => {
    mock.mockResolvedValue(dos());
    vi.mocked(listChallenges).mockResolvedValue([desafio({ status: "submitted" })]);
    render(<NeedsList />);
    await screen.findByRole("table");
    expect(celda("Convertida")).toBe(
      "Tu organización, la Secretaría Técnica y, si es una empresa, las universidades, que la leen sin poder cambiarla",
    );
    expect(celda("Sin convertir")).toBe("Privada · solo tu organización");
  });

  it("la sigue leyendo cuando el desafío ya se revisó", async () => {
    mock.mockResolvedValue(dos());
    vi.mocked(listChallenges).mockResolvedValue([desafio({ status: "admissible" })]);
    render(<NeedsList />);
    await screen.findByRole("table");
    expect(celda("Convertida")).toBe(
      "Tu organización, la Secretaría Técnica y, si es una empresa, las universidades, que la leen sin poder cambiarla",
    );
  });

  // Decisión del dueño del 02-10-2026: la convertida de una empresa la leen las
  // universidades aunque el desafío siga en borrador. Ya no es «solo tu organización».
  it("con su desafío todavía en borrador la leen las universidades si es de una empresa; la Secretaría Técnica, no", async () => {
    mock.mockResolvedValue(dos());
    vi.mocked(listChallenges).mockResolvedValue([desafio({ status: "draft" })]);
    render(<NeedsList />);
    await screen.findByRole("table");
    expect(celda("Convertida")).toBe(
      "Tu organización y, si es una empresa, las universidades, que la leen sin poder cambiarla",
    );
    expect(celda("Sin convertir")).toBe("Privada · solo tu organización");
    expect(listChallenges).toHaveBeenCalledTimes(1);
  });

  it("si los desafíos no se pueden leer, no promete privacidad: dice de qué depende", async () => {
    mock.mockResolvedValue(dos());
    vi.mocked(listChallenges).mockRejectedValue(new Error("caído"));
    render(<NeedsList />);
    await screen.findByRole("table");
    expect(celda("Convertida")).toBe(
      "Tu organización y, si es una empresa, las universidades; también la Secretaría Técnica si su desafío ya no está en borrador",
    );
    // La que no se convirtió no depende de esa lectura.
    expect(celda("Sin convertir")).toBe("Privada · solo tu organización");
  });

  it("sin ninguna convertida no pregunta por los desafíos", async () => {
    mock.mockResolvedValue({ items: [necesidad() as never], total: 1 });
    render(<NeedsList />);
    await screen.findByRole("table");
    expect(listChallenges).not.toHaveBeenCalled();
  });

  it("#345 · bajo 768px el enlace de título y el CTA miden al menos 44px de alto", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const css = readFileSync(resolve(import.meta.dirname, "NeedsList.module.css"), "utf8");
    const movil = css.slice(css.indexOf("@media (max-width: 767px)"));
    expect(movil).toMatch(/\.titleLink\s*\{[^}]*min-height:\s*44px/);
    expect(movil).toMatch(/\.cta\s*\{[^}]*min-height:\s*44px/);
  });
});
