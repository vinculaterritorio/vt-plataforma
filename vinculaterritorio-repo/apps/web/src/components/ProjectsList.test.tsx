/**
 * Primer test de componente del frontend. Hasta hoy no podia existir: la
 * configuracion de vitest usaba `environment: 'node'` y solo recogia `.test.ts`,
 * asi que @testing-library/react estaba declarado como dependencia y no podia
 * ejecutar nada.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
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
    mock.mockResolvedValue([proyecto() as never]);
    render(<ProjectsList />);

    expect(await screen.findByText("Cadena de frio en Nuble")).toBeDefined();
    expect(screen.getByText("En ejecución")).toBeDefined();
    expect(screen.queryByText("ejecucion")).toBeNull();
  });

  it("el titulo es un enlace real a la ficha, no una fila que escucha clics", async () => {
    // Una fila con onClick no se abre con el teclado ni se puede abrir en otra
    // pestana. El enlace real es lo que hace la fila accionable de verdad.
    mock.mockResolvedValue([proyecto() as never]);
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
    mock.mockResolvedValue([]);
    render(<ProjectsList />);

    await waitFor(() => expect(screen.getByText(/No hay proyectos/)).toBeDefined());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("un proyecto cerrado se distingue de uno suspendido", async () => {
    mock.mockResolvedValue([
      proyecto({ id: "a", title: "Terminado", status: "cierre" }) as never,
      proyecto({ id: "b", title: "En pausa", status: "suspendido" }) as never,
    ]);
    render(<ProjectsList />);

    expect(await screen.findByText("Cerrado")).toBeDefined();
    expect(screen.getByText("Suspendido")).toBeDefined();
  });
});
