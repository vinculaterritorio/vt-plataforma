/**
 * El tablero de M10 tiene dos obligaciones que ninguna otra pantalla tiene:
 *
 *  1. No presentar una fórmula PROPUESTA como si estuviera acordada. Las trece
 *     del catálogo esperan la firma del dueño de analítica (P-03), y una cifra
 *     que alguien cita en una reunión sin saberlo es peor que no dar la cifra.
 *  2. Mostrar las negativas de agregación como EXPLICACIONES, no como errores.
 *     «No se puede sumar esto» es información útil; un aspa roja no lo es.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { IndicatorCatalog } from "./IndicatorCatalog";
import { esperaObligatorio, esperaOpcional, leyendaEn } from "@/__tests__/obligatorio";
import {
  listDefinitions,
  getAggregate,
  getSeries,
  getComparison,
  registrarMedicion,
} from "@/services/indicator-catalog";

vi.mock("@/services/indicator-catalog", () => ({
  listDefinitions: vi.fn(),
  getSeries: vi.fn(),
  getAggregate: vi.fn(),
  getComparison: vi.fn(),
  registrarMedicion: vi.fn(),
}));

const definiciones = vi.mocked(listDefinitions);
const agregado = vi.mocked(getAggregate);
const serie = vi.mocked(getSeries);
const comparacion = vi.mocked(getComparison);

const def = (over: Record<string, unknown> = {}) => ({
  code: "M-03",
  name: "Necesidades registradas",
  description: "Necesidades creadas en la ventana.",
  formulaNumerator: "Nº de need creadas en la ventana",
  formulaDenominator: null,
  exclusions: null,
  windowLabel: "Mes / acumulado",
  freshnessHours: 24,
  unit: "conteo",
  scopeLevel: "organizacion",
  sourceRef: "Estrategia §11.25",
  status: "propuesta",
  signedAt: null,
  ...over,
});

beforeEach(() => {
  definiciones.mockReset();
  agregado.mockReset();
  agregado.mockResolvedValue({ ok: true, value: 12, parts: 1, unit: "conteo" });
  serie.mockReset();
  serie.mockResolvedValue([]);
  comparacion.mockReset();
});

describe("IndicatorCatalog", () => {
  it('reserva fórmulas y referencias internas para el detalle del cálculo (#344)', async () => {
    definiciones.mockResolvedValue([def({ formulaNumerator: 'COUNT(need.created_at)', sourceRef: 'data/metricas.md #283' }) as never]);
    render(<IndicatorCatalog />);
    const fila = await screen.findByTestId('ind-M-03');
    const detalle = fila.querySelector('details');
    expect(detalle).not.toBeNull();
    expect(detalle?.open).toBe(false);
    expect(detalle?.textContent).toContain('COUNT(need.created_at)');
    expect(detalle?.textContent).toContain('data/metricas.md #283');
    expect(within(fila).getByText('Necesidades creadas en la ventana.')).toBeDefined();
  });
  it("avisa de que una fórmula propuesta NO está acordada", async () => {
    definiciones.mockResolvedValue([def() as never]);
    render(<IndicatorCatalog />);

    const fila = await screen.findByTestId("ind-M-03");
    expect(within(fila).getByText(/sin firmar|no acordada|propuesta/i)).toBeDefined();
  });

  it("y no lo avisa cuando sí está firmada", async () => {
    // El lado que debe pasar: sin él, el aviso podría ser un texto fijo que
    // aparece siempre y no comunica nada.
    definiciones.mockResolvedValue([
      def({ status: "firmada", signedAt: "2026-09-05T00:00:00.000Z" }) as never,
    ]);
    render(<IndicatorCatalog />);

    const fila = await screen.findByTestId("ind-M-03");
    expect(within(fila).queryByText(/sin firmar|no acordada/i)).toBeNull();
  });

  it("una retirada se dice retirada: ni propuesta ni acordada (0114)", async () => {
    definiciones.mockResolvedValue([def({ status: "retirada" }) as never]);
    render(<IndicatorCatalog />);

    const fila = await screen.findByTestId("ind-M-03");
    expect(within(fila).getByText(/retirada/i)).toBeDefined();
    expect(within(fila).queryByText(/sin firmar|acordada/i)).toBeNull();
  });

  it("una acordada lo dice EN POSITIVO, no por la ausencia del aviso", async () => {
    // Distinguirlas por lo que NO pone obliga a tener las dos tarjetas delante:
    // con una sola a la vista, «sin distintivo» tanto puede ser «acordada» como
    // «el aviso no llegó a pintarse».
    definiciones.mockResolvedValue([
      def({ status: "firmada", signedAt: "2026-09-05T00:00:00.000Z" }) as never,
    ]);
    render(<IndicatorCatalog />);

    const fila = await screen.findByTestId("ind-M-03");
    expect(within(fila).getByText(/acordada/i)).toBeDefined();
  });

  it("el resumen de firmas se CUENTA, no se afirma", async () => {
    // La frase vivía escrita a mano en la página: «Ninguna fórmula está firmada
    // todavía». El día que se firme la primera, un texto fijo contradice a las
    // tarjetas de debajo, y ésta es la pantalla que no se lo puede permitir.
    definiciones.mockResolvedValue([
      def({ code: "M-03" }) as never,
      def({ code: "M-04", status: "firmada", signedAt: "2026-09-05T00:00:00.000Z" }) as never,
    ]);
    render(<IndicatorCatalog />);

    await screen.findByTestId("ind-M-03");
    expect(screen.getByText(/1 de 2 fórmulas están acordadas/i)).toBeDefined();
    expect(screen.queryByText(/ninguna de las/i)).toBeNull();
  });

  it("y dice «ninguna» sólo cuando de verdad no hay ninguna", async () => {
    definiciones.mockResolvedValue([
      def({ code: "M-03" }) as never,
      def({ code: "M-04" }) as never,
    ]);
    render(<IndicatorCatalog />);

    await screen.findByTestId("ind-M-03");
    expect(screen.getByText(/ninguna de las 2 fórmulas está firmada/i)).toBeDefined();
    expect(screen.queryByText(/están acordadas/i)).toBeNull();
  });

  it("muestra la fórmula: sin ella la cifra no se puede discutir", async () => {
    definiciones.mockResolvedValue([def() as never]);
    render(<IndicatorCatalog />);
    const fila = await screen.findByTestId("ind-M-03");
    expect(within(fila).getByText(/Nº de need creadas/)).toBeDefined();
  });

  it("cuando no se puede agregar, explica por qué en vez de dar un error", async () => {
    agregado.mockResolvedValue({
      ok: false,
      reason: "«duracion_dias» no se agrega. Las métricas de duración son medianas.",
    });
    definiciones.mockResolvedValue([def({ code: "M-06", unit: "duracion_dias" }) as never]);
    render(<IndicatorCatalog />);

    const fila = await screen.findByTestId("ind-M-06");
    expect(within(fila).getByText(/son medianas/)).toBeDefined();
    // No es un fallo: no debe pintarse como alerta ni ensuciar la pantalla.
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("«sin mediciones» no se muestra como un cero", async () => {
    // Un 0 haría creer que se midió y salió cero. La diferencia importa cuando
    // alguien decide con esa cifra.
    agregado.mockResolvedValue({
      ok: false,
      reason: "No hay nada que agregar: sin mediciones en ese periodo.",
    });
    definiciones.mockResolvedValue([def() as never]);
    render(<IndicatorCatalog />);

    const fila = await screen.findByTestId("ind-M-03");
    expect(within(fila).queryByText(/^0$/)).toBeNull();
    expect(within(fila).getByText(/sin mediciones/i)).toBeDefined();
  });

  it("una tasa se muestra como porcentaje con su denominador a la vista", async () => {
    // Un «10 %» sin saber sobre cuántos casos es un número que no se puede
    // juzgar: 1 de 10 y 1000 de 10000 no merecen la misma confianza.
    agregado.mockResolvedValue({
      ok: true,
      value: 0.25,
      denominator: 40,
      unit: "tasa",
      parts: 2,
    });
    definiciones.mockResolvedValue([def({ code: "M-05", unit: "tasa" }) as never]);
    render(<IndicatorCatalog />);

    const fila = await screen.findByTestId("ind-M-05");
    // Preciso a proposito: /25/ tambien casaba con «Estrategia §11.25» del pie,
    // y el test pasaba sin comprobar el porcentaje.
    expect(within(fila).getByText(/25 %/)).toBeDefined();
    expect(within(fila).getByText(/sobre 40/)).toBeDefined();
  });

  it("cuando el API falla sí es un error, y se dice", async () => {
    definiciones.mockImplementation(() =>
      Promise.reject(new Error("No se pudo cargar el catálogo.")),
    );
    render(<IndicatorCatalog />);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("No se pudo cargar el catálogo.");
  });

  it("un catálogo vacío no es un tablero vacío sin explicación", async () => {
    definiciones.mockResolvedValue([]);
    render(<IndicatorCatalog />);
    await waitFor(() => expect(screen.getByText(/No hay indicadores/i)).toBeDefined());
  });
});

describe("#223 — obligatorio al registrar una medición", () => {
  it("ventana, valor y fuente sí; el indicador no se marca porque no tiene opción vacía", async () => {
    definiciones.mockResolvedValue([def() as never]);
    render(<IndicatorCatalog />);
    const fuente = await screen.findByLabelText("De dónde sale");
    esperaObligatorio(fuente);
    esperaObligatorio(screen.getByLabelText("Desde"));
    esperaObligatorio(screen.getByLabelText("Hasta"));
    esperaObligatorio(screen.getByLabelText("Valor"));
    esperaOpcional(screen.getByLabelText("Indicador"));
    expect(leyendaEn(fuente.closest("form")!)).not.toBeNull();
  });
});

describe("#289 — el indicador que se ve elegido es el que se envía", () => {
  /*
   * El desplegable no tiene opción vacía, así que el navegador enseña la
   * primera («M-03 · …»), pero el estado arrancaba en '' y quien no lo tocaba
   * mandaba `code: ''`: 404 «No existe el indicador ""». La pantalla decía una
   * cosa y enviaba otra.
   */
  const rellenar = () => {
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2026-09-01" } });
    fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "2026-09-30" } });
    fireEvent.change(screen.getByLabelText("Valor"), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText("De dónde sale"), {
      target: { value: "Planilla de la mesa regional" },
    });
  };

  it("sin tocar el desplegable, su valor es el primer indicador ALIMENTABLE y eso viaja", async () => {
    const registrar = vi.mocked(registrarMedicion);
    registrar.mockReset();
    registrar.mockResolvedValue({} as never);
    definiciones.mockResolvedValue([
      // Los dos primeros no se pueden alimentar: no pueden ser el valor inicial.
      def({ code: "M-01", status: "retirada" }) as never,
      def({ code: "M-02", scopeLevel: "plataforma" }) as never,
      def({ code: "M-03" }) as never,
      def({ code: "M-04" }) as never,
    ]);
    render(<IndicatorCatalog />);
    const selector = (await screen.findByLabelText("Indicador")) as HTMLSelectElement;
    expect(selector.value).toBe("M-03");

    rellenar();
    fireEvent.submit(selector.closest("form")!);
    await waitFor(() => expect(registrar).toHaveBeenCalledTimes(1));
    expect(registrar.mock.calls[0]![0]).toMatchObject({ code: "M-03" });
    expect((await screen.findByRole("status")).textContent).toContain("Medición de M-03 registrada");
  });

  it("y si la persona elige otro, viaja el que eligió", async () => {
    const registrar = vi.mocked(registrarMedicion);
    registrar.mockReset();
    registrar.mockResolvedValue({} as never);
    definiciones.mockResolvedValue([def({ code: "M-03" }) as never, def({ code: "M-04" }) as never]);
    render(<IndicatorCatalog />);
    const selector = (await screen.findByLabelText("Indicador")) as HTMLSelectElement;
    fireEvent.change(selector, { target: { value: "M-04" } });
    expect(selector.value).toBe("M-04");
    rellenar();
    fireEvent.submit(selector.closest("form")!);
    await waitFor(() => expect(registrar).toHaveBeenCalledTimes(1));
    expect(registrar.mock.calls[0]![0]).toMatchObject({ code: "M-04" });
  });
});

describe("serie de la organización (#424)", () => {
  const fila = (valor: number | null) => ({
    id: "m-1",
    code: "M-03",
    scopeLevel: "organizacion",
    periodStart: "2026-09-01",
    periodEnd: "2026-09-30",
    value: valor,
    denominator: null,
    sampleSize: null,
    source: "mesa",
    definitionStatus: "propuesta",
  });

  it("pide la serie del indicador elegido y no pide la comparación", async () => {
    serie.mockResolvedValue([fila(4)]);
    definiciones.mockResolvedValue([def() as never]);
    render(<IndicatorCatalog />);
    expect(await screen.findByText(/2026-09-01 a 2026-09-30: 4/)).toBeTruthy();
    expect(serie).toHaveBeenCalledWith("M-03");
    expect(comparacion).not.toHaveBeenCalled();
  });

  // Rama DEFENSIVA, inalcanzable hoy: indicator_measurement.value es NOT NULL
  // (0015) y el API hace Number(r.value). Esta prueba vigila que un null futuro
  // no se pinte como 0; no cubre un caso que llegue hoy (CONTRA, 27-10-2026).
  it("un valor ausente se lee «sin dato» y no como 0", async () => {
    serie.mockResolvedValue([fila(null)]);
    definiciones.mockResolvedValue([def() as never]);
    render(<IndicatorCatalog />);
    const item = await screen.findByText(/2026-09-01 a 2026-09-30: sin dato/);
    expect(item.textContent).not.toMatch(/:\s*0$/);
  });

  it("si la serie falla, el texto es de error y no una lista vacía ni un cero", async () => {
    serie.mockRejectedValue(new Error("Sin conexión."));
    definiciones.mockResolvedValue([def() as never]);
    render(<IndicatorCatalog />);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toMatch(/No se pudo cargar la serie/);
    expect(aviso.textContent).toMatch(/Sin conexión/);
    expect(screen.queryByText(/Todavía no hay mediciones/)).toBeNull();
  });
});

describe("reparo de QA (29-09) — un valor en blanco no viaja como cero", () => {
  it("con el valor vacío avisa y no llama al API; con valor, sí", async () => {
    const registrar = vi.mocked(registrarMedicion);
    registrar.mockReset();
    registrar.mockResolvedValue({} as never);
    definiciones.mockResolvedValue([def() as never]);
    render(<IndicatorCatalog />);
    const fuente = await screen.findByLabelText("De dónde sale");
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2026-09-01" } });
    fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "2026-09-30" } });
    fireEvent.change(fuente, { target: { value: "Planilla de la mesa regional" } });

    fireEvent.submit(fuente.closest("form")!);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Escribe el valor/);
    expect(registrar).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Valor"), { target: { value: "0" } });
    fireEvent.submit(fuente.closest("form")!);
    // Un cero ESCRITO sí es un dato: lo que no vale es el cero por omisión.
    await waitFor(() => expect(registrar).toHaveBeenCalledTimes(1));
    expect(registrar.mock.calls[0]![0]).toMatchObject({ value: 0 });
  });
});
