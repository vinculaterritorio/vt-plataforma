/**
 * RF-009 «Gestionar checklist y documentos», visto desde la pantalla.
 *
 * El API existía entero —POST/GET `/funding/applications/:id/items` y PATCH
 * `.../items/:itemId`— y no había ninguna pantalla: la única forma de saber qué
 * le faltaba a una postulación era preguntárselo al servidor con curl. Lo que
 * convierte una postulación en un espacio de trabajo es justamente esto: que se
 * VEA qué falta y se pueda ir marcando.
 *
 * Los dos controles que de verdad importan aquí, y por qué:
 *
 *  1. El recuento cuenta OBLIGATORIOS. Contar todos los ítems haría que tres
 *     opcionales sin marcar tapasen el único obligatorio que falta, que es el
 *     que impide presentar.
 *  2. Una checklist VACÍA no puede decir «todo listo». Cero pendientes de cero
 *     obligatorios es aritméticamente cierto y operativamente una mentira:
 *     nadie ha escrito todavía qué hace falta.
 *  3. Un ítem CON documento y SIN marcar sigue contando como pendiente.
 *     Adjuntar no es cumplir: el archivo puede ser el borrador o el del año
 *     pasado, y quien da el ítem por reunido es la persona que lo miró.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { FundingChecklist } from "./FundingChecklist";
import { MIN_ETIQUETA_ITEM_POSTULACION } from "@vt/contracts";
import { axe, toHaveNoViolations } from "jest-axe";

expect.extend(toHaveNoViolations);
import {
  listApplicationItems,
  addApplicationItem,
  setApplicationItemDone,
  attachItemDocument,
  downloadItemDocument,
} from "@/services/funding";

vi.mock("@/services/funding", async (original) => {
  const real = (await original()) as Record<string, unknown>;
  return {
    ...real,
    listApplicationItems: vi.fn(),
    addApplicationItem: vi.fn(),
    setApplicationItemDone: vi.fn(),
    attachItemDocument: vi.fn(),
    downloadItemDocument: vi.fn(),
  };
});

const listar = vi.mocked(listApplicationItems);
const anadir = vi.mocked(addApplicationItem);
const marcar = vi.mocked(setApplicationItemDone);
const adjuntar = vi.mocked(attachItemDocument);
const descargar = vi.mocked(downloadItemDocument);

const documento = (over: Record<string, unknown> = {}) => ({
  id: "doc-1",
  fileName: "carta-firmada.pdf",
  mimeType: "application/pdf",
  sizeBytes: 2048,
  createdAt: "2026-09-06T10:00:00.000Z",
  ...over,
});

const item = (over: Record<string, unknown> = {}) => ({
  id: "it-1",
  label: "Carta de compromiso",
  required: true,
  done: false,
  document: null,
  ...over,
});

/** Lo que produce un `<input type="file">` cuando alguien elige un archivo. */
const elegirArchivo = (campo: HTMLElement, archivo: File) => {
  Object.defineProperty(campo, "files", { value: [archivo], configurable: true });
  fireEvent.change(campo);
};

const escribir = (campo: HTMLElement, valor: string) =>
  fireEvent.change(campo, { target: { value: valor } });

beforeEach(() => {
  for (const m of [listar, anadir, marcar, adjuntar, descargar]) m.mockReset();
  listar.mockResolvedValue([]);
  anadir.mockResolvedValue(item() as never);
  marcar.mockResolvedValue({ id: "it-1", label: "Carta de compromiso", done: true } as never);
  adjuntar.mockResolvedValue(documento() as never);
  descargar.mockResolvedValue(undefined as never);
});

describe("FundingChecklist — se ve qué falta", () => {
  it("pinta cada ítem y distingue el obligatorio del opcional", async () => {
    listar.mockResolvedValue([
      item(),
      item({ id: "it-2", label: "Cotización del proveedor", required: false }),
    ] as never);
    render(<FundingChecklist applicationId="app-1" />);

    const obligatorio = await screen.findByTestId("item-it-1");
    expect(within(obligatorio).getByText(/obligatorio/i)).toBeDefined();

    const opcional = screen.getByTestId("item-it-2");
    expect(within(opcional).getByText(/opcional/i)).toBeDefined();
    expect(
      within(opcional).queryByText(/^obligatorio$/i),
      "un ítem opcional rotulado como obligatorio inventa un bloqueo",
    ).toBeNull();
  });

  it("el recuento cuenta OBLIGATORIOS sin marcar, no todos los ítems", async () => {
    // Tres opcionales sin marcar no pueden tapar el obligatorio que falta.
    listar.mockResolvedValue([
      item({ id: "it-1", label: "Carta de compromiso", required: true, done: false }),
      item({ id: "it-2", label: "Inicio de actividades", required: true, done: true }),
      item({ id: "it-3", label: "Cotización", required: false, done: false }),
      item({ id: "it-4", label: "Foto del predio", required: false, done: false }),
    ] as never);
    render(<FundingChecklist applicationId="app-1" />);

    const resumen = await screen.findByTestId("checklist-resumen");
    expect(resumen.textContent).toMatch(/1 de 2 obligatorios/i);
    expect(
      resumen.textContent,
      "el recuento incluyó los opcionales: 3 pendientes en vez de 1",
    ).not.toMatch(/3 de 4/);
  });

  it("y cuando no falta ningún obligatorio lo dice — el otro lado", async () => {
    listar.mockResolvedValue([
      item({ id: "it-1", required: true, done: true }),
      item({ id: "it-2", label: "Cotización", required: false, done: false }),
    ] as never);
    render(<FundingChecklist applicationId="app-1" />);

    const resumen = await screen.findByTestId("checklist-resumen");
    expect(resumen.textContent).toMatch(/obligatorio.*listo|listo.*obligatorio/i);
    expect(resumen.textContent).not.toMatch(/faltan/i);
  });

  it("una checklist VACÍA no dice que esté todo listo", async () => {
    // Cero pendientes de cero obligatorios es cierto y es una mentira: nadie ha
    // escrito todavía qué hace falta.
    listar.mockResolvedValue([]);
    render(<FundingChecklist applicationId="app-1" />);

    await waitFor(() => expect(screen.getByText(/todavía no tiene checklist/i)).toBeDefined());
    expect(screen.queryByTestId("checklist-resumen")).toBeNull();
    expect(screen.queryByText(/listo|completa/i)).toBeNull();
  });

  it("una checklist sin ningún obligatorio tampoco finge un visto bueno", async () => {
    listar.mockResolvedValue([
      item({ id: "it-3", label: "Cotización", required: false, done: false }),
    ] as never);
    render(<FundingChecklist applicationId="app-1" />);

    const resumen = await screen.findByTestId("checklist-resumen");
    expect(resumen.textContent).toMatch(/ninguno.*obligatorio|obligatorio/i);
    expect(
      resumen.textContent,
      "sin obligatorios que comprobar, «listo» es un visto bueno inventado",
    ).not.toMatch(/listo/i);
  });
});

describe("FundingChecklist — se va marcando", () => {
  it("marcar un ítem lo manda como hecho", async () => {
    listar.mockResolvedValue([item({ done: false })] as never);
    render(<FundingChecklist applicationId="app-1" />);

    const fila = await screen.findByTestId("item-it-1");
    fireEvent.click(within(fila).getByRole("checkbox"));

    await waitFor(() => expect(marcar).toHaveBeenCalledWith("app-1", "it-1", true));
  });

  it("y desmarcarlo lo manda como NO hecho — el otro lado", async () => {
    // Sin esto, un control probado por un solo lado puede estar mandando
    // `true` siempre y se vería igual de bien.
    listar.mockResolvedValue([item({ done: true })] as never);
    render(<FundingChecklist applicationId="app-1" />);

    const fila = await screen.findByTestId("item-it-1");
    fireEvent.click(within(fila).getByRole("checkbox"));

    await waitFor(() => expect(marcar).toHaveBeenCalledWith("app-1", "it-1", false));
  });

  it("tras marcar vuelve a LISTAR, no se queda con la respuesta parcial del PATCH", async () => {
    // El PATCH devuelve `{id, label, done}` y NO `required`. Fusionarlo en el
    // estado dejaría `required` en undefined y el recuento de obligatorios
    // pasaría a contar de menos, que es justo para lo que sirve la checklist.
    listar.mockResolvedValue([item({ required: true, done: false })] as never);
    render(<FundingChecklist applicationId="app-1" />);
    const fila = await screen.findByTestId("item-it-1");

    listar.mockResolvedValue([item({ required: true, done: true })] as never);
    fireEvent.click(within(fila).getByRole("checkbox"));

    await waitFor(() => expect(listar).toHaveBeenCalledTimes(2));
    const resumen = await screen.findByTestId("checklist-resumen");
    expect(resumen.textContent).toMatch(/1 obligatorio.*listo|listo/i);
  });

  it("si el API rechaza el cambio, lo dice y el ítem NO se queda marcado", async () => {
    listar.mockResolvedValue([item({ done: false })] as never);
    marcar.mockRejectedValue(new Error("Ese ítem de la checklist no existe."));
    render(<FundingChecklist applicationId="app-1" />);

    const fila = await screen.findByTestId("item-it-1");
    fireEvent.click(within(fila).getByRole("checkbox"));

    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("Ese ítem de la checklist no existe.");
    expect(
      (within(screen.getByTestId("item-it-1")).getByRole("checkbox") as HTMLInputElement).checked,
      "la casilla se quedó marcada aunque el servidor lo rechazó",
    ).toBe(false);
  });
});

describe("FundingChecklist — se escribe qué falta", () => {
  it("añadir un ítem lo manda como obligatorio", async () => {
    render(<FundingChecklist applicationId="app-1" />);
    await waitFor(() => expect(screen.getByText(/todavía no tiene checklist/i)).toBeDefined());

    fireEvent.click(screen.getByRole("button", { name: /añadir ítem/i }));
    escribir(screen.getByLabelText(/qué hace falta/i), "Carta de compromiso");
    fireEvent.click(screen.getByRole("button", { name: /^añadir a la checklist$/i }));

    await waitFor(() =>
      expect(anadir).toHaveBeenCalledWith("app-1", {
        label: "Carta de compromiso",
        required: true,
      }),
    );
  });

  it("y uno marcado como opcional se manda como opcional — el otro lado", async () => {
    render(<FundingChecklist applicationId="app-1" />);
    await waitFor(() => expect(screen.getByText(/todavía no tiene checklist/i)).toBeDefined());

    fireEvent.click(screen.getByRole("button", { name: /añadir ítem/i }));
    escribir(screen.getByLabelText(/qué hace falta/i), "Foto del predio");
    fireEvent.click(screen.getByLabelText(/obligatorio para presentar/i));
    fireEvent.click(screen.getByRole("button", { name: /^añadir a la checklist$/i }));

    await waitFor(() =>
      expect(anadir).toHaveBeenCalledWith("app-1", { label: "Foto del predio", required: false }),
    );
  });

  it("no deja añadir un ítem sin nombre, que el API rechazaría", async () => {
    render(<FundingChecklist applicationId="app-1" />);
    await waitFor(() => expect(screen.getByText(/todavía no tiene checklist/i)).toBeDefined());

    fireEvent.click(screen.getByRole("button", { name: /añadir ítem/i }));
    const guardar = screen.getByRole("button", {
      name: /^añadir a la checklist$/i,
    }) as HTMLButtonElement;
    expect(guardar.disabled).toBe(true);

    // El API exige tres caracteres (CHECK de 0018): dos siguen sin valer.
    escribir(screen.getByLabelText(/qué hace falta/i), "ab");
    expect(guardar.disabled).toBe(true);
    escribir(screen.getByLabelText(/qué hace falta/i), "RUT");
    expect(guardar.disabled).toBe(false);
  });
});

describe("FundingChecklist — los DOCUMENTOS, la mitad que faltaba", () => {
  // Hasta 0033 esta pantalla decía en voz alta que el archivo no se guardaba en
  // ninguna parte, porque `funding_application_item.file_id` no lo escribía
  // nadie. Ahora sí, y lo que hay que probar es lo contrario: que se ve cuál
  // tiene documento, que se puede adjuntar y descargar, y que tener documento
  // NO cuenta como cumplir.

  it("se ve cuál ítem tiene documento y cuál no", async () => {
    listar.mockResolvedValue([
      item({ id: "it-1", label: "Carta de compromiso", document: documento() }),
      item({ id: "it-2", label: "Cotización del proveedor", document: null }),
    ] as never);
    render(<FundingChecklist applicationId="app-1" />);

    const con = await screen.findByTestId("item-it-1");
    expect(within(con).getByText(/carta-firmada\.pdf/i)).toBeDefined();
    expect(within(con).getByRole("button", { name: /descargar/i })).toBeDefined();

    const sin = screen.getByTestId("item-it-2");
    expect(
      within(sin).queryByRole("button", { name: /descargar/i }),
      "ofrecer descargar lo que no está lleva a un 404 al pulsarlo",
    ).toBeNull();
    expect(within(sin).getByText(/sin documento/i)).toBeDefined();
  });

  it("adjuntar manda el archivo al ítem que lo pide, no a otro", async () => {
    listar.mockResolvedValue([
      item({ id: "it-1", label: "Carta de compromiso" }),
      item({ id: "it-2", label: "Cotización del proveedor" }),
    ] as never);
    render(<FundingChecklist applicationId="app-1" />);

    const segundo = await screen.findByTestId("item-it-2");
    const archivo = new File(["cotizacion"], "cotizacion.pdf", { type: "application/pdf" });
    elegirArchivo(within(segundo).getByTestId("adjuntar-it-2"), archivo);

    await waitFor(() => expect(adjuntar).toHaveBeenCalledTimes(1));
    // El identificador del ítem importa: con el de la fila equivocada el
    // documento se guardaría bajo otro requisito y nadie lo notaría.
    expect(adjuntar).toHaveBeenCalledWith("app-1", "it-2", archivo);
  });

  it("tras adjuntar vuelve a LISTAR, no se fía de lo que devolvió el POST", async () => {
    // El POST devuelve el documento, no el ítem: fusionarlo dejaría `done` y
    // `required` a lo que hubiera en memoria. Volver a listar es lo mismo que ya
    // se hace al marcar, y por el mismo motivo.
    listar.mockResolvedValue([item()] as never);
    render(<FundingChecklist applicationId="app-1" />);
    const fila = await screen.findByTestId("item-it-1");

    listar.mockResolvedValue([item({ document: documento() })] as never);
    elegirArchivo(
      within(fila).getByTestId("adjuntar-it-1"),
      new File(["x"], "carta-firmada.pdf", { type: "application/pdf" }),
    );

    await waitFor(() => expect(listar).toHaveBeenCalledTimes(2));
    expect(
      within(screen.getByTestId("item-it-1")).getByText(/carta-firmada\.pdf/i),
    ).toBeDefined();
  });

  it("descargar pide el documento de SU ítem", async () => {
    const doc = documento();
    listar.mockResolvedValue([item({ document: doc })] as never);
    render(<FundingChecklist applicationId="app-1" />);

    const fila = await screen.findByTestId("item-it-1");
    fireEvent.click(within(fila).getByRole("button", { name: /descargar/i }));

    await waitFor(() => expect(descargar).toHaveBeenCalledWith("app-1", "it-1", doc));
  });

  it("un ítem CON documento y SIN marcar sigue contando como pendiente", async () => {
    // Adjuntar no es cumplir. Si el recuento diera por reunido un obligatorio
    // sólo porque hay un archivo, la checklist diría «listo» con el borrador
    // subido y la postulación se presentaría incompleta.
    listar.mockResolvedValue([
      item({ id: "it-1", required: true, done: false, document: documento() }),
    ] as never);
    render(<FundingChecklist applicationId="app-1" />);

    const resumen = await screen.findByTestId("checklist-resumen");
    expect(resumen.textContent).toMatch(/falta 1 de 1 obligatorio/i);
    expect(
      resumen.textContent,
      "el recuento dio por cumplido un ítem que sólo tiene el archivo subido",
    ).not.toMatch(/listo/i);
    expect(
      (within(screen.getByTestId("item-it-1")).getByRole("checkbox") as HTMLInputElement).checked,
      "adjuntar marcó la casilla",
    ).toBe(false);
  });

  it("si el API rechaza el adjunto, lo dice y no finge que se guardó", async () => {
    listar.mockResolvedValue([item()] as never);
    adjuntar.mockRejectedValue(
      new Error("Tipo de archivo no admitido. Usa PDF, texto plano, Markdown, PNG o JPEG."),
    );
    render(<FundingChecklist applicationId="app-1" />);

    const fila = await screen.findByTestId("item-it-1");
    elegirArchivo(
      within(fila).getByTestId("adjuntar-it-1"),
      new File(["MZ"], "virus.exe", { type: "application/x-msdownload" }),
    );

    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("Tipo de archivo no admitido");
    expect(
      within(screen.getByTestId("item-it-1")).queryByRole("button", { name: /descargar/i }),
      "apareció un botón de descarga para un archivo que el API rechazó",
    ).toBeNull();
  });

  it("y si falla la descarga también lo dice, en vez de no hacer nada", async () => {
    listar.mockResolvedValue([item({ document: documento() })] as never);
    descargar.mockRejectedValue(new Error("No se pudo descargar el documento."));
    render(<FundingChecklist applicationId="app-1" />);

    const fila = await screen.findByTestId("item-it-1");
    fireEvent.click(within(fila).getByRole("button", { name: /descargar/i }));

    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("No se pudo descargar el documento.");
  });

  it("ya no dice que el archivo no se guarda: eso dejó de ser verdad", async () => {
    listar.mockResolvedValue([item()] as never);
    render(<FundingChecklist applicationId="app-1" />);
    await screen.findByTestId("item-it-1");

    expect(
      screen.queryByText(/el archivo en sí no se guarda aquí/i),
      "el aviso de la mitad que faltaba sobrevivió a la mitad que ya está",
    ).toBeNull();
  });
});

describe("#277 — el mínimo del ítem es el del API y la pantalla lo dice", () => {
  const abrir = async () => {
    render(<FundingChecklist applicationId="app-1" />);
    await waitFor(() => expect(screen.getByText(/todavía no tiene checklist/i)).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: /añadir ítem/i }));
    return screen.getByLabelText(/qué hace falta/i);
  };
  const corto = "x".repeat(MIN_ETIQUETA_ITEM_POSTULACION - 1);

  it("lo anuncia en una nota atada al campo y al botón; en el mínimo, desaparece", async () => {
    const campo = await abrir();
    const guardar = screen.getByRole("button", { name: /^añadir a la checklist$/i });

    escribir(campo, corto);
    const motivoId = campo.getAttribute("aria-describedby");
    expect(motivoId).toBe("checklist-nuevo-app-1-motivo");
    expect(guardar.getAttribute("aria-describedby")).toBe(motivoId);
    expect(document.getElementById(motivoId!)!.textContent).toContain(
      `al menos ${MIN_ETIQUETA_ITEM_POSTULACION} caracteres`,
    );

    // Los espacios no cuentan: el API y el CHECK recortan antes de medir.
    escribir(campo, `  ${corto}  `);
    expect((guardar as HTMLButtonElement).disabled).toBe(true);

    escribir(campo, "x".repeat(MIN_ETIQUETA_ITEM_POSTULACION));
    expect(campo.getAttribute("aria-describedby")).toBeNull();
    expect(document.getElementById("checklist-nuevo-app-1-motivo")).toBeNull();
  });

  it("si el envío llega igual por debajo, dice qué hacer y no viaja", async () => {
    const campo = await abrir();
    escribir(campo, corto);
    fireEvent.submit(campo.closest("form")!);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain(`al menos ${MIN_ETIQUETA_ITEM_POSTULACION} caracteres`);
    expect(aviso.textContent).toMatch(/vuelve a añadirlo/);
    expect(anadir).not.toHaveBeenCalled();
  });

  it("pasa axe con el alta por debajo del mínimo", async () => {
    const { container } = render(<FundingChecklist applicationId="app-1" />);
    await waitFor(() => expect(screen.getByText(/todavía no tiene checklist/i)).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: /añadir ítem/i }));
    escribir(screen.getByLabelText(/qué hace falta/i), corto);
    expect(await axe(container)).toHaveNoViolations();
  });
});
