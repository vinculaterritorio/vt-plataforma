/**
 * RF-013 «Diferenciar roles de beneficiario, asesor, operador y financiador»,
 * visto desde la pantalla.
 *
 * El API tenía el POST desde el principio y el GET se añadió hoy; lo que no
 * había era dónde mirarlo. Y el requisito no dice «guardar los roles», dice
 * DIFERENCIARLOS: si la pantalla enseña cuatro nombres de organización sin
 * decir cuál pone el dinero y cuál sólo asesora, el requisito no se satisface
 * aunque la base esté impecable.
 *
 * Los dos controles con sustancia:
 *
 *  1. El papel se ve SIEMPRE y traducido. Un uuid o un papel crudo no le dicen
 *     a nadie con quién está postulando.
 *  2. Una combinación (organización, papel) que ya existe NO se puede volver a
 *     añadir. La clave primaria de 0018 es (postulación, organización, papel) y
 *     el servicio inserta con `ON CONFLICT DO NOTHING`: repetirla devuelve 201
 *     y no escribe nada. Una pantalla que anunciara «parte añadida» estaría
 *     diciendo que hizo algo que no hizo.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { FundingParties } from "./FundingParties";
import { esperaObligatorio, esperaOpcional, leyendaEn } from "@/__tests__/obligatorio";
import { listParties, addParty, removeParty } from "@/services/funding";
import { listOrganizationDirectory } from "@/services/organizations";

vi.mock("@/services/funding", async (original) => {
  const real = (await original()) as Record<string, unknown>;
  return {
    ...real,
    listParties: vi.fn(),
    addParty: vi.fn(),
    removeParty: vi.fn(),
  };
});
vi.mock("@/services/organizations", () => ({ listOrganizationDirectory: vi.fn() }));

const listar = vi.mocked(listParties);
const sumar = vi.mocked(addParty);
const quitar = vi.mocked(removeParty);
const directorio = vi.mocked(listOrganizationDirectory);

const parte = (over: Record<string, unknown> = {}) => ({
  organizationId: "org-1",
  organizationName: "Agrícola Las Vegas Ltda.",
  role: "beneficiario",
  addedAt: "2026-09-01T00:00:00.000Z",
  ...over,
});

const elegir = (campo: HTMLElement, valor: string) =>
  fireEvent.change(campo, { target: { value: valor } });

beforeEach(() => {
  for (const m of [listar, sumar, quitar, directorio]) m.mockReset();
  listar.mockResolvedValue([]);
  sumar.mockResolvedValue({ ok: true } as never);
  quitar.mockResolvedValue(undefined as never);
  directorio.mockResolvedValue([
    { id: "org-1", legalName: "Agrícola Las Vegas Ltda." },
    { id: "org-2", legalName: "Universidad del Ñuble" },
  ] as never);
});

describe("FundingParties — con quién se postula", () => {
  it("cada parte se ve con su organización y su papel, no con un uuid", async () => {
    listar.mockResolvedValue([
      parte(),
      parte({ organizationId: "org-2", organizationName: "Universidad del Ñuble", role: "asesor" }),
    ] as never);
    render(<FundingParties applicationId="app-1" />);

    const beneficiario = await screen.findByTestId("parte-org-1-beneficiario");
    expect(within(beneficiario).getByText(/Agrícola Las Vegas/)).toBeDefined();
    expect(within(beneficiario).getByText(/^Beneficiario$/)).toBeDefined();

    const asesor = screen.getByTestId("parte-org-2-asesor");
    expect(within(asesor).getByText(/Universidad del Ñuble/)).toBeDefined();
    expect(within(asesor).getByText(/^Asesor$/)).toBeDefined();

    // El requisito es DIFERENCIAR: dos partes con papeles distintos no pueden
    // leerse igual.
    expect(within(asesor).queryByText(/^Beneficiario$/)).toBeNull();
  });

  it("la misma organización puede ser dos cosas, y se distinguen", async () => {
    // La clave de 0018 incluye el papel: una universidad puede asesorar y
    // financiar a la vez, y colapsarlas en una fila borraría la mitad.
    listar.mockResolvedValue([
      parte({ organizationId: "org-2", organizationName: "Universidad del Ñuble", role: "asesor" }),
      parte({
        organizationId: "org-2",
        organizationName: "Universidad del Ñuble",
        role: "financiador",
      }),
    ] as never);
    render(<FundingParties applicationId="app-1" />);

    await screen.findByTestId("parte-org-2-asesor");
    expect(screen.getByTestId("parte-org-2-financiador")).toBeDefined();
  });

  it("una organización que el LEFT JOIN no pudo nombrar no se pinta como «null»", async () => {
    // `listarPartes` usa LEFT JOIN justo para que la parte no desaparezca si su
    // organización no es visible. La consecuencia es que `organizationName`
    // puede venir nulo, y «null» en pantalla es peor que decir qué pasa.
    listar.mockResolvedValue([parte({ organizationName: null })] as never);
    render(<FundingParties applicationId="app-1" />);

    const fila = await screen.findByTestId("parte-org-1-beneficiario");
    expect(fila.textContent).not.toMatch(/null/);
    expect(within(fila).getByText(/no se puede ver desde aquí/i)).toBeDefined();
  });

  it("sin partes lo dice y explica qué se está dejando sin declarar", async () => {
    render(<FundingParties applicationId="app-1" />);
    await waitFor(() =>
      expect(screen.getByText(/todavía no se ha declarado con quién/i)).toBeDefined(),
    );
    expect(screen.queryByTestId(/^parte-/)).toBeNull();
  });
});

describe("FundingParties — se declara con quién", () => {
  it("sumar una parte manda la organización y el papel", async () => {
    render(<FundingParties applicationId="app-1" />);
    await waitFor(() => expect(directorio).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /sumar parte/i }));
    elegir(screen.getByLabelText(/organización/i), "org-2");
    elegir(screen.getByLabelText(/papel en esta postulación/i), "financiador");
    fireEvent.click(screen.getByRole("button", { name: /^sumar a la postulación$/i }));

    await waitFor(() => expect(sumar).toHaveBeenCalledWith("app-1", "org-2", "financiador"));
  });

  it("ofrece los cuatro papeles del requisito y ninguno de otro módulo", async () => {
    render(<FundingParties applicationId="app-1" />);
    await waitFor(() => expect(directorio).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /sumar parte/i }));

    const papeles = within(screen.getByLabelText(/papel en esta postulación/i))
      .getAllByRole("option")
      .map((o) => o.textContent?.toLowerCase() ?? "");
    expect(papeles).toEqual(["beneficiario", "asesor", "operador", "financiador"]);
    // M05 tiene «coejecutora», «beneficiaria» y «colaboradora» para otra tabla.
    // Colarlas aquí daría un 400 del CHECK de 0018 y, peor, haría creer que son
    // el mismo vocabulario.
    expect(papeles.join(" ")).not.toMatch(/coejecutora|beneficiaria|colaboradora/);
  });

  it("no deja repetir una combinación que el API aceptaría sin escribir nada", async () => {
    // `ON CONFLICT DO NOTHING` devuelve 201 y no inserta. Anunciar «parte
    // añadida» ahí es decir que se hizo algo que no se hizo.
    listar.mockResolvedValue([parte({ organizationId: "org-1", role: "beneficiario" })] as never);
    render(<FundingParties applicationId="app-1" />);
    await screen.findByTestId("parte-org-1-beneficiario");

    fireEvent.click(screen.getByRole("button", { name: /sumar parte/i }));
    elegir(screen.getByLabelText(/organización/i), "org-1");
    elegir(screen.getByLabelText(/papel en esta postulación/i), "beneficiario");

    const boton = screen.getByRole("button", {
      name: /^sumar a la postulación$/i,
    }) as HTMLButtonElement;
    expect(boton.disabled, "deja repetir una parte que ya existe").toBe(true);
    expect(screen.getByText(/ya consta como/i)).toBeDefined();
  });

  it("y la MISMA organización con otro papel sí se puede sumar — el otro lado", async () => {
    listar.mockResolvedValue([parte({ organizationId: "org-1", role: "beneficiario" })] as never);
    render(<FundingParties applicationId="app-1" />);
    await screen.findByTestId("parte-org-1-beneficiario");

    fireEvent.click(screen.getByRole("button", { name: /sumar parte/i }));
    elegir(screen.getByLabelText(/organización/i), "org-1");
    elegir(screen.getByLabelText(/papel en esta postulación/i), "financiador");

    const boton = screen.getByRole("button", {
      name: /^sumar a la postulación$/i,
    }) as HTMLButtonElement;
    expect(boton.disabled).toBe(false);
    fireEvent.click(boton);
    await waitFor(() => expect(sumar).toHaveBeenCalledWith("app-1", "org-1", "financiador"));
  });

  it("quitar una parte dice CUÁL papel se quita, no sólo qué organización", async () => {
    // Sin el papel se borrarían de golpe los dos papeles de la misma
    // organización: la clave de 0018 son los tres campos.
    listar.mockResolvedValue([
      parte({ organizationId: "org-2", organizationName: "Universidad del Ñuble", role: "asesor" }),
      parte({
        organizationId: "org-2",
        organizationName: "Universidad del Ñuble",
        role: "financiador",
      }),
    ] as never);
    render(<FundingParties applicationId="app-1" />);

    const fila = await screen.findByTestId("parte-org-2-financiador");
    fireEvent.click(within(fila).getByRole("button", { name: /quitar/i }));

    await waitFor(() => expect(quitar).toHaveBeenCalledWith("app-1", "org-2", "financiador"));
    expect(quitar).not.toHaveBeenCalledWith("app-1", "org-2", "asesor");
  });

  it("cuando el API rechaza el alta lo dice con su motivo", async () => {
    sumar.mockRejectedValue(new Error("Papel inválido. Válidos: beneficiario, asesor…"));
    render(<FundingParties applicationId="app-1" />);
    await waitFor(() => expect(directorio).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /sumar parte/i }));
    elegir(screen.getByLabelText(/organización/i), "org-2");
    fireEvent.click(screen.getByRole("button", { name: /^sumar a la postulación$/i }));

    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("Papel inválido");
  });

  it("sin organización elegida no se puede sumar nada", async () => {
    render(<FundingParties applicationId="app-1" />);
    await waitFor(() => expect(directorio).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /sumar parte/i }));

    const boton = screen.getByRole("button", {
      name: /^sumar a la postulación$/i,
    }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    elegir(screen.getByLabelText(/organización/i), "org-2");
    expect(boton.disabled).toBe(false);
  });
});

describe("#223 — obligatorio al sumar una parte", () => {
  it("la organización sí, con la leyenda; el papel no tiene opción vacía y no se marca", async () => {
    listar.mockResolvedValue([] as never);
    render(<FundingParties applicationId="app-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Sumar parte" }));
    const org = screen.getByLabelText("Organización");
    esperaObligatorio(org);
    esperaOpcional(screen.getByLabelText("Papel en esta postulación"));
    expect(leyendaEn(org.closest("form")!)).not.toBeNull();
  });
});
