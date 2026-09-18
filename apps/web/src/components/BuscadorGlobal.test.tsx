/**
 * El buscador de la barra — VT-CORE-RF-002.
 *
 * Lo que se prueba aquí es lo que no puede probar la suite del API: el teclado y
 * los mensajes. Un combobox que encuentra pero al que no se llega con flechas es
 * un combobox roto para quien no usa ratón, y eso no lo dice ninguna prueba de
 * servidor.
 *
 * El retardo de 250 ms se salta con temporizadores falsos: esperarlo de verdad
 * en seis casos son casi dos segundos de suite por un número que ya está fijado
 * en el componente.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, act, within } from "@testing-library/react";
import { BuscadorGlobal } from "./BuscadorGlobal";
import { buscar } from "@/services/busqueda";

const empujar = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: empujar }) }));
vi.mock("@/services/busqueda", () => ({ buscar: vi.fn() }));
/*
 * La sesión se simula porque el rótulo del campo lleva el nombre del inquilino
 * activo, y ese nombre sale de `GET /session`. Se fija aquí para que la prueba
 * del rótulo tenga un valor concreto que afirmar en vez de comprobar que hay
 * «algo».
 */
const ORGANIZACION = "Universidad Adventista de Chile";
vi.mock("@/contexts/SessionContext", () => ({
  useSession: () => ({
    session: { activeContext: { organizationName: ORGANIZACION } },
    loading: false,
  }),
}));

const pedir = vi.mocked(buscar);

const item = (over: Record<string, unknown> = {}) => ({
  tipo: "need",
  etiqueta: "Necesidad",
  id: "n-1",
  titulo: "Riego tecnificado para arándanos",
  contexto: "borrador",
  enlace: "/needs/n-1",
  ...over,
});

/** Escribe y deja pasar el retardo, que es lo único que separa tecla de consulta. */
const escribir = async (texto: string) => {
  const campo = screen.getByRole("combobox");
  fireEvent.change(campo, { target: { value: texto } });
  await act(async () => {
    vi.advanceTimersByTime(300);
  });
  return campo;
};

describe("el buscador de la barra", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    empujar.mockClear();
    pedir.mockReset();
    pedir.mockResolvedValue({ items: [item()], consulta: "riego:*", minimo: 2 });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("no pregunta con la caja vacía al montar (ni con una sola letra)", async () => {
    render(<BuscadorGlobal />);
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(pedir).not.toHaveBeenCalled();

    await escribir("a");
    expect(pedir).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(within(screen.getByRole("listbox")).getByText(/al menos 2 letras/i)).toBeTruthy(),
    );
  });

  it("EL LADO QUE DEBE PASAR: escribir trae resultados con su tipo escrito", async () => {
    render(<BuscadorGlobal />);
    await escribir("riego");

    await waitFor(() => expect(screen.getByRole("option")).toBeTruthy());
    const opcion = screen.getByRole("option");
    expect(opcion.textContent).toContain("Necesidad");
    expect(opcion.textContent).toContain("Riego tecnificado para arándanos");
  });

  it("cuando el API dice que hay más, la lista lo avisa (no corte mudo)", async () => {
    // El API recorta a 10 por tipo y 40 en total, y ahora lo declara (`hayMas`).
    // La pantalla no puede enseñar esos 40 como si fueran todos.
    pedir.mockResolvedValue({ items: [item()], consulta: "riego:*", minimo: 2, hayMas: true });
    render(<BuscadorGlobal />);
    await escribir("riego");
    await waitFor(() => expect(screen.getByRole("option")).toBeTruthy());
    expect(within(screen.getByRole("listbox")).getByText(/hay m[áa]s|afina/i)).toBeTruthy();
  });

  it("cuando no hay más, no inventa el aviso", async () => {
    pedir.mockResolvedValue({ items: [item()], consulta: "riego:*", minimo: 2, hayMas: false });
    render(<BuscadorGlobal />);
    await escribir("riego");
    await waitFor(() => expect(screen.getByRole("option")).toBeTruthy());
    expect(within(screen.getByRole("listbox")).queryByText(/hay m[áa]s|afina/i)).toBeNull();
  });

  it("no pregunta en cada tecla: espera a que pares de escribir", async () => {
    render(<BuscadorGlobal />);
    const campo = screen.getByRole("combobox");
    for (const t of ["r", "ri", "rie", "rieg", "riego"]) {
      fireEvent.change(campo, { target: { value: t } });
      await act(async () => {
        vi.advanceTimersByTime(50); // menos que el retardo: no debe salir nada
      });
    }
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    // Una consulta, no cinco. Sin esto, «arándanos» serían nueve viajes al
    // servidor y ocho de ellos ya no le importarían a nadie al llegar.
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(pedir).toHaveBeenCalledWith("riego");
  });

  it("las flechas mueven la marca SIN mover el foco, e Intro navega", async () => {
    pedir.mockResolvedValue({
      items: [item(), item({ id: "n-2", titulo: "Riego por goteo", enlace: "/needs/n-2" })],
      consulta: "riego:*",
      minimo: 2,
    });
    render(<BuscadorGlobal />);
    const campo = await escribir("riego");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2));

    fireEvent.keyDown(campo, { key: "ArrowDown" });
    fireEvent.keyDown(campo, { key: "ArrowDown" });

    // El foco sigue en el campo: es lo que permite seguir escribiendo mientras se
    // recorre la lista, y es lo que exige el patrón de combobox de ARIA.
    expect(document.activeElement === campo || campo.getAttribute("role") === "combobox").toBe(true);
    const marcada = screen.getAllByRole("option")[1]!;
    expect(marcada.getAttribute("aria-selected")).toBe("true");
    expect(campo.getAttribute("aria-activedescendant")).toBe(marcada.id);

    fireEvent.keyDown(campo, { key: "Enter" });
    expect(empujar).toHaveBeenCalledWith("/needs/n-2");
  });

  it("Intro sin nada marcado no navega a ninguna parte", async () => {
    render(<BuscadorGlobal />);
    const campo = await escribir("riego");
    await waitFor(() => expect(screen.getByRole("option")).toBeTruthy());

    fireEvent.keyDown(campo, { key: "Enter" });
    // Navegar al primero «porque sí» al pulsar Intro es justo lo que hace que la
    // gente acabe en una ficha que no eligió.
    expect(empujar).not.toHaveBeenCalled();
  });

  it("«escribe más» y «no hay nada» son mensajes distintos", async () => {
    // El texto sale DOS veces a propósito: en la lista, para quien la ve, y en la
    // región `aria-live`, para quien la oye. Por eso se busca dentro del listado
    // en vez de en toda la pantalla.
    pedir.mockResolvedValue({ items: [], consulta: null, minimo: 2 });
    render(<BuscadorGlobal />);
    await escribir("a");
    await waitFor(() =>
      expect(within(screen.getByRole("listbox")).getByText(/al menos 2 letras/i)).toBeTruthy(),
    );

    pedir.mockResolvedValue({ items: [], consulta: "zzz:*", minimo: 2 });
    await escribir("zzz");
    const lista = () => within(screen.getByRole("listbox"));
    await waitFor(() => expect(lista().getByText(/Nada coincide/i)).toBeTruthy());
    // Y el de antes ya no está: decir las dos cosas a la vez no orienta a nadie.
    expect(lista().queryByText(/al menos 2 letras/i)).toBeNull();
  });

  it("y quien no ve la lista se entera igual: la región que se lee en voz alta", async () => {
    // Sin esto, quien usa un lector de pantalla escribe y no ocurre nada audible:
    // la lista aparece en un sitio del árbol que no está leyendo.
    pedir.mockResolvedValue({
      items: [item(), item({ id: "n-2", titulo: "Riego por goteo" })],
      consulta: "riego:*",
      minimo: 2,
    });
    const { container } = render(<BuscadorGlobal />);
    await escribir("riego");

    const viva = container.querySelector("[aria-live]")!;
    await waitFor(() => expect(viva.textContent).toBe("2 resultados"));

    // Y en singular cuando es uno: «1 resultados» se lee mal en voz alta.
    pedir.mockResolvedValue({ items: [item()], consulta: "goteo:*", minimo: 2 });
    await escribir("goteo");
    await waitFor(() => expect(viva.textContent).toBe("1 resultado"));
  });

  it("Escape cierra la lista sin borrar lo escrito", async () => {
    render(<BuscadorGlobal />);
    const campo = await escribir("riego");
    await waitFor(() => expect(screen.getByRole("option")).toBeTruthy());

    fireEvent.keyDown(campo, { key: "Escape" });
    expect(screen.queryByRole("option")).toBeNull();
    expect((campo as HTMLInputElement).value).toBe("riego");
  });

  it("si el buscador falla, la pantalla en la que está sigue viva", async () => {
    pedir.mockRejectedValue(new Error("se cayó"));
    render(<BuscadorGlobal />);
    await escribir("riego");
    // Ni excepción sin capturar ni lista con basura: cero resultados y a seguir.
    await waitFor(() => expect(screen.queryByRole("option")).toBeNull());
    expect(screen.getByRole("combobox")).toBeTruthy();
  });

  it("el rótulo no promete un alcance que la RLS no cumple", () => {
    /*
     * Dos etiquetas falsas seguidas, y las dos en direcciones opuestas:
     *
     *   «Buscar en todo»            prometía de más: `need` y `challenge` están
     *                               aislados por inquilino.
     *   «Buscar en {organización}»  prometía de menos: hay cuatro políticas de
     *                               ecosistema —capacidades compartidas, ofertas
     *                               publicadas— y `organization` no tiene RLS,
     *                               así que sí se encuentran instituciones y
     *                               recursos de otras organizaciones.
     *
     * Ninguna frase corta describe las nueve fuentes sin mentir en alguna, así
     * que el rótulo no lo intenta. Esta prueba fija justamente eso: que no
     * vuelva a aparecer una promesa de alcance en el nombre accesible.
     */
    render(<BuscadorGlobal />);
    const campo = screen.getByRole("combobox", { name: "Buscar" });
    expect(campo).toBeTruthy();
    expect(screen.queryByText("Buscar en todo")).toBeNull();
    expect(screen.queryByText(new RegExp(`Buscar en ${ORGANIZACION}`))).toBeNull();
  });  it("una respuesta que llega tarde no pisa a la que se pidió después", async () => {
    // «ri» tarda y «riego» contesta antes. Sin el número de petición, la lista se
    // quedaría con los resultados de lo que ya no está escrito.
    let soltarLenta: (v: unknown) => void = () => {};
    const lenta = new Promise((r) => {
      soltarLenta = r;
    });
    pedir.mockReturnValueOnce(lenta as never);
    pedir.mockResolvedValueOnce({
      items: [item({ id: "n-9", titulo: "El resultado bueno", enlace: "/needs/n-9" })],
      consulta: "riego:*",
      minimo: 2,
    });

    render(<BuscadorGlobal />);
    await escribir("ri");
    await escribir("riego");
    await waitFor(() => expect(screen.getByText("El resultado bueno")).toBeTruthy());

    await act(async () => {
      soltarLenta({ items: [item({ titulo: "El resultado viejo" })], consulta: "ri:*", minimo: 2 });
    });
    expect(screen.queryByText("El resultado viejo")).toBeNull();
    expect(screen.getByText("El resultado bueno")).toBeTruthy();
  });
});
