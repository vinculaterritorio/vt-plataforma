/**
 * Los dos P0 de M13 vistos desde la pantalla.
 *
 * El servidor ya impide guardar una pre-evaluación con la palabra de una
 * decisión. Lo que una interfaz puede romper igualmente es la DISTINCIÓN: si una
 * estimación y un resultado oficial se pintan iguales, quien mira no sabe cuál
 * de los dos puede citar en una reunión.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { ProjectFunding } from "./ProjectFunding";
import { listPrescreens, listApplications, listCriteria } from "@/services/funding";

vi.mock("@/services/funding", () => ({
  listCalls: vi.fn(),
  listPrescreens: vi.fn(),
  listCriteria: vi.fn(),
  createPrescreen: vi.fn(),
  listApplications: vi.fn(),
  createApplication: vi.fn(),
  submitApplication: vi.fn(),
  recordResult: vi.fn(),
}));

const preeval = vi.mocked(listPrescreens);
const postul = vi.mocked(listApplications);
const criterios = vi.mocked(listCriteria);

const pre = (over: Record<string, unknown> = {}) => ({
  id: "pre-1",
  callId: "call-1",
  callName: "Voucher 2026 segunda apertura",
  subjectType: "project",
  subjectId: "proj-1",
  origin: "ia",
  outcome: "probable",
  rationale: "Tiene inicio de actividades y experiencia previa.",
  createdAt: "2026-09-01T00:00:00.000Z",
  binding: false,
  ...over,
});

const app = (over: Record<string, unknown> = {}) => ({
  id: "app-1",
  callId: "call-1",
  callName: "Voucher 2026 segunda apertura",
  instrumentName: "Voucher de Innovación",
  projectId: "proj-1",
  title: "Postulación Voucher",
  status: "cerrada",
  submittedOn: "2026-09-01",
  submissionRef: "FOLIO-123",
  officialResult: "adjudicado",
  resultSourceUrl: "https://www.corfo.cl/resultados/2026-2",
  resultVerifiedOn: "2026-09-05",
  ...over,
});

beforeEach(() => {
  for (const m of [preeval, postul, criterios]) m.mockReset();
  preeval.mockResolvedValue([]);
  postul.mockResolvedValue([]);
  criterios.mockResolvedValue([]);
});

describe("ProjectFunding — los dos P0", () => {
  it("una pre-evaluación se rotula como NO VINCULANTE (RF-006)", async () => {
    preeval.mockResolvedValue([pre() as never]);
    render(<ProjectFunding projectId="proj-1" />);

    const fila = await screen.findByTestId("pre-pre-1");
    expect(within(fila).getByText(/no vinculante/i)).toBeDefined();
  });

  it("y dice que la sugirió la IA, no que la decidió (RF-012)", async () => {
    preeval.mockResolvedValue([pre({ origin: "ia" }) as never]);
    render(<ProjectFunding projectId="proj-1" />);
    const fila = await screen.findByTestId("pre-pre-1");
    expect(within(fila).getByText(/sugerido por IA/i)).toBeDefined();
  });

  it("nunca usa la palabra de una decisión para una estimación", async () => {
    // «Probable» es una estimación. Si la pantalla la tradujera a «Aprobado»
    // porque suena mejor, rompería el P0 sin tocar el servidor.
    preeval.mockResolvedValue([pre({ outcome: "probable" }) as never]);
    render(<ProjectFunding projectId="proj-1" />);
    const fila = await screen.findByTestId("pre-pre-1");
    expect(within(fila).getByText(/Probable/i)).toBeDefined();
    expect(within(fila).queryByText(/aprobad|adjudicad/i)).toBeNull();
  });

  it("un resultado oficial muestra SU FUENTE, y una estimación no tiene ninguna", async () => {
    // Es la diferencia visible entre las dos cosas: una se puede comprobar.
    preeval.mockResolvedValue([pre() as never]);
    postul.mockResolvedValue([app() as never]);
    render(<ProjectFunding projectId="proj-1" />);

    const resultado = await screen.findByTestId("app-app-1");
    const enlace = within(resultado).getByRole("link", { name: /resultado oficial|fuente/i });
    expect(enlace.getAttribute("href")).toBe("https://www.corfo.cl/resultados/2026-2");

    const estimacion = screen.getByTestId("pre-pre-1");
    expect(within(estimacion).queryByRole("link")).toBeNull();
  });

  it("una postulación sin resultado no finge tenerlo", async () => {
    postul.mockResolvedValue([
      app({ status: "presentada", officialResult: null, resultSourceUrl: null }) as never,
    ]);
    render(<ProjectFunding projectId="proj-1" />);
    const fila = await screen.findByTestId("app-app-1");
    expect(within(fila).getByText(/Presentada/i)).toBeDefined();
    expect(within(fila).queryByText(/adjudicad/i)).toBeNull();
  });

  it("los criterios dudosos se ven, no se esconden entre los cumplidos (RF-007)", async () => {
    preeval.mockResolvedValue([pre() as never]);
    criterios.mockResolvedValue([
      { label: "Inicio de actividades", status: "cumplido", note: null } as never,
      { label: "Tamaño de empresa", status: "dudoso", note: null } as never,
    ]);
    render(<ProjectFunding projectId="proj-1" />);

    const fila = await screen.findByTestId("pre-pre-1");
    await waitFor(() => expect(within(fila).getByText(/Tamaño de empresa/)).toBeDefined());
    expect(within(fila).getByText(/dudoso/i)).toBeDefined();
  });

  it("sin nada que mostrar lo explica, sin parecer un error", async () => {
    render(<ProjectFunding projectId="proj-1" />);
    await waitFor(() =>
      expect(screen.getByText(/Todavía no hay financiamiento/i)).toBeDefined(),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("cuando el API falla lo dice", async () => {
    preeval.mockImplementation(() => Promise.reject(new Error("No se pudo cargar.")));
    render(<ProjectFunding projectId="proj-1" />);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("No se pudo cargar.");
  });
});
