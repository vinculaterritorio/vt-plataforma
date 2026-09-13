/**
 * VT-M13-RF-005 «matching con empresas, proyectos o desafíos» — los OTROS DOS
 * sujetos.
 *
 * El API acepta los tres desde la migración 0018 y `FundingPrescreenForm` recibe
 * `subjectType` y `subjectId` como props precisamente para esto. El único sitio
 * que lo montaba era `ProjectFunding`, con `subjectType="project"` escrito a
 * mano: un desafío o una empresa sólo se podían pre-evaluar hablándole al
 * servidor con curl. Dos tercios del requisito estaban en el back-end y no
 * llegaban a producto.
 *
 * Lo que se mide aquí, y por los dos lados:
 *
 *  1. La sección pregunta por SU sujeto y no por otro: `listPrescreens` se llama
 *     con el par (tipo, id) que recibe, y lo que se registra sale con ese mismo
 *     par. Un componente que fijara "project" —el defecto que se está
 *     arreglando— pasaría cualquier prueba que sólo mirase que se pinta algo.
 *  2. Los dos P0 mandan igual que en un proyecto. RF-006: «no vinculante» se
 *     dice en la cabecera de la sección Y en cada fila, porque quien llega por
 *     un enlace a media pantalla lee una sola de las dos. RF-012: el origen de
 *     cada estimación se ve, y en ninguna parte de la sección aparece el
 *     vocabulario de una decisión.
 *  3. Sin convocatorias en el catálogo no se ofrece registrar nada: es la
 *     misma condición que en ProjectFunding, y se comprueba que el texto lo
 *     explica en vez de dejar un botón muerto.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { SubjectFundingPrescreens } from "./SubjectFundingPrescreens";
import {
  listPrescreens,
  listCriteria,
  listCalls,
  createPrescreen,
} from "@/services/funding";

vi.mock("@/services/funding", async (original) => {
  const real = (await original()) as Record<string, unknown>;
  return {
    ...real,
    listPrescreens: vi.fn(),
    listCriteria: vi.fn(),
    listCalls: vi.fn(),
    createPrescreen: vi.fn(),
  };
});

const listar = vi.mocked(listPrescreens);
const criterios = vi.mocked(listCriteria);
const convocatorias = vi.mocked(listCalls);
const crear = vi.mocked(createPrescreen);

const CONVOCATORIA = {
  id: "call-1",
  instrumentId: "instr-1",
  name: "Voucher 2026 segunda apertura",
  instrumentName: "Voucher de Innovación",
  sourceName: "CORFO",
  sourceKind: "estado",
  opensOn: "2026-09-01",
  closesOn: "2026-12-15",
  amountMax: 8000000,
  currency: "CLP",
  officialUrl: "https://www.corfo.cl/voucher/2026-2",
  verifiedOn: "2026-09-04",
};

const preevaluacion = (over: Record<string, unknown> = {}) => ({
  id: "pre-1",
  callId: "call-1",
  callName: "Voucher 2026 segunda apertura",
  subjectType: "challenge",
  subjectId: "ch-1",
  origin: "ia",
  outcome: "requiere_revision",
  rationale: "Falta comprobar el tamaño de la empresa que ejecutaría.",
  createdAt: "2026-09-05T12:00:00.000Z",
  callCloseOn: "2026-12-15",
  binding: false,
  ...over,
});

const FUNDAMENTO = "Tiene inicio de actividades y experiencia previa en el instrumento.";
const escribir = (campo: HTMLElement, valor: string) =>
  fireEvent.change(campo, { target: { value: valor } });

beforeEach(() => {
  listar.mockReset().mockResolvedValue([]);
  criterios.mockReset().mockResolvedValue([]);
  convocatorias
      .mockReset()
      .mockResolvedValue({ convocatorias: [CONVOCATORIA as never], total: 1 });
  crear.mockReset().mockResolvedValue({ id: "pre-nueva", binding: false } as never);
});

describe("SubjectFundingPrescreens — RF-005 para desafíos y organizaciones", () => {
  it("pregunta por SU sujeto, no por un proyecto", async () => {
    render(<SubjectFundingPrescreens subjectType="challenge" subjectId="ch-1" />);
    await waitFor(() => expect(listar).toHaveBeenCalled());
    expect(listar).toHaveBeenCalledWith("challenge", "ch-1");
    // El lado que caza el defecto que se está arreglando: el tipo fijo.
    expect(listar).not.toHaveBeenCalledWith("project", expect.anything());
  });

  it("lo que se registra queda colgado del sujeto de la sección", async () => {
    render(<SubjectFundingPrescreens subjectType="organization" subjectId="org-9" />);
    fireEvent.click(await screen.findByRole("button", { name: /registrar pre-evaluación/i }));
    const formulario = await screen.findByTestId("preevaluacion-formulario");

    escribir(within(formulario).getByLabelText(/convocatoria/i), "call-1");
    escribir(within(formulario).getByLabelText(/por qué se estima eso/i), FUNDAMENTO);
    fireEvent.click(
      within(formulario).getByRole("button", { name: /^registrar pre-evaluación/i }),
    );

    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith(
        "call-1",
        expect.objectContaining({ subjectType: "organization", subjectId: "org-9" }),
      ),
    );
  });

  it("después de registrar vuelve a listar, o la fila nueva no aparecería", async () => {
    render(<SubjectFundingPrescreens subjectType="challenge" subjectId="ch-1" />);
    await waitFor(() => expect(listar).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: /registrar pre-evaluación/i }));
    const formulario = await screen.findByTestId("preevaluacion-formulario");
    escribir(within(formulario).getByLabelText(/convocatoria/i), "call-1");
    escribir(within(formulario).getByLabelText(/por qué se estima eso/i), FUNDAMENTO);
    fireEvent.click(
      within(formulario).getByRole("button", { name: /^registrar pre-evaluación/i }),
    );

    await waitFor(() => expect(listar).toHaveBeenCalledTimes(2));
  });

  it("P0 RF-006: cada fila dice que no vincula, no sólo la cabecera", async () => {
    listar.mockResolvedValue([preevaluacion()] as never);
    const { container } = render(
      <SubjectFundingPrescreens subjectType="challenge" subjectId="ch-1" />,
    );
    const fila = await screen.findByTestId("pre-pre-1");
    expect(
      within(fila).getByText(/no vinculante/i),
      "la fila sola —a la que se llega por un enlace directo— no lo dice",
    ).toBeDefined();
    // Y la cabecera también: son dos sitios, no uno.
    expect(container.textContent ?? "").toMatch(/no vinculan a nadie/i);
  });

  it("P0 RF-012: se ve de dónde salió cada estimación, y ninguna decide nada", async () => {
    listar.mockResolvedValue([
      preevaluacion(),
      preevaluacion({ id: "pre-2", origin: "manual", outcome: "probable" }),
    ] as never);
    const { container } = render(
      <SubjectFundingPrescreens subjectType="challenge" subjectId="ch-1" />,
    );

    expect(within(await screen.findByTestId("pre-pre-1")).getByText(/sugerido por ia/i)).toBeDefined();
    expect(within(screen.getByTestId("pre-pre-2")).getByText(/estimado por una persona/i)).toBeDefined();

    expect(
      container.textContent ?? "",
      `la sección usa vocabulario de decisión: ${JSON.stringify(container.textContent)}`,
    ).not.toMatch(/aprob|adjudic|rechaz|denegar|veredicto/i);
  });

  it("RF-007: los criterios de cada estimación se pintan con su estado", async () => {
    listar.mockResolvedValue([preevaluacion()] as never);
    criterios.mockResolvedValue([
      { label: "Inicio de actividades", status: "cumplido", note: null },
      { label: "Tamaño de empresa", status: "dudoso", note: null },
    ] as never);
    render(<SubjectFundingPrescreens subjectType="challenge" subjectId="ch-1" />);

    const fila = await screen.findByTestId("pre-pre-1");
    await waitFor(() =>
      expect(within(fila).getByText(/Inicio de actividades: cumplido/)).toBeDefined(),
    );
    expect(within(fila).getByText(/Tamaño de empresa: dudoso/)).toBeDefined();
  });

  it("sin catálogo no hay botón muerto: lo explica", async () => {
    convocatorias.mockResolvedValue({ convocatorias: [], total: 0 });
    render(<SubjectFundingPrescreens subjectType="challenge" subjectId="ch-1" />);
    const boton = await screen.findByRole("button", { name: /registrar pre-evaluación/i });
    expect((boton as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/no hay convocatorias/i)).toBeDefined();
  });

  it("si el catálogo falla la sección sigue sirviendo para leer lo que hay", async () => {
    // El catálogo es común y de lectura; que no cargue quita «registrar», no la
    // lista. Tumbar la sección entera por eso escondería estimaciones que ya
    // existen.
    convocatorias.mockRejectedValue(new Error("500"));
    listar.mockResolvedValue([preevaluacion()] as never);
    render(<SubjectFundingPrescreens subjectType="challenge" subjectId="ch-1" />);
    expect(await screen.findByTestId("pre-pre-1")).toBeDefined();
  });
});
