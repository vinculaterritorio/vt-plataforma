/**
 * Primer test de componente del frontend. Hasta hoy no podia existir: la
 * configuracion de vitest usaba `environment: 'node'` y solo recogia `.test.ts`,
 * asi que @testing-library/react estaba declarado como dependencia y no podia
 * ejecutar nada.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import { ProjectsList } from "./ProjectsList";
import { listProjects } from "@/services/projects";

vi.mock("@/services/projects", () => ({ listProjects: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const mock = vi.mocked(listProjects);

const proyecto = (over: Record<string, unknown> = {}) => ({
  id: "p-1",
  title: "Cadena de frio en Nuble",
  summary: null,
  status: "ejecucion",
  challengeId: null,
  startedOn: null,
  deadline: null,
  closedAt: null,
  closureNote: null,
  createdAt: "2026-09-01T12:00:00.000Z",
  updatedAt: "2026-09-01T12:00:00.000Z",
  ...over,
});

// Las llaves NO son estilo. `() => mock.mockReset()` devuelve el mock, y vitest
// trata una funcion devuelta desde beforeEach como teardown: la LLAMA al acabar
// el test. Con la implementacion que rechaza, eso disparaba una promesa
// rechazada que nadie esperaba y el test caia con el error del propio caso.
beforeEach(() => {
  mock.mockReset();
});

describe("ProjectsList", () => {
  it("muestra el estado traducido, no el id del wire", async () => {
    mock.mockResolvedValue({ proyectos: [proyecto() as never], total: 1 });
    render(<ProjectsList />);

    expect(await screen.findByText("Cadena de frio en Nuble")).toBeDefined();
    // Acotado a la tabla: el selector de filtro contiene una opcion por estado,
    // asi que buscar «En ejecucion» en toda la pagina encuentra dos y no
    // distingue la fila del desplegable.
    const tabla = within(screen.getByRole("table"));
    expect(tabla.getByText("En ejecución")).toBeDefined();
    expect(tabla.queryByText("ejecucion")).toBeNull();
  });

  it("el titulo es un enlace real a la ficha, no una fila que escucha clics", async () => {
    // Una fila con onClick no se abre con el teclado ni se puede abrir en otra
    // pestana. El enlace real es lo que hace la fila accionable de verdad.
    mock.mockResolvedValue({ proyectos: [proyecto() as never], total: 1 });
    render(<ProjectsList />);

    const enlace = await screen.findByRole("link", { name: /Cadena de frio/ });
    expect(enlace.getAttribute("href")).toBe("/projects/p-1");
  });

  it("cuando el API falla dice que fallo, y no finge una lista vacia", async () => {
    // Es la diferencia entre «no tienes proyectos» y «no pudimos preguntarlo».
    // Confundirlas hace que alguien cree un proyecto que ya existia.
    // mockRejectedValue crea la promesa rechazada AL CONFIGURAR el mock, antes de
    // que nadie la consuma, y Node la marca como rechazo no manejado. Con
    // mockImplementation la promesa nace cuando el componente la pide.
    mock.mockImplementation(() => Promise.reject(new Error("No se pudo contactar el servidor.")));
    render(<ProjectsList />);

    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("No se pudo contactar el servidor.");
    expect(screen.queryByText(/No hay proyectos/)).toBeNull();
  });

  it("sin proyectos explica que hacer, sin parecer un error", async () => {
    mock.mockResolvedValue({ proyectos: [], total: 0 });
    render(<ProjectsList />);

    await waitFor(() => expect(screen.getByText(/No hay proyectos/)).toBeDefined());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("un proyecto cerrado se distingue de uno suspendido", async () => {
    mock.mockResolvedValue({ proyectos: [
      proyecto({ id: "a", title: "Terminado", status: "cierre" }) as never,
      proyecto({ id: "b", title: "En pausa", status: "suspendido" }) as never,
    ], total: 1 });
    render(<ProjectsList />);

    await screen.findByText("Terminado");
    const tabla = within(screen.getByRole("table"));
    expect(tabla.getByText("Cerrado")).toBeDefined();
    expect(tabla.getByText("Suspendido")).toBeDefined();
  });
});

describe("ProjectsList: filtros", () => {
  it("al elegir un estado lo pide al API, no filtra en el navegador", async () => {
    // Filtrar en el cliente mentiría en cuanto la lista pasara de una página:
    // diría «no hay proyectos en ejecución» mostrando sólo los primeros N.
    mock.mockResolvedValue({ proyectos: [proyecto() as never], total: 1 });
    render(<ProjectsList />);
    await screen.findByText("Cadena de frio en Nuble");

    fireEvent.change(screen.getByLabelText(/Estado/i), { target: { value: "suspendido" } });

    await waitFor(() => expect(mock).toHaveBeenLastCalledWith({ status: "suspendido", q: "" }));
  });

  it("«Todos» quita el filtro en vez de mandar una cadena vacia como estado", async () => {
    // El API responde 400 a un estado que no existe, y "" no existe.
    mock.mockResolvedValue({ proyectos: [proyecto() as never], total: 1 });
    render(<ProjectsList />);
    await screen.findByText("Cadena de frio en Nuble");

    const selector = screen.getByLabelText(/Estado/i);
    fireEvent.change(selector, { target: { value: "suspendido" } });
    await waitFor(() => expect(mock).toHaveBeenLastCalledWith({ status: "suspendido", q: "" }));

    fireEvent.change(selector, { target: { value: "" } });
    await waitFor(() => expect(mock).toHaveBeenLastCalledWith({ status: "", q: "" }));
  });

  it("sin resultados con filtro puesto lo dice distinto que sin ninguno", async () => {
    // «No hay proyectos» con un filtro activo hace que alguien cree uno que ya
    // existe en otro estado.
    mock.mockResolvedValue({ proyectos: [], total: 0 });
    render(<ProjectsList />);
    await waitFor(() => expect(screen.getByText(/No hay proyectos/)).toBeDefined());

    fireEvent.change(screen.getByLabelText(/Estado/i), { target: { value: "cierre" } });
    await waitFor(() => expect(screen.getByText(/con ese filtro/i)).toBeDefined());
  });

  it('dice CUÁNTOS proyectos hay, no sólo que la lista llegó al tope', async () => {
    /*
     * Hasta el 12-09-2026 esta pantalla pasaba `total={null}` siempre, porque el
     * API no lo decía: `GET /projects` devolvía TODOS los de la organización.
     * Medido contra la base de desarrollo: 53 filas en una sola petición.
     */
    mock.mockResolvedValue({
      proyectos: Array.from({ length: 200 }, (_, i) =>
        proyecto({ id: `p-${i}`, title: `Proyecto ${i}` }),
      ) as never,
      total: 341,
    });
    render(<ProjectsList />);
    await waitFor(() => expect(screen.getByText(/se muestran 200 de 341/i)).toBeDefined());
  });

  it('y calla cuando están todos: un aviso permanente se ignora', async () => {
    mock.mockResolvedValue({ proyectos: [proyecto()] as never, total: 1 });
    render(<ProjectsList />);
    // Se espera a que la carga HAYA ocurrido antes de afirmar una ausencia: una
    // ausencia comprobada demasiado pronto es cierta por accidente y no mide nada.
    await waitFor(() => expect(mock).toHaveBeenCalled());
    expect(screen.queryByText(/se muestran/i)).toBeNull();
  });

});
