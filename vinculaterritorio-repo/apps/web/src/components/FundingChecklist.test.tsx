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
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { FundingChecklist } from "./FundingChecklist";
import {
  listApplicationItems,
  addApplicationItem,
  setApplicationItemDone,
} from "@/services/funding";

vi.mock("@/services/funding", async (original) => {
  const real = (await original()) as Record<string, unknown>;
  return {
    ...real,
    listApplicationItems: vi.fn(),
    addApplicationItem: vi.fn(),
    setApplicationItemDone: vi.fn(),
  };
});

const listar = vi.mocked(listApplicationItems);
const anadir = vi.mocked(addApplicationItem);
const marcar = vi.mocked(setApplicationItemDone);

const item = (over: Record<string, unknown> = {}) => ({
  id: "it-1",
  label: "Carta de compromiso",
  required: true,
  done: false,
  ...over,
});

const escribir = (campo: HTMLElement, valor: string) =>
  fireEvent.change(campo, { target: { value: valor } });

beforeEach(() => {
  for (const m of [listar, anadir, marcar]) m.mockReset();
  listar.mockResolvedValue([]);
  anadir.mockResolvedValue(item() as never);
  marcar.mockResolvedValue({ id: "it-1", label: "Carta de compromiso", done: true } as never);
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

describe("FundingChecklist — la mitad de DOCUMENTOS que no existe", () => {
  it("no ofrece adjuntar un archivo que no se guardaría en ninguna parte", async () => {
    // `funding_application_item.file_id` existe en 0018 y no lo escribe ni lo
    // lee nadie. Un botón «Adjuntar» aquí haría creer que el documento queda
    // custodiado; se perdería y nadie se enteraría hasta pedirlo.
    listar.mockResolvedValue([item()] as never);
    render(<FundingChecklist applicationId="app-1" />);
    await screen.findByTestId("item-it-1");

    expect(screen.queryByRole("button", { name: /adjuntar|subir/i })).toBeNull();
    expect(screen.queryByRole("textbox", { name: /archivo/i })).toBeNull();
    expect(
      screen.getByText(/el archivo en sí no se guarda aquí/i),
      "la pantalla no avisa de que sólo registra qué falta",
    ).toBeDefined();
  });
});
