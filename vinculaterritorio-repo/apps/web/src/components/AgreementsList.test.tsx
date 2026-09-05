/**
 * Lo que se prueba aquí es lo que distingue a este listado: **muestra el estado
 * efectivo, no el guardado**.
 *
 * Un convenio caducado tiene `status: 'vigente'` en la base —«vencido» no se
 * guarda, se calcula— así que una pantalla que pintara `status` diría que vale
 * un convenio que no vale. Es el fallo exacto que el diseño del módulo evita, y
 * sería absurdo cometerlo en la última capa.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { AgreementsList } from "./AgreementsList";
import { listAgreements, listExpiring } from "@/services/agreements";

vi.mock("@/services/agreements", () => ({
  listAgreements: vi.fn(),
  listExpiring: vi.fn(),
  createAgreement: vi.fn(),
  activateAgreement: vi.fn(),
  terminateAgreement: vi.fn(),
  listParties: vi.fn(),
  addParty: vi.fn(),
  linkProject: vi.fn(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const todos = vi.mocked(listAgreements);
const porVencer = vi.mocked(listExpiring);

const conv = (over: Record<string, unknown> = {}) => ({
  id: "ag-1",
  title: "Convenio marco con la cooperativa",
  kind: "marco",
  summary: null,
  signedOn: "2026-01-10",
  validFrom: "2026-02-01",
  validUntil: "2026-12-31",
  status: "vigente",
  effectiveStatus: "vigente",
  terminatedOn: null,
  terminationNote: null,
  createdAt: "2026-01-10T00:00:00.000Z",
  ...over,
});

beforeEach(() => {
  todos.mockReset();
  porVencer.mockReset();
  porVencer.mockResolvedValue([]);
});

describe("AgreementsList", () => {
  it("muestra el estado EFECTIVO, no el guardado", async () => {
    // La base dice `vigente` porque «vencido» no se guarda. La pantalla tiene
    // que decir «Vencido» o estaría afirmando que vale algo que no vale.
    todos.mockResolvedValue([conv({ status: "vigente", effectiveStatus: "vencido" }) as never]);
    render(<AgreementsList />);

    const fila = await screen.findByTestId("ag-ag-1");
    expect(within(fila).getByText(/Vencido/i)).toBeDefined();
    expect(within(fila).queryByText(/^Vigente$/i)).toBeNull();
  });

  it("y cuando coinciden, dice lo mismo", async () => {
    // El lado que debe pasar: sin él, lo anterior se cumpliría no diciendo
    // «Vigente» nunca.
    todos.mockResolvedValue([conv() as never]);
    render(<AgreementsList />);
    const fila = await screen.findByTestId("ag-ag-1");
    expect(within(fila).getByText(/Vigente/i)).toBeDefined();
  });

  it("distingue un convenio que caducó de uno que alguien terminó", async () => {
    // Los dos han dejado de valer, pero por motivos distintos, y eso importa
    // cuando hay que explicar por qué un proyecto se quedó sin amparo.
    todos.mockResolvedValue([
      conv({ id: "a", title: "Caducado", status: "vigente", effectiveStatus: "vencido" }) as never,
      conv({
        id: "b",
        title: "Cortado",
        status: "terminado",
        effectiveStatus: "terminado",
        terminationNote: "Termino anticipado por acuerdo de las partes.",
      }) as never,
    ]);
    render(<AgreementsList />);

    expect(within(await screen.findByTestId("ag-a")).getByText(/Vencido/i)).toBeDefined();
    const cortado = screen.getByTestId("ag-b");
    expect(within(cortado).getByText(/Terminado/i)).toBeDefined();
    expect(within(cortado).getByText(/acuerdo de las partes/)).toBeDefined();
  });

  it("los que vencen pronto salen arriba, sin ir a buscarlos (RF-007)", async () => {
    // Un aviso que hay que ir a buscar no es un aviso.
    porVencer.mockResolvedValue([conv({ id: "x", title: "Cerca del final" }) as never]);
    todos.mockResolvedValue([conv() as never]);
    render(<AgreementsList />);

    const aviso = await screen.findByTestId("avisos");
    expect(within(aviso).getByText(/Cerca del final/)).toBeDefined();
  });

  it("el aviso distingue el que YA vencio del que vence pronto", async () => {
    // La consulta de RF-007 incluye los ya vencidos, y son mas urgentes, no
    // menos. Llamarlos a todos «vencen pronto» seria inexacto justo en el aviso
    // que existe para que nadie se sorprenda.
    porVencer.mockResolvedValue([
      conv({ id: "x", title: "Ya paso", effectiveStatus: "vencido", validUntil: "2026-08-15" }) as never,
      conv({ id: "y", title: "Todavia no", effectiveStatus: "vigente", validUntil: "2026-10-20" }) as never,
    ]);
    todos.mockResolvedValue([conv() as never]);
    render(<AgreementsList />);

    const aviso = await screen.findByTestId("avisos");
    expect(within(aviso).getByText(/Ya paso — venció el/)).toBeDefined();
    expect(within(aviso).getByText(/Todavia no — vence el/)).toBeDefined();
    expect(within(aviso).queryByText(/vencen pronto/i)).toBeNull();
  });

  it("sin vencimientos próximos no se pinta un aviso vacío", async () => {
    porVencer.mockResolvedValue([]);
    todos.mockResolvedValue([conv() as never]);
    render(<AgreementsList />);
    await screen.findByTestId("ag-ag-1");
    expect(screen.queryByTestId("avisos")).toBeNull();
  });

  it("un borrador no promete vigencia", async () => {
    todos.mockResolvedValue([
      conv({ status: "borrador", effectiveStatus: "borrador", validFrom: null, validUntil: null }) as never,
    ]);
    render(<AgreementsList />);
    const fila = await screen.findByTestId("ag-ag-1");
    expect(within(fila).getByText(/Borrador/i)).toBeDefined();
    expect(within(fila).queryByText(/hasta/i)).toBeNull();
  });

  it("cuando el API falla lo dice", async () => {
    todos.mockImplementation(() => Promise.reject(new Error("No se pudo cargar.")));
    render(<AgreementsList />);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("No se pudo cargar.");
  });

  it("sin convenios lo explica", async () => {
    todos.mockResolvedValue([]);
    render(<AgreementsList />);
    await waitFor(() => expect(screen.getByText(/No hay convenios/i)).toBeDefined());
  });
});
