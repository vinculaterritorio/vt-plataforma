/**
 * RF-005 «Realizar matching con empresas, proyectos o desafíos» — la ENTRADA de
 * una pre-evaluación, que no existía por ninguna vía del producto.
 *
 * Se podía crear una por API y no había formulario: la única forma de estimar
 * si un proyecto encaja con una convocatoria era hablarle al servidor a mano.
 *
 * Y aquí mandan los dos P0 del módulo, RF-006 y RF-012. La base los impone con
 * dos vocabularios disjuntos, pero **el formulario es donde se decide qué
 * palabra se escribe**: si ofreciera «Aprobar» junto a «Probable», o si el
 * botón dijera «Evaluar», la persona que lo usa habría entendido que esto
 * decide algo, aunque el 400 del API la parase después. Por eso lo que se mide
 * aquí no es sólo qué se manda: es qué se OFRECE.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { FundingPrescreenForm } from "./FundingPrescreenForm";
import { esperaObligatorio, esperaOpcional, leyendaEn } from "@/__tests__/obligatorio";
import { createPrescreen } from "@/services/funding";

vi.mock("@/services/funding", async (original) => {
  const real = (await original()) as Record<string, unknown>;
  return { ...real, createPrescreen: vi.fn() };
});

const crear = vi.mocked(createPrescreen);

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

const FUNDAMENTO = "Tiene inicio de actividades y experiencia previa en el instrumento.";

const escribir = (campo: HTMLElement, valor: string) =>
  fireEvent.change(campo, { target: { value: valor } });

/** Abre el formulario y devuelve la sección, para no buscar en toda la página. */
async function abrir(convocatorias = [convocatoria()]) {
  const onRegistered = vi.fn();
  render(
    <FundingPrescreenForm
      subjectType="project"
      subjectId="proj-1"
      calls={convocatorias as never}
      onRegistered={onRegistered}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /registrar pre-evaluación/i }));
  const formulario = await screen.findByTestId("preevaluacion-formulario");
  return { formulario, onRegistered };
}

/** Rellena lo mínimo que el API acepta. */
function rellenar(formulario: HTMLElement) {
  escribir(within(formulario).getByLabelText(/convocatoria/i), "call-1");
  escribir(within(formulario).getByLabelText(/por qué se estima eso/i), FUNDAMENTO);
}

beforeEach(() => {
  crear.mockReset();
  crear.mockResolvedValue({ id: "pre-1", binding: false } as never);
});

describe("FundingPrescreenForm — los dos P0 en la ENTRADA", () => {
  it("la conclusión sólo ofrece las tres estimaciones, ninguna palabra de decisión", async () => {
    const { formulario } = await abrir();
    const opciones = within(within(formulario).getByLabelText(/qué se concluye/i))
      .getAllByRole("option")
      .map((o) => o.textContent?.toLowerCase() ?? "");

    expect(opciones).toEqual(["probable", "improbable", "requiere revisión"]);
    expect(
      opciones.join(" "),
      "el desplegable ofrece la palabra de una decisión",
    ).not.toMatch(/aprobad|adjudicad|rechazad|denegad/);
  });

  it("el formulario se declara NO VINCULANTE antes de registrar nada", async () => {
    // Después de guardar ya lo dice la fila. Lo que este test cubre es el
    // momento en que alguien decide qué escribir: si el aviso llegara al
    // final, ya habría rellenado el formulario creyendo que decide algo.
    const { formulario } = await abrir();
    expect(within(formulario).getByText(/no vincula a nadie/i)).toBeDefined();
    expect(crear).not.toHaveBeenCalled();
  });

  it("en ninguna parte del formulario se aprueba, se adjudica ni se rechaza", async () => {
    const { formulario } = await abrir();
    expect(
      formulario.textContent ?? "",
      `el formulario usa vocabulario de decisión: ${JSON.stringify(formulario.textContent)}`,
    ).not.toMatch(/aprob|adjudic|rechaz|denegar|veredicto/i);
    // Y el verbo que sí usa es el del requisito: se REGISTRA.
    expect(
      within(formulario).getByRole("button", { name: /^registrar pre-evaluación/i }),
    ).toBeDefined();
  });

  it("RF-012: lo que sugiere la IA se manda como `ia`", async () => {
    const { formulario } = await abrir();
    rellenar(formulario);
    escribir(within(formulario).getByLabelText(/de dónde sale/i), "ia");
    fireEvent.click(within(formulario).getByRole("button", { name: /^registrar pre-evaluación/i }));

    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith("call-1", expect.objectContaining({ origin: "ia" })),
    );
  });

  it("y lo que estima una persona se manda como `manual` — el otro lado", async () => {
    // Si sólo se probara la IA, un `origin: 'ia'` fijo se vería igual de bien.
    const { formulario } = await abrir();
    rellenar(formulario);
    escribir(within(formulario).getByLabelText(/de dónde sale/i), "manual");
    fireEvent.click(within(formulario).getByRole("button", { name: /^registrar pre-evaluación/i }));

    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith("call-1", expect.objectContaining({ origin: "manual" })),
    );
  });
});

describe("FundingPrescreenForm — criterios (RF-007)", () => {
  it("se pueden registrar criterios con los tres estados, incluido dudoso", async () => {
    const { formulario } = await abrir();
    rellenar(formulario);

    escribir(within(formulario).getByLabelText(/^criterio 1$/i), "Inicio de actividades");
    escribir(within(formulario).getByLabelText(/^estado del criterio 1$/i), "cumplido");
    fireEvent.click(within(formulario).getByRole("button", { name: /añadir criterio/i }));
    escribir(within(formulario).getByLabelText(/^criterio 2$/i), "Carta de compromiso");
    escribir(within(formulario).getByLabelText(/^estado del criterio 2$/i), "faltante");
    fireEvent.click(within(formulario).getByRole("button", { name: /añadir criterio/i }));
    escribir(within(formulario).getByLabelText(/^criterio 3$/i), "Tamaño de empresa");
    escribir(within(formulario).getByLabelText(/^estado del criterio 3$/i), "dudoso");

    fireEvent.click(within(formulario).getByRole("button", { name: /^registrar pre-evaluación/i }));

    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith(
        "call-1",
        expect.objectContaining({
          criteria: [
            { label: "Inicio de actividades", status: "cumplido" },
            { label: "Carta de compromiso", status: "faltante" },
            { label: "Tamaño de empresa", status: "dudoso" },
          ],
        }),
      ),
    );
  });

  it("un criterio recién escrito vale DUDOSO mientras nadie diga otra cosa", async () => {
    // El defecto que esto evita: si el estado por omisión fuera «cumplido»,
    // escribir un criterio y no tocar el desplegable afirmaría que se cumple.
    // «Dudoso» es el que hace honesta la lista.
    const { formulario } = await abrir();
    rellenar(formulario);
    escribir(within(formulario).getByLabelText(/^criterio 1$/i), "Tamaño de empresa");
    fireEvent.click(within(formulario).getByRole("button", { name: /^registrar pre-evaluación/i }));

    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith(
        "call-1",
        expect.objectContaining({
          criteria: [{ label: "Tamaño de empresa", status: "dudoso" }],
        }),
      ),
    );
  });

  it("una fila de criterio sin escribir no se manda como criterio vacío", async () => {
    const { formulario } = await abrir();
    rellenar(formulario);
    fireEvent.click(within(formulario).getByRole("button", { name: /añadir criterio/i }));
    escribir(within(formulario).getByLabelText(/^criterio 2$/i), "Tamaño de empresa");

    fireEvent.click(within(formulario).getByRole("button", { name: /^registrar pre-evaluación/i }));

    await waitFor(() => expect(crear).toHaveBeenCalled());
    const criterios = crear.mock.calls[0]![1].criteria!;
    expect(criterios, "se coló una fila vacía como criterio").toEqual([
      { label: "Tamaño de empresa", status: "dudoso" },
    ]);
  });

  it("la nota de un criterio viaja cuando la hay", async () => {
    const { formulario } = await abrir();
    rellenar(formulario);
    escribir(within(formulario).getByLabelText(/^criterio 1$/i), "Tamaño de empresa");
    escribir(within(formulario).getByLabelText(/^nota del criterio 1$/i), "Falta el registro.");
    fireEvent.click(within(formulario).getByRole("button", { name: /^registrar pre-evaluación/i }));

    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith(
        "call-1",
        expect.objectContaining({
          criteria: [
            { label: "Tamaño de empresa", status: "dudoso", note: "Falta el registro." },
          ],
        }),
      ),
    );
  });
});

describe("FundingPrescreenForm — lo que el API rechazaría", () => {
  it("un fundamento corto no deja registrar, y dice cuánto falta", async () => {
    const { formulario } = await abrir();
    escribir(within(formulario).getByLabelText(/convocatoria/i), "call-1");
    escribir(within(formulario).getByLabelText(/por qué se estima eso/i), "Encaja bien.");

    const boton = within(formulario).getByRole("button", {
      name: /^registrar pre-evaluación/i,
    }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    expect(within(formulario).getByText(/al menos 20 caracteres/i)).toBeDefined();
  });

  it("y con fundamento suficiente sí registra — el otro lado", async () => {
    const { formulario } = await abrir();
    rellenar(formulario);
    const boton = within(formulario).getByRole("button", {
      name: /^registrar pre-evaluación/i,
    }) as HTMLButtonElement;
    expect(boton.disabled).toBe(false);
    fireEvent.click(boton);

    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith("call-1", {
        subjectType: "project",
        subjectId: "proj-1",
        origin: "manual",
        outcome: "requiere_revision",
        rationale: FUNDAMENTO,
        criteria: [],
      }),
    );
  });

  it("la conclusión por omisión es la CAUTA, no la optimista", async () => {
    // Mismo criterio que «dudoso» en los criterios: quien abre el formulario y
    // no toca el desplegable no puede acabar afirmando «probable» sin haberlo
    // pensado. Lo que sale de no decidir nada es «requiere revisión».
    const { formulario } = await abrir();
    const elegido = within(formulario).getByLabelText(/qué se concluye/i) as HTMLSelectElement;
    expect(elegido.value).toBe("requiere_revision");
  });

  it("y elegir «probable» a mano sí lo manda — el otro lado", async () => {
    const { formulario } = await abrir();
    rellenar(formulario);
    escribir(within(formulario).getByLabelText(/qué se concluye/i), "probable");
    fireEvent.click(within(formulario).getByRole("button", { name: /^registrar pre-evaluación/i }));

    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith(
        "call-1",
        expect.objectContaining({ outcome: "probable" }),
      ),
    );
  });

  it("sin convocatoria elegida no deja registrar", async () => {
    const { formulario } = await abrir();
    escribir(within(formulario).getByLabelText(/por qué se estima eso/i), FUNDAMENTO);
    const boton = within(formulario).getByRole("button", {
      name: /^registrar pre-evaluación/i,
    }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
  });

  it("si el API rechaza, se lee su motivo tal cual y no un «error»", async () => {
    crear.mockRejectedValue(
      new Error("«aprobado» no vale aquí: una pre-evaluación no es una decisión."),
    );
    const { formulario, onRegistered } = await abrir();
    rellenar(formulario);
    fireEvent.click(within(formulario).getByRole("button", { name: /^registrar pre-evaluación/i }));

    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("no es una decisión");
    expect(onRegistered, "avisó al padre de un alta que no ocurrió").not.toHaveBeenCalled();
  });

  it("tras registrar avisa al padre para que vuelva a listar", async () => {
    const { formulario, onRegistered } = await abrir();
    rellenar(formulario);
    fireEvent.click(within(formulario).getByRole("button", { name: /^registrar pre-evaluación/i }));
    await waitFor(() => expect(onRegistered).toHaveBeenCalled());
  });

  it("sin catálogo no se ofrece un formulario que no tendría a qué apuntar", async () => {
    // El otro lado de «se elige una convocatoria»: sin ninguna, el formulario
    // sólo podría acabar en un 404.
    render(
      <FundingPrescreenForm
        subjectType="project"
        subjectId="proj-1"
        calls={[]}
        onRegistered={vi.fn()}
      />,
    );
    const boton = screen.getByRole("button", {
      name: /registrar pre-evaluación/i,
    }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    expect(screen.getByText(/no hay convocatorias/i)).toBeDefined();
  });
});

describe("#223 — obligatorio en la pre-evaluación", () => {
  it("convocatoria y fundamento sí (funding.service); los criterios no", async () => {
    const { formulario } = await abrir();
    esperaObligatorio(within(formulario).getByLabelText("Convocatoria"));
    esperaObligatorio(within(formulario).getByLabelText("Por qué se estima eso"));
    esperaOpcional(within(formulario).getByLabelText("Criterio 1"));
    expect(leyendaEn(formulario)).not.toBeNull();
  });
});
