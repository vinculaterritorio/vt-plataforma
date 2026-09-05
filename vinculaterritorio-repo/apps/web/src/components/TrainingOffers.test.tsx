/**
 * La regla que importa aquí es RF-008: finalizar exige decir cómo terminó. La
 * pantalla no ofrece un «finalizar» a secas, porque el API no lo admite y
 * porque una participación terminada sin resultado ocupa el lugar de un dato y
 * no es uno.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { TrainingOffers } from "./TrainingOffers";
import { listOffers, listEnrollments, completeEnrollment } from "@/services/training";

vi.mock("@/services/training", () => ({
  listOffers: vi.fn(),
  createOffer: vi.fn(),
  publishOffer: vi.fn(),
  listEnrollments: vi.fn(),
  enroll: vi.fn(),
  completeEnrollment: vi.fn(),
}));

const ofertas = vi.mocked(listOffers);
const inscritas = vi.mocked(listEnrollments);
const finalizar = vi.mocked(completeEnrollment);

const MI_ORG = "org-A";

const offer = (over: Record<string, unknown> = {}) => ({
  id: "o-1",
  organizationId: MI_ORG,
  organizationName: "Universidad Adventista de Chile",
  title: "Diplomado en cadena de frío",
  description: null,
  modality: "mixta",
  hours: 120,
  level: null,
  startsOn: null,
  endsOn: null,
  visibility: "ecosistema",
  status: "borrador",
  ...over,
});

const enrollment = (over: Record<string, unknown> = {}) => ({
  id: "e-1",
  offerId: "o-1",
  personLabel: "Ana Soto",
  status: "inscrita",
  completedOn: null,
  result: null,
  resultNote: null,
  createdAt: "2026-09-01T00:00:00.000Z",
  ...over,
});

beforeEach(() => {
  ofertas.mockReset();
  inscritas.mockReset();
  finalizar.mockReset();
  inscritas.mockResolvedValue([]);
  finalizar.mockResolvedValue({} as never);
});

describe("TrainingOffers", () => {
  it("una oferta ajena dice de quién es y no ofrece publicarla", async () => {
    ofertas.mockResolvedValue([
      offer({
        id: "ajena",
        organizationId: "org-Z",
        organizationName: "Agrícola Las Vegas Ltda.",
      }) as never,
    ]);
    render(<TrainingOffers organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("offer-ajena");
    expect(within(fila).getByText(/Agrícola Las Vegas/)).toBeDefined();
    expect(within(fila).queryByRole("button", { name: /publicar/i })).toBeNull();
  });

  it("y la propia en borrador sí lo ofrece", async () => {
    ofertas.mockResolvedValue([offer() as never]);
    render(<TrainingOffers organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("offer-o-1");
    expect(within(fila).getByRole("button", { name: /publicar/i })).toBeDefined();
  });

  it("finalizar no se ofrece sin elegir un resultado (RF-008)", async () => {
    ofertas.mockResolvedValue([offer({ status: "vigente" }) as never]);
    inscritas.mockResolvedValue([enrollment() as never]);
    render(<TrainingOffers organizationId={MI_ORG} />);

    const boton = await screen.findByRole("button", { name: /finalizar/i });
    expect(boton.hasAttribute("disabled")).toBe(true);
  });

  it("y con un resultado elegido sí, y lo manda", async () => {
    // El lado que debe pasar: sin él, lo anterior se cumpliría no dejando
    // finalizar nunca.
    ofertas.mockResolvedValue([offer({ status: "vigente" }) as never]);
    inscritas.mockResolvedValue([enrollment() as never]);
    render(<TrainingOffers organizationId={MI_ORG} />);

    fireEvent.change(await screen.findByLabelText(/cómo terminó/i), {
      target: { value: "aprobada" },
    });
    const boton = screen.getByRole("button", { name: /finalizar/i });
    expect(boton.hasAttribute("disabled")).toBe(false);

    fireEvent.click(boton);
    await waitFor(() => expect(finalizar).toHaveBeenCalledWith("e-1", "aprobada"));
  });

  it("una participación ya finalizada muestra su resultado y no se vuelve a finalizar", async () => {
    ofertas.mockResolvedValue([offer({ status: "vigente" }) as never]);
    inscritas.mockResolvedValue([
      enrollment({ status: "finalizada", result: "aprobada", completedOn: "2026-09-03" }) as never,
    ]);
    render(<TrainingOffers organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("offer-o-1");
    expect(within(fila).getByText(/Aprobada/)).toBeDefined();
    expect(within(fila).queryByRole("button", { name: /finalizar/i })).toBeNull();
  });

  it("sin ofertas lo explica", async () => {
    ofertas.mockResolvedValue([]);
    render(<TrainingOffers organizationId={MI_ORG} />);
    await waitFor(() => expect(screen.getByText(/No hay oferta formativa/i)).toBeDefined());
  });

  it("cuando el API falla lo dice", async () => {
    ofertas.mockImplementation(() => Promise.reject(new Error("No se pudo cargar.")));
    render(<TrainingOffers organizationId={MI_ORG} />);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("No se pudo cargar.");
  });
});
