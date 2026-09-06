/**
 * Los dos P0 de M13 vistos desde la pantalla.
 *
 * El servidor ya impide guardar una pre-evaluación con la palabra de una
 * decisión. Lo que una interfaz puede romper igualmente es la DISTINCIÓN: si una
 * estimación y un resultado oficial se pintan iguales, quien mira no sabe cuál
 * de los dos puede citar en una reunión.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { ProjectFunding } from "./ProjectFunding";
import {
  listPrescreens,
  listApplications,
  listCriteria,
  listCalls,
  submitApplication,
  recordResult,
  createApplication,
} from "@/services/funding";

// `formatDay` NO se dobla: es justamente lo que se está probando en «las fechas
// no se corren un día», y un doble lo daría por bueno sin comprobar nada.
vi.mock("@/services/funding", async (original) => {
  const real = (await original()) as Record<string, unknown>;
  return {
    ...real,
    listCalls: vi.fn(),
    listPrescreens: vi.fn(),
    listCriteria: vi.fn(),
    createPrescreen: vi.fn(),
    listApplications: vi.fn(),
    createApplication: vi.fn(),
    submitApplication: vi.fn(),
    recordResult: vi.fn(),
  };
});

const preeval = vi.mocked(listPrescreens);
const postul = vi.mocked(listApplications);
const criterios = vi.mocked(listCriteria);
const convocatorias = vi.mocked(listCalls);
const presentar = vi.mocked(submitApplication);
const registrar = vi.mocked(recordResult);
const abrir = vi.mocked(createApplication);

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
  callCloseOn: "2026-12-15",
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
  callCloseOn: "2026-12-15",
  callOfficialUrl: "https://www.corfo.cl/voucher/2026-2",
  callVerifiedOn: "2026-09-04",
  ...over,
});

const convocatoria = (over: Record<string, unknown> = {}) => ({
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
  ...over,
});

/**
 * `@testing-library/user-event` no está en el árbol de dependencias de este
 * repositorio, así que se escribe con fireEvent.change. Para un <input>
 * controlado por React es equivalente: lo que importa es que el onChange corra
 * con el valor final, no simular pulsación por pulsación.
 */
const escribir = (campo: HTMLElement, valor: string) =>
  fireEvent.change(campo, { target: { value: valor } });
const limpiar = (campo: HTMLElement) => fireEvent.change(campo, { target: { value: "" } });
const elegir = (campo: HTMLElement, valor: string) =>
  fireEvent.change(campo, { target: { value: valor } });

beforeEach(() => {
  for (const m of [preeval, postul, criterios, convocatorias, presentar, registrar, abrir]) {
    m.mockReset();
  }
  preeval.mockResolvedValue([]);
  postul.mockResolvedValue([]);
  criterios.mockResolvedValue([]);
  convocatorias.mockResolvedValue([convocatoria() as never]);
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

/**
 * Lo que este ciclo añadió a la pantalla. Cada uno de estos tests estaba ROJO
 * antes del cambio, y por el motivo que dice su nombre.
 */
describe("ProjectFunding — lo que la pantalla tiraba y ahora enseña", () => {
  it("RF-002: enseña el INSTRUMENTO, que el API ya mandaba", async () => {
    // «Postulación Voucher · Voucher 2026 segunda apertura» no dice a qué figura
    // permanente pertenece esa apertura. El dato venía y se descartaba.
    postul.mockResolvedValue([app() as never]);
    render(<ProjectFunding projectId="proj-1" />);
    const fila = await screen.findByTestId("app-app-1");
    expect(within(fila).getByText(/Instrumento: Voucher de Innovación/)).toBeDefined();
  });

  it("RF-003: enseña las bases oficiales de la convocatoria y cuándo se comprobaron", async () => {
    postul.mockResolvedValue([app() as never]);
    render(<ProjectFunding projectId="proj-1" />);
    const fila = await screen.findByTestId("app-app-1");
    const bases = within(fila).getByRole("link", { name: /Bases de la convocatoria/i });
    expect(bases.getAttribute("href")).toBe("https://www.corfo.cl/voucher/2026-2");
    expect(within(fila).getByText(/comprobadas el 04-09-2026/)).toBeDefined();
  });

  it("una ESTIMACIÓN sigue sin ningún enlace, ni siquiera a la convocatoria", async () => {
    // El otro lado de lo anterior. Un enlace se lee como «esto se puede
    // comprobar» y una estimación no lo es: enseñar las bases junto a ella
    // rompería el P0 aunque el dato fuera correcto.
    preeval.mockResolvedValue([pre() as never]);
    render(<ProjectFunding projectId="proj-1" />);
    const fila = await screen.findByTestId("pre-pre-1");
    expect(within(fila).queryByRole("link")).toBeNull();
  });

  it("las fechas NO se corren un día", async () => {
    // `new Date("2026-09-01")` es medianoche UTC: en Chile (UTC-4) eso es el 31
    // de agosto a las 20:00, y `toLocaleDateString` lo pintaba así. Un día de
    // diferencia en un cierre es la diferencia entre llegar y no llegar.
    postul.mockResolvedValue([app({ submittedOn: "2026-09-01" }) as never]);
    render(<ProjectFunding projectId="proj-1" />);
    const fila = await screen.findByTestId("app-app-1");
    expect(within(fila).getByText(/Entregada el 01-09-2026/)).toBeDefined();
    expect(
      within(fila).queryByText(/31-08-2026/),
      "la fecha se corrió al día anterior",
    ).toBeNull();
  });

  it("RF-010: se puede registrar la entrega de una postulación en preparación", async () => {
    postul.mockResolvedValue([
      app({ status: "preparacion", submittedOn: null, officialResult: null, resultSourceUrl: null }) as never,
    ]);
    presentar.mockResolvedValue(app() as never);
    render(<ProjectFunding projectId="proj-1" />);

    const fila = await screen.findByTestId("app-app-1");
    fireEvent.click(within(fila).getByRole("button", { name: /Registrar entrega/i }));

    const fecha = within(fila).getByLabelText(/Fecha en que se presentó/i);
    limpiar(fecha);
    escribir(fecha, "2026-09-01");
    escribir(within(fila).getByLabelText(/Folio/i), "FOLIO-9");
    fireEvent.click(
      within(fila).getByRole("button", { name: /^Registrar entrega$/i }),
    );

    await waitFor(() => expect(presentar).toHaveBeenCalledWith("app-1", "2026-09-01", "FOLIO-9"));
  });

  it("RF-011: el resultado oficial exige fuente, y sólo ofrece vocabulario oficial", async () => {
    postul.mockResolvedValue([
      app({ status: "presentada", officialResult: null, resultSourceUrl: null }) as never,
    ]);
    registrar.mockResolvedValue(app() as never);
    render(<ProjectFunding projectId="proj-1" />);

    const fila = await screen.findByTestId("app-app-1");
    fireEvent.click(
      within(fila).getByRole("button", { name: /Registrar resultado oficial/i }),
    );

    // El P0 en la pantalla: el desplegable NO ofrece «probable» ni «aprobado».
    const opciones = within(fila)
      .getAllByRole("option")
      .map((o) => o.textContent?.toLowerCase() ?? "");
    expect(opciones).toEqual(["adjudicado", "no adjudicado", "desistido"]);
    expect(opciones.join(" ")).not.toMatch(/probable|requiere revisi|aprobad/);

    // Sin fuente el botón no deja guardar: es la mitad del P0 que vive aquí.
    const guardar = within(fila).getByRole("button", { name: /^Registrar resultado oficial$/i });
    expect((guardar as HTMLButtonElement).disabled).toBe(true);

    escribir(
      within(fila).getByLabelText(/Dirección donde se publicó/i),
      "https://www.corfo.cl/resultados/2026-2",
    );
    expect((guardar as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(guardar);

    await waitFor(() =>
      expect(registrar).toHaveBeenCalledWith(
        "app-1",
        "adjudicado",
        "https://www.corfo.cl/resultados/2026-2",
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      ),
    );
  });

  it("RF-008: un proyecto sin nada puede abrir una postulación, y elige convocatoria", async () => {
    abrir.mockResolvedValue(app() as never);
    render(<ProjectFunding projectId="proj-1" />);

    await waitFor(() => expect(screen.getByText(/Todavía no hay financiamiento/i)).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: /Abrir postulación/i }));

    elegir(screen.getByLabelText(/Convocatoria/i), "call-1");
    escribir(screen.getByLabelText(/Título de la postulación/i), "Postulación nueva");
    fireEvent.click(screen.getByRole("button", { name: /^Abrir postulación$/i }));

    await waitFor(() =>
      expect(abrir).toHaveBeenCalledWith("call-1", {
        title: "Postulación nueva",
        projectId: "proj-1",
      }),
    );
  });

  it("sin catálogo no se ofrece abrir una postulación que iba a fallar", async () => {
    // El otro lado: si el catálogo está vacío —que era el estado del producto
    // hasta este ciclo— el botón no puede llevar a un formulario sin opciones.
    convocatorias.mockResolvedValue([]);
    render(<ProjectFunding projectId="proj-1" />);
    await waitFor(() => expect(screen.getByText(/Todavía no hay financiamiento/i)).toBeDefined());
    const boton = screen.getByRole("button", { name: /Abrir postulación/i }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    expect(screen.getByText(/No hay convocatorias abiertas en el catálogo/i)).toBeDefined();
  });
});
