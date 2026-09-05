/**
 * Lo que se prueba aquí es lo mismo de siempre: que la pantalla no ofrezca lo
 * que el API va a rechazar. En M08 la regla que importa es que agrupar una
 * brecha es decisión de quien la registró, no de quien agrupa.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { TrainingGaps } from "./TrainingGaps";
import { listGaps, listClusters, addToCluster } from "@/services/training";

vi.mock("@/services/training", () => ({
  listGaps: vi.fn(),
  createGap: vi.fn(),
  listClusters: vi.fn(),
  createCluster: vi.fn(),
  addToCluster: vi.fn(),
}));

const brechas = vi.mocked(listGaps);
const grupos = vi.mocked(listClusters);
const agrupar = vi.mocked(addToCluster);

const MI_ORG = "org-A";

const gap = (over: Record<string, unknown> = {}) => ({
  id: "g-1",
  organizationId: MI_ORG,
  organizationName: "Universidad Adventista de Chile",
  title: "Manejo de cadena de frío",
  description: null,
  scopeType: "sector",
  scopeOrganizationId: null,
  scopeLabel: "Agroindustria",
  headcount: 12,
  priority: "media",
  visibility: "ecosistema",
  status: "abierta",
  clusterable: true,
  createdAt: "2026-09-01T00:00:00.000Z",
  ...over,
});

const cluster = (over: Record<string, unknown> = {}) => ({
  id: "c-1",
  organizationId: MI_ORG,
  title: "Cadena de frío en Ñuble",
  rationale: null,
  members: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  ...over,
});

beforeEach(() => {
  brechas.mockReset();
  grupos.mockReset();
  agrupar.mockReset();
  grupos.mockResolvedValue([cluster() as never]);
  agrupar.mockResolvedValue({} as never);
});

describe("TrainingGaps", () => {
  it("una brecha sin compartir no ofrece agruparla, y dice qué falta", async () => {
    // El API responde 400 explicando que hay que compartirla; enseñarlo aquí
    // evita que alguien lo descubra a base de errores.
    brechas.mockResolvedValue([
      gap({ visibility: "institucional", clusterable: false }) as never,
    ]);
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    expect(within(fila).queryByRole("button", { name: /agrupar/i })).toBeNull();
    expect(within(fila).getByText(/sin compartir/i)).toBeDefined();
  });

  it("y la compartida sí lo ofrece", async () => {
    // El lado que debe pasar: sin él, lo anterior se cumpliría no ofreciendo
    // agrupar nunca.
    brechas.mockResolvedValue([gap() as never]);
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    expect(within(fila).getByRole("button", { name: /agrupar/i })).toBeDefined();
  });

  it("agrupar manda la brecha al grupo elegido", async () => {
    brechas.mockResolvedValue([gap() as never]);
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    fireEvent.click(within(fila).getByRole("button", { name: /agrupar/i }));

    await waitFor(() => expect(agrupar).toHaveBeenCalledWith("c-1", "g-1"));
  });

  it("sin ningún grupo todavía, agrupar no se ofrece", async () => {
    // No hay a dónde: ofrecer el botón para que no haga nada es peor que no
    // ofrecerlo.
    brechas.mockResolvedValue([gap() as never]);
    grupos.mockResolvedValue([]);
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    expect(within(fila).queryByRole("button", { name: /agrupar/i })).toBeNull();
  });

  it("una brecha ajena dice de quién es", async () => {
    brechas.mockResolvedValue([
      gap({
        id: "ajena",
        organizationId: "org-Z",
        organizationName: "Agrícola Las Vegas Ltda.",
      }) as never,
    ]);
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-ajena");
    expect(within(fila).getByText(/Agrícola Las Vegas/)).toBeDefined();
  });

  it("dice a cuántas personas afecta y de qué ámbito es", async () => {
    brechas.mockResolvedValue([gap() as never]);
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    expect(within(fila).getByText(/Agroindustria/)).toBeDefined();
    expect(within(fila).getByText(/12 personas/)).toBeDefined();
  });

  it("sin brechas lo explica", async () => {
    brechas.mockResolvedValue([]);
    render(<TrainingGaps organizationId={MI_ORG} />);
    await waitFor(() => expect(screen.getByText(/No hay brechas/i)).toBeDefined());
  });

  it("cuando el API falla lo dice", async () => {
    brechas.mockImplementation(() => Promise.reject(new Error("No se pudo cargar.")));
    render(<TrainingGaps organizationId={MI_ORG} />);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("No se pudo cargar.");
  });
});
