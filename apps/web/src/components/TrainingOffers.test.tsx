/**
 * La regla que importa aquí es RF-008: finalizar exige decir cómo terminó. La
 * pantalla no ofrece un «finalizar» a secas, porque el API no lo admite y
 * porque una participación terminada sin resultado ocupa el lugar de un dato y
 * no es uno.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { TrainingOffers } from "./TrainingOffers";
import { esperaObligatorio, esperaOpcional, leyendaEn } from "@/__tests__/obligatorio";
import {
  listOffers,
  listEnrollments,
  completeEnrollment,
  listGaps,
  linkOfferToGap,
  createOffer,
} from "@/services/training";
import { MIN_TITULO_OFERTA } from "@vt/contracts";
import { axe, toHaveNoViolations } from "jest-axe";

expect.extend(toHaveNoViolations);

vi.mock("@/services/training", () => ({
  listOffers: vi.fn(),
  createOffer: vi.fn(),
  publishOffer: vi.fn(),
  listEnrollments: vi.fn(),
  enroll: vi.fn(),
  completeEnrollment: vi.fn(),
  listGaps: vi.fn(),
  linkOfferToGap: vi.fn(),
}));

const ofertas = vi.mocked(listOffers);
const inscritas = vi.mocked(listEnrollments);
const finalizar = vi.mocked(completeEnrollment);
const brechas = vi.mocked(listGaps);
const relacionar = vi.mocked(linkOfferToGap);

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
  brechas.mockReset();
  relacionar.mockReset();
  inscritas.mockResolvedValue([]);
  finalizar.mockResolvedValue({} as never);
  brechas.mockResolvedValue({ brechas: [], total: 0 });
  relacionar.mockResolvedValue({} as never);
});

describe("TrainingOffers", () => {
  it("una oferta ajena dice de quién es y no ofrece publicarla", async () => {
    ofertas.mockResolvedValue({ ofertas: [
      offer({
        id: "ajena",
        organizationId: "org-Z",
        organizationName: "Agrícola Las Vegas Ltda.",
      }) as never,
    ], total: null } as never);
    render(<TrainingOffers organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("offer-ajena");
    expect(within(fila).getByText(/Agrícola Las Vegas/)).toBeDefined();
    expect(within(fila).queryByRole("button", { name: /publicar/i })).toBeNull();
  });

  it("y la propia en borrador sí lo ofrece", async () => {
    ofertas.mockResolvedValue({ ofertas: [offer() as never], total: null } as never);
    render(<TrainingOffers organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("offer-o-1");
    expect(within(fila).getByRole("button", { name: /publicar/i })).toBeDefined();
  });

  it("finalizar no se ofrece sin elegir un resultado (RF-008)", async () => {
    ofertas.mockResolvedValue({ ofertas: [offer({ status: "vigente" }) as never], total: null } as never);
    inscritas.mockResolvedValue([enrollment() as never]);
    render(<TrainingOffers organizationId={MI_ORG} />);

    const boton = await screen.findByRole("button", { name: /finalizar/i });
    expect(boton.hasAttribute("disabled")).toBe(true);
  });

  it("y con un resultado elegido sí, y lo manda", async () => {
    // El lado que debe pasar: sin él, lo anterior se cumpliría no dejando
    // finalizar nunca.
    ofertas.mockResolvedValue({ ofertas: [offer({ status: "vigente" }) as never], total: null } as never);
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
    ofertas.mockResolvedValue({ ofertas: [offer({ status: "vigente" }) as never], total: null } as never);
    inscritas.mockResolvedValue([
      enrollment({ status: "finalizada", result: "aprobada", completedOn: "2026-09-03" }) as never,
    ]);
    render(<TrainingOffers organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("offer-o-1");
    expect(within(fila).getByText(/Aprobada/)).toBeDefined();
    expect(within(fila).queryByRole("button", { name: /finalizar/i })).toBeNull();
  });

  it("sin ofertas lo explica", async () => {
    ofertas.mockResolvedValue({ ofertas: [], total: null } as never);
    render(<TrainingOffers organizationId={MI_ORG} />);
    await waitFor(() => expect(screen.getByText(/No hay oferta formativa/i)).toBeDefined());
  });

  it("cuando el API falla lo dice", async () => {
    ofertas.mockImplementation(() => Promise.reject(new Error("No se pudo cargar.")));
    render(<TrainingOffers organizationId={MI_ORG} />);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("No se pudo cargar.");
  });
  // ---------------------------------------------------------------- hueco 7
  it("buscar manda q al API (RF-004)", async () => {
    // El API buscaba en español con to_tsvector desde 0021 y la pantalla no
    // tenía caja de búsqueda ni mandaba `q` nunca: media función construida y
    // cero forma de usarla.
    ofertas.mockResolvedValue({ ofertas: [offer() as never], total: null } as never);
    render(<TrainingOffers organizationId={MI_ORG} />);
    await screen.findByTestId("offer-o-1");

    fireEvent.change(screen.getByLabelText(/buscar/i), { target: { value: "cadena de frío" } });
    await waitFor(() => expect(ofertas).toHaveBeenCalledWith("cadena de frío"));
  });

  it("y vaciar la caja vuelve a pedir la lista entera", async () => {
    // El lado que debe pasar: sin él, esto se cumpliría dejando el filtro
    // pegado para siempre.
    ofertas.mockResolvedValue({ ofertas: [offer() as never], total: null } as never);
    render(<TrainingOffers organizationId={MI_ORG} />);
    await screen.findByTestId("offer-o-1");

    fireEvent.change(screen.getByLabelText(/buscar/i), { target: { value: "frío" } });
    await waitFor(() => expect(ofertas).toHaveBeenCalledWith("frío"));

    fireEvent.change(screen.getByLabelText(/buscar/i), { target: { value: "" } });
    await waitFor(() => expect(ofertas).toHaveBeenLastCalledWith(undefined));
  });

  // ---------------------------------------------------------------- hueco 8
  it("relacionar la oferta con la brecha que atiende (RF-005)", async () => {
    // Existía en la base y en el API, y no existía aquí: ni función de servicio
    // ni control.
    ofertas.mockResolvedValue({ ofertas: [offer({ status: "vigente" }) as never], total: null } as never);
    brechas.mockResolvedValue({ brechas: [
      {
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
      } as never,
    ], total: 1 });
    render(<TrainingOffers organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("offer-o-1");
    fireEvent.change(within(fila).getByLabelText(/brecha que atiende/i), {
      target: { value: "g-1" },
    });
    fireEvent.click(within(fila).getByRole("button", { name: /relacionar/i }));

    await waitFor(() => expect(relacionar).toHaveBeenCalledWith("o-1", "g-1"));
  });

  it("sin brechas que ofrecer, relacionar no se ofrece", async () => {
    // Un desplegable vacío con un botón al lado no lleva a ninguna parte.
    ofertas.mockResolvedValue({ ofertas: [offer({ status: "vigente" }) as never], total: null } as never);
    brechas.mockResolvedValue({ brechas: [], total: 0 });
    render(<TrainingOffers organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("offer-o-1");
    expect(within(fila).queryByRole("button", { name: /relacionar/i })).toBeNull();
  });
});

async function abrirAlta() {
  fireEvent.click(await screen.findByRole("button", { name: /\+ Nueva oferta/i }));
  return screen.findByLabelText("Nombre de la oferta");
}

describe("#223 — obligatorio en el alta de oferta", () => {
  it("el nombre sí (training.service «La oferta necesita un título»); la búsqueda no", async () => {
    ofertas.mockResolvedValue({ ofertas: [], total: null } as never);
    render(<TrainingOffers organizationId={MI_ORG} />);
    esperaOpcional(await screen.findByLabelText("Buscar en la oferta"));
    // Sin botón «Buscar»: la consulta va en vivo al escribir.
    expect(screen.queryByRole("button", { name: /^Buscar$/ })).toBeNull();
    const nombre = await abrirAlta();
    esperaObligatorio(nombre);
    expect(leyendaEn(nombre.closest("section")!)).not.toBeNull();
  });
});

describe("#274 — el mínimo del nombre de la oferta es el del API", () => {
  const corto = "x".repeat(MIN_TITULO_OFERTA - 1);

  it("lo anuncia y no deja guardar por debajo; en el mínimo, sí", async () => {
    ofertas.mockResolvedValue({ ofertas: [], total: null } as never);
    render(<TrainingOffers organizationId={MI_ORG} />);
    const nombre = await abrirAlta();
    const guardar = screen.getByRole("button", { name: "Guardar oferta" }) as HTMLButtonElement;

    fireEvent.change(nombre, { target: { value: corto } });
    expect(guardar.disabled).toBe(true);
    expect(document.getElementById("offer-crear-motivo")!.textContent).toContain(
      `al menos ${MIN_TITULO_OFERTA} caracteres`,
    );
    expect(guardar.getAttribute("aria-describedby")).toBe("offer-crear-motivo");

    fireEvent.change(nombre, { target: { value: "x".repeat(MIN_TITULO_OFERTA) } });
    expect(guardar.disabled).toBe(false);
  });

  it("si el envío llega igual por debajo, dice qué hacer y no viaja", async () => {
    vi.mocked(createOffer).mockClear();
    ofertas.mockResolvedValue({ ofertas: [], total: null } as never);
    render(<TrainingOffers organizationId={MI_ORG} />);
    const nombre = await abrirAlta();
    fireEvent.change(nombre, { target: { value: corto } });
    fireEvent.submit(nombre.closest("form")!);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain(`al menos ${MIN_TITULO_OFERTA} caracteres`);
    expect(aviso.textContent).toMatch(/vuelve a guardar/);
    expect(vi.mocked(createOffer)).not.toHaveBeenCalled();
  });

  it("pasa axe con el alta por debajo del mínimo", async () => {
    ofertas.mockResolvedValue({ ofertas: [], total: null } as never);
    const { container } = render(<TrainingOffers organizationId={MI_ORG} />);
    fireEvent.change(await abrirAlta(), {
      target: { value: corto },
    });
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("#276 — la nota del mínimo se ata al campo, no sólo al botón", () => {
  it("el campo apunta a la nota mientras falta, y deja de hacerlo al llegar", async () => {
    ofertas.mockResolvedValue({ ofertas: [], total: null } as never);
    render(<TrainingOffers organizationId={MI_ORG} />);
    const nombre = await abrirAlta();

    fireEvent.change(nombre, { target: { value: "x".repeat(MIN_TITULO_OFERTA - 1) } });
    expect(nombre.getAttribute("aria-describedby")).toBe("offer-crear-motivo");
    expect(document.getElementById(nombre.getAttribute("aria-describedby")!)!.textContent).toMatch(
      /al menos \d+\s+caracteres/,
    );

    fireEvent.change(nombre, { target: { value: "x".repeat(MIN_TITULO_OFERTA) } });
    expect(nombre.getAttribute("aria-describedby")).toBeNull();
  });
});

describe("búsqueda en vivo", () => {
  it("al escribir pide de nuevo con q, sin botón Buscar", async () => {
    ofertas.mockResolvedValue({ ofertas: [], total: null } as never);
    render(<TrainingOffers organizationId={MI_ORG} />);
    await screen.findByLabelText("Buscar en la oferta");
    expect(ofertas).toHaveBeenCalledWith(undefined);
    ofertas.mockClear();
    fireEvent.change(screen.getByLabelText("Buscar en la oferta"), {
      target: { value: "frío" },
    });
    await waitFor(() => expect(ofertas).toHaveBeenCalledWith("frío"));
    expect(screen.queryByRole("button", { name: /^Buscar$/ })).toBeNull();
  });
});
