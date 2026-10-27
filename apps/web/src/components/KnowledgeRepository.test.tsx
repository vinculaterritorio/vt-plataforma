/**
 * Lo que se prueba aquí es que la pantalla no ofrezca lo que el API va a
 * rechazar, y que el P0 del módulo se vea en la interfaz: publicar pide una
 * razón ANTES de dejar pulsar, no después de un error.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { KnowledgeRepository } from "./KnowledgeRepository";
import { esperaObligatorio, esperaOpcional, leyendaEn } from "@/__tests__/obligatorio";
import { listAssets, createAsset } from "@/services/knowledge";
import { MIN_TITULO_ACTIVO } from "@vt/contracts";
import { axe, toHaveNoViolations } from "jest-axe";

expect.extend(toHaveNoViolations);

vi.mock("@/services/knowledge", () => {
  return {
    listAssets: vi.fn(),
    createAsset: vi.fn(),
    publishAsset: vi.fn(),
    retireAsset: vi.fn(),
    listLessons: vi.fn(),
    recordLesson: vi.fn(),
  };
});

const activos = vi.mocked(listAssets);
const MI_ORG = "org-A";

const asset = (over: Record<string, unknown> = {}) => ({
  id: "k-1",
  organizationId: MI_ORG,
  organizationName: "Universidad Adventista de Chile",
  kind: "informe",
  title: "Cadena de frío en packing",
  summary: "Medir al recibir, no al despachar.",
  visibility: "institucional",
  status: "borrador",
  topics: ["frio", "packing"],
  sourceType: null,
  sourceId: null,
  sourceNote: null,
  publishedAt: null,
  publishedBy: null,
  publicationRationale: null,
  retiredAt: null,
  retiredReason: null,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
  ...over,
});

beforeEach(() => {
  activos.mockReset();
});

describe("KnowledgeRepository", () => {
  it("el título abre la ficha del activo (#426)", async () => {
    activos.mockResolvedValue({ activos: [asset() as never], total: 1 });
    render(<KnowledgeRepository organizationId={MI_ORG} />);
    const fila = await screen.findByTestId("k-k-1");
    expect(within(fila).getByRole("link", { name: "Cadena de frío en packing" }).getAttribute("href")).toBe(
      "/knowledge/k-1",
    );
  });

  it("un activo ajeno dice de quién es y no ofrece gobernarlo", async () => {
    activos.mockResolvedValue({ activos: [
      asset({
        id: "ajeno",
        organizationId: "org-Z",
        organizationName: "Agrícola Las Vegas Ltda.",
        status: "publicado",
        visibility: "ecosistema",
        publishedAt: "2026-09-02T00:00:00.000Z",
      }) as never,
    ], total: 1 });
    render(<KnowledgeRepository organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("k-ajeno");
    expect(within(fila).getByText(/Agrícola Las Vegas/)).toBeDefined();
    expect(within(fila).queryByRole("button", { name: /retirar/i })).toBeNull();
  });

  it("y el propio publicado sí ofrece retirarlo", async () => {
    // El lado que debe pasar: sin él, lo anterior se cumpliría no ofreciendo
    // nunca retirar.
    activos.mockResolvedValue({ activos: [
      asset({ status: "publicado", visibility: "ecosistema", publishedAt: "2026-09-02T00:00:00.000Z" }) as never,
    ], total: 1 });
    render(<KnowledgeRepository organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("k-k-1");
    expect(within(fila).getByRole("button", { name: /retirar/i })).toBeDefined();
  });

  it("publicar no se ofrece hasta que hay una razón escrita (RF-003)", async () => {
    activos.mockResolvedValue({ activos: [asset() as never], total: 1 });
    render(<KnowledgeRepository organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("k-k-1");
    fireEvent.click(within(fila).getByRole("button", { name: /publicar/i }));

    // `hasAttribute` y no `.disabled`: el tipo global del DOM no esta en el
    // entorno de lint de este paquete, y el atributo dice lo mismo —React lo
    // pone cuando es true y lo quita cuando es false—.
    const boton = await screen.findByRole("button", { name: /publicar este activo/i });
    expect(boton.hasAttribute("disabled")).toBe(true);

    fireEvent.change(screen.getByLabelText(/por qué se publica/i), {
      target: { value: "corta" },
    });
    expect(
      screen.getByRole("button", { name: /publicar este activo/i }).hasAttribute("disabled"),
    ).toBe(true);
  });

  it("y con una razón de verdad sí se ofrece", async () => {
    activos.mockResolvedValue({ activos: [asset() as never], total: 1 });
    render(<KnowledgeRepository organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("k-k-1");
    fireEvent.click(within(fila).getByRole("button", { name: /publicar/i }));
    fireEvent.change(await screen.findByLabelText(/por qué se publica/i), {
      target: { value: "La agrícola autorizó por correo el 02-09-2026." },
    });

    expect(
      screen.getByRole("button", { name: /publicar este activo/i }).hasAttribute("disabled"),
    ).toBe(false);
  });

  it("un activo retirado dice por qué y no ofrece publicar ni retirar", async () => {
    // Quien lo estuviera usando merece saber por qué dejó de estar.
    activos.mockResolvedValue({ activos: [
      asset({
        status: "retirado",
        publishedAt: "2026-09-02T00:00:00.000Z",
        retiredAt: "2026-09-04T00:00:00.000Z",
        retiredReason: "La agrícola pidió retirarlo mientras revisa el anexo 3.",
      }) as never,
    ], total: 1 });
    render(<KnowledgeRepository organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("k-k-1");
    expect(within(fila).getByText(/revisa el anexo 3/)).toBeDefined();
    expect(within(fila).queryByRole("button", { name: /^publicar$/i })).toBeNull();
    expect(within(fila).queryByRole("button", { name: /retirar/i })).toBeNull();
  });

  it("dice de dónde salió el activo cuando tiene procedencia (RF-008)", async () => {
    activos.mockResolvedValue({ activos: [
      asset({ sourceType: "project", sourceId: "p-1" }) as never,
    ], total: 1 });
    render(<KnowledgeRepository organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("k-k-1");
    expect(within(fila).getByText(/proyecto/i)).toBeDefined();
  });

  it("buscar por tema le pide al API ese tema (RF-005)", async () => {
    activos.mockResolvedValue({ activos: [asset() as never], total: 1 });
    render(<KnowledgeRepository organizationId={MI_ORG} />);
    await screen.findByTestId("k-k-1");

    fireEvent.change(screen.getByLabelText(/tema/i), { target: { value: "frio" } });
    fireEvent.click(screen.getByRole("button", { name: /buscar/i }));

    await waitFor(() => expect(activos).toHaveBeenCalledWith({ topic: "frio" }));
    // Y una sola vez: el montaje y el clic, no el clic dos veces. La version
    // anterior recargaba ademas dentro de `accion`, asi que el filtro llegaba
    // por un segundo camino y el boton podia estar roto sin que se notara.
    expect(activos).toHaveBeenCalledTimes(2);
  });

  it("sin activos lo explica", async () => {
    activos.mockResolvedValue({ activos: [], total: 0 });
    render(<KnowledgeRepository organizationId={MI_ORG} />);
    await waitFor(() => expect(screen.getByText(/No hay activos/i)).toBeDefined());
  });

  it("cuando el API falla lo dice", async () => {
    activos.mockImplementation(() => Promise.reject(new Error("No se pudo cargar.")));
    render(<KnowledgeRepository organizationId={MI_ORG} />);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("No se pudo cargar.");
  });
});

describe("#223 — obligatorio en el alta de activo", () => {
  it("el título sí (knowledge.service «El activo necesita un título»); el tema del buscador no", async () => {
    activos.mockResolvedValue({ activos: [], total: 0 });
    render(<KnowledgeRepository organizationId={MI_ORG} />);
    const titulo = await screen.findByLabelText("Título");
    esperaObligatorio(titulo);
    esperaOpcional(screen.getByLabelText("Tema"));
    expect(leyendaEn(titulo.closest("section")!)).not.toBeNull();
  });
});

describe("#274 — el mínimo del título es el del API", () => {
  const corto = "x".repeat(MIN_TITULO_ACTIVO - 1);
  const justo = "x".repeat(MIN_TITULO_ACTIVO);

  it("lo anuncia y no deja guardar por debajo; en el mínimo, sí", async () => {
    activos.mockResolvedValue({ activos: [], total: 0 });
    render(<KnowledgeRepository organizationId={MI_ORG} />);
    const titulo = await screen.findByLabelText("Título");
    const guardar = screen.getByRole("button", { name: "Guardar activo" }) as HTMLButtonElement;

    fireEvent.change(titulo, { target: { value: corto } });
    expect(guardar.disabled).toBe(true);
    const motivo = document.getElementById("k-crear-motivo")!;
    expect(motivo.textContent).toContain(`al menos ${MIN_TITULO_ACTIVO} caracteres`);
    expect(guardar.getAttribute("aria-describedby")).toBe("k-crear-motivo");

    // Los espacios no cuentan: el API recorta antes de medir.
    fireEvent.change(titulo, { target: { value: `  ${corto}  ` } });
    expect(guardar.disabled).toBe(true);

    fireEvent.change(titulo, { target: { value: justo } });
    expect(guardar.disabled).toBe(false);
    expect(document.getElementById("k-crear-motivo")).toBeNull();
  });

  it("si el envío llega igual por debajo, dice qué hacer y no viaja", async () => {
    vi.mocked(createAsset).mockClear();
    activos.mockResolvedValue({ activos: [], total: 0 });
    render(<KnowledgeRepository organizationId={MI_ORG} />);
    const titulo = await screen.findByLabelText("Título");
    fireEvent.change(titulo, { target: { value: corto } });
    fireEvent.submit(titulo.closest("form")!);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain(`al menos ${MIN_TITULO_ACTIVO} caracteres`);
    expect(aviso.textContent).toMatch(/vuelve a guardar/);
    expect(vi.mocked(createAsset)).not.toHaveBeenCalled();
  });

  it("pasa axe con el alta por debajo del mínimo", async () => {
    activos.mockResolvedValue({ activos: [], total: 0 });
    const { container } = render(<KnowledgeRepository organizationId={MI_ORG} />);
    fireEvent.change(await screen.findByLabelText("Título"), { target: { value: corto } });
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("#276 — la nota del mínimo se ata al campo, no sólo al botón", () => {
  it("el campo Título apunta a la nota mientras falta, y deja de hacerlo al llegar", async () => {
    activos.mockResolvedValue({ activos: [], total: 0 });
    render(<KnowledgeRepository organizationId={MI_ORG} />);
    const titulo = await screen.findByLabelText("Título");

    fireEvent.change(titulo, { target: { value: "x".repeat(MIN_TITULO_ACTIVO - 1) } });
    expect(titulo.getAttribute("aria-describedby")).toBe("k-crear-motivo");
    expect(document.getElementById(titulo.getAttribute("aria-describedby")!)!.textContent).toMatch(
      /al menos \d+\s+caracteres/,
    );

    fireEvent.change(titulo, { target: { value: "x".repeat(MIN_TITULO_ACTIVO) } });
    expect(titulo.getAttribute("aria-describedby")).toBeNull();
  });
});
