/**
 * Lo que se prueba aquí es lo mismo de siempre: que la pantalla no ofrezca lo
 * que el API va a rechazar. En M08 la regla que importa es que agrupar una
 * brecha es decisión de quien la registró, no de quien agrupa.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { TrainingGaps } from "./TrainingGaps";
import { esperaObligatorio, leyendaEn } from "@/__tests__/obligatorio";
import {
  listGaps,
  createGap,
  listClusters,
  addToCluster,
  listClusterMembers,
  removeFromCluster,
  shareGap,
  withdrawGap,
  createCluster,
} from "@/services/training";
import { MIN_TITULO_BRECHA, MIN_TITULO_GRUPO } from "@vt/contracts";
import { axe, toHaveNoViolations } from "jest-axe";

expect.extend(toHaveNoViolations);

vi.mock("@/services/training", () => ({
  listGaps: vi.fn(),
  createGap: vi.fn(),
  listClusters: vi.fn(),
  createCluster: vi.fn(),
  addToCluster: vi.fn(),
  listClusterMembers: vi.fn(),
  removeFromCluster: vi.fn(),
  shareGap: vi.fn(),
  withdrawGap: vi.fn(),
}));

const brechas = vi.mocked(listGaps);
const crear = vi.mocked(createGap);
const grupos = vi.mocked(listClusters);
const agrupar = vi.mocked(addToCluster);
const miembros = vi.mocked(listClusterMembers);
const sacar = vi.mocked(removeFromCluster);
const compartir = vi.mocked(shareGap);
const retirar = vi.mocked(withdrawGap);

const MI_ORG = "org-A";

const gap = (over: Record<string, unknown> = {}) => ({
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
  ...over,
});

const cluster = (over: Record<string, unknown> = {}) => ({
  id: "c-1",
  organizationId: MI_ORG,
  title: "Cadena de frío en Ñuble",
  rationale: null,
  members: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  ...over,
});

beforeEach(() => {
  brechas.mockReset();
  crear.mockReset();
  grupos.mockReset();
  agrupar.mockReset();
  miembros.mockReset();
  sacar.mockReset();
  compartir.mockReset();
  retirar.mockReset();
  grupos.mockResolvedValue([cluster() as never]);
  agrupar.mockResolvedValue({} as never);
  miembros.mockResolvedValue([]);
  sacar.mockResolvedValue({} as never);
  crear.mockResolvedValue(gap() as never);
  compartir.mockResolvedValue(gap() as never);
  retirar.mockResolvedValue({
    ...gap({ visibility: "institucional", clusterable: false }),
    groupingsUndone: 0,
  } as never);
});

describe("TrainingGaps", () => {
  it("una brecha sin compartir no ofrece agruparla, y dice qué falta", async () => {
    // El API responde 400 explicando que hay que compartirla; enseñarlo aquí
    // evita que alguien lo descubra a base de errores.
    brechas.mockResolvedValue({ brechas: [
      gap({ visibility: "institucional", clusterable: false }) as never,
    ], total: 1 });
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    expect(within(fila).queryByRole("button", { name: /agrupar/i })).toBeNull();
    expect(within(fila).getByText(/sin compartir/i)).toBeDefined();
  });

  it("y la compartida sí lo ofrece", async () => {
    // El lado que debe pasar: sin él, lo anterior se cumpliría no ofreciendo
    // agrupar nunca.
    brechas.mockResolvedValue({ brechas: [gap() as never], total: 1 });
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    expect(within(fila).getByRole("button", { name: /agrupar/i })).toBeDefined();
  });

  it("agrupar manda la brecha al grupo elegido", async () => {
    brechas.mockResolvedValue({ brechas: [gap() as never], total: 1 });
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    fireEvent.click(within(fila).getByRole("button", { name: /agrupar/i }));

    await waitFor(() => expect(agrupar).toHaveBeenCalledWith("c-1", "g-1"));
  });

  it("sin ningún grupo todavía, agrupar no se ofrece", async () => {
    // No hay a dónde: ofrecer el botón para que no haga nada es peor que no
    // ofrecerlo.
    brechas.mockResolvedValue({ brechas: [gap() as never], total: 1 });
    grupos.mockResolvedValue([]);
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    expect(within(fila).queryByRole("button", { name: /agrupar/i })).toBeNull();
  });

  it("una brecha ajena dice de quién es", async () => {
    brechas.mockResolvedValue({ brechas: [
      gap({
        id: "ajena",
        organizationId: "org-Z",
        organizationName: "Agrícola Las Vegas Ltda.",
      }) as never,
    ], total: 1 });
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-ajena");
    expect(within(fila).getByText(/Agrícola Las Vegas/)).toBeDefined();
  });

  it("dice a cuántas personas afecta y de qué ámbito es", async () => {
    brechas.mockResolvedValue({ brechas: [gap() as never], total: 1 });
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    expect(within(fila).getByText(/Agroindustria/)).toBeDefined();
    expect(within(fila).getByText(/12 personas/)).toBeDefined();
  });

  it("sin brechas lo explica", async () => {
    brechas.mockResolvedValue({ brechas: [], total: 0 });
    render(<TrainingGaps organizationId={MI_ORG} />);
    await waitFor(() => expect(screen.getByText(/No hay brechas/i)).toBeDefined());
  });

  it("cuando el API falla lo dice", async () => {
    brechas.mockImplementation(() => Promise.reject(new Error("No se pudo cargar.")));
    render(<TrainingGaps organizationId={MI_ORG} />);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("No se pudo cargar.");
  });
  // ---------------------------------------------------------------- defecto 3
  it("una brecha propia sin compartir ofrece marcarla como del ecosistema", async () => {
    // La pantalla lo ordenaba —«hay que marcarla como del ecosistema»— y no
    // existía ni el botón ni el endpoint. Decir qué hacer sin poder hacerlo es
    // peor que callarse.
    brechas.mockResolvedValue({ brechas: [
      gap({ visibility: "institucional", clusterable: false }) as never,
    ], total: 1 });
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    fireEvent.click(within(fila).getByRole("button", { name: /ecosistema/i }));
    await waitFor(() => expect(compartir).toHaveBeenCalledWith("g-1"));
  });

  // ---------------------------------------------------------------- defecto 2
  it("pero no si la brecha habla de OTRA organización", async () => {
    // El API la rechaza y la base también: ofrecer el botón sería enseñar un
    // camino que no existe, y encima uno que delata a un tercero.
    brechas.mockResolvedValue({ brechas: [
      gap({
        visibility: "institucional",
        clusterable: false,
        scopeType: "empresa",
        scopeLabel: null,
        scopeOrganizationId: "org-Z",
      }) as never,
    ], total: 1 });
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    expect(within(fila).queryByRole("button", { name: /ecosistema/i })).toBeNull();
    expect(within(fila).getByText(/habla de otra organización/i)).toBeDefined();
  });

  it("y la de la propia empresa sí se puede compartir", async () => {
    // El lado que debe pasar: sin él, lo anterior se cumpliría no ofreciendo
    // compartir ninguna brecha de ámbito empresa.
    brechas.mockResolvedValue({ brechas: [
      gap({
        visibility: "institucional",
        clusterable: false,
        scopeType: "empresa",
        scopeLabel: null,
        scopeOrganizationId: MI_ORG,
      }) as never,
    ], total: 1 });
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    expect(within(fila).getByRole("button", { name: /ecosistema/i })).toBeDefined();
  });

  // ---------------------------------------------------------------- defecto 6
  it("una sola persona se dice en singular", async () => {
    // Decía «1 personas» en todas las brechas, porque además nunca se podía
    // poner otro número.
    brechas.mockResolvedValue({ brechas: [gap({ headcount: 1 }) as never], total: 1 });
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    expect(within(fila).getByText(/1 persona(?!s)/)).toBeDefined();
  });

  it("registrar una brecha manda a cuántas personas afecta", async () => {
    // Antes el formulario no lo preguntaba y el API ponía 1 por defecto: todas
    // las brechas afectaban a una persona.
    brechas.mockResolvedValue({ brechas: [], total: 0 });
    render(<TrainingGaps organizationId={MI_ORG} />);
    await waitFor(() => expect(screen.getByText(/No hay brechas/i)).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: /\+ Nueva brecha/i }));

    // Los rótulos cambiaron con el bloque de alta del 15-09-2026: el título del
    // bloque es «Nueva brecha formativa» y los campos dicen lo que piden. Antes
    // el primer campo se llamaba «Nueva brecha», o sea el nombre del formulario
    // pegado al nombre del campo, y `getByLabelText(/nueva brecha/i)` casaba con
    // la sección entera.
    fireEvent.change(screen.getByLabelText(/qué no se sabe hacer/i), {
      target: { value: "Trazabilidad" },
    });
    fireEvent.change(screen.getByLabelText(/qué sector/i), {
      target: { value: "Agroindustria" },
    });
    fireEvent.change(screen.getByLabelText(/cuántas personas/i), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: /registrar brecha/i }));

    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith(expect.objectContaining({ headcount: 12 })),
    );
  });

  // ---------------------------------------------------------------- defecto 4
  it("el grupo elegido enseña lo que contiene y deja sacar una brecha", async () => {
    // Devolvía un número de miembros y nada más: agrupar mal no tenía vuelta
    // atrás aunque la base concediera el DELETE para eso.
    brechas.mockResolvedValue({ brechas: [gap() as never], total: 1 });
    miembros.mockResolvedValue([
      gap({ id: "m-1", title: "Cadena de frío en packing" }) as never,
    ]);
    render(<TrainingGaps organizationId={MI_ORG} />);

    const miembro = await screen.findByTestId("member-m-1");
    expect(within(miembro).getByText(/Cadena de frío en packing/)).toBeDefined();

    fireEvent.click(within(miembro).getByRole("button", { name: /sacar/i }));
    await waitFor(() => expect(sacar).toHaveBeenCalledWith("c-1", "m-1"));
  });

  // -------------------------------------------------------------- retirar
  it("una brecha propia y compartida ofrece retirarla del ecosistema", async () => {
    // Compartir existía y retirar no: una decisión que sólo se puede tomar en un
    // sentido no es una decisión.
    brechas.mockResolvedValue({ brechas: [gap() as never], total: 1 });
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    fireEvent.click(within(fila).getByRole("button", { name: /retirar del ecosistema/i }));
    await waitFor(() => expect(retirar).toHaveBeenCalledWith("g-1"));
  });

  it("y dice CUÁNTAS agrupaciones ajenas deshizo, sin decir de quién eran", async () => {
    // Es la mitad que hace legítimo el botón: sin el aviso, retirar borraría en
    // silencio los grupos que otras organizaciones armaron con esa brecha. De
    // quién eran no se cuenta —esos grupos son suyos— y la pantalla ni los ve.
    brechas.mockResolvedValue({ brechas: [gap() as never], total: 1 });
    retirar.mockResolvedValue({
      ...gap({ visibility: "institucional", clusterable: false }),
      groupingsUndone: 2,
    } as never);
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    fireEvent.click(within(fila).getByRole("button", { name: /retirar del ecosistema/i }));

    // Se busca por el texto y no por el rol: mientras la lista recarga hay otro
    // `role="status"` («Cargando…») y, con la máquina cargada, llegaba antes.
    const aviso = await screen.findByText(/2 agrupaciones/i);
    expect(aviso.getAttribute("role")).toBe("status");
    // El lado que no debe pasar: ni un nombre ni un id de las que agruparon.
    expect(aviso.textContent).not.toMatch(/Agrícola|org-|c-1/);
  });

  it("y cuando no había ninguna, también lo dice", async () => {
    // El lado que debe pasar en el otro sentido: sin él, «2 agrupaciones» se
    // cumpliría inventando siempre un número.
    brechas.mockResolvedValue({ brechas: [gap() as never], total: 1 });
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    fireEvent.click(within(fila).getByRole("button", { name: /retirar del ecosistema/i }));

    // Por el texto y no por el rol, igual que arriba: «Cargando…» también es
    // un `role="status"` y, con la máquina cargada, llegaba antes (puerta del
    // 13-10 sobre `8cf3a7ce`).
    const aviso = await screen.findByText(/no estaba en ningún grupo/i);
    expect(aviso.getAttribute("role")).toBe("status");
  });

  it("la brecha compartida por OTRA no ofrece retirarla", async () => {
    // Se ve —está en el ecosistema— y el API responde 404: ofrecer el botón
    // sería enseñar un camino que no existe.
    brechas.mockResolvedValue({ brechas: [
      gap({ id: "ajena", organizationId: "org-Z", organizationName: "Agrícola" }) as never,
    ], total: 1 });
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-ajena");
    expect(within(fila).queryByRole("button", { name: /retirar/i })).toBeNull();
  });

  it("y la propia que nunca se compartió tampoco: no hay nada que retirar", async () => {
    brechas.mockResolvedValue({ brechas: [
      gap({ visibility: "institucional", clusterable: false }) as never,
    ], total: 1 });
    render(<TrainingGaps organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("gap-g-1");
    expect(within(fila).queryByRole("button", { name: /retirar/i })).toBeNull();
  });

  it("un grupo vacío lo dice, en vez de no enseñar nada", async () => {
    brechas.mockResolvedValue({ brechas: [gap() as never], total: 1 });
    miembros.mockResolvedValue([]);
    render(<TrainingGaps organizationId={MI_ORG} />);
    await waitFor(() => expect(screen.getByText(/todavía no tiene brechas/i)).toBeDefined());
  });
});

describe("#223 — obligatorio en el alta de brecha", () => {
  it("título, etiqueta del ámbito y personas afectadas sí; con la leyenda", async () => {
    brechas.mockResolvedValue({ brechas: [], total: 0 });
    render(<TrainingGaps organizationId={MI_ORG} />);
    fireEvent.click(await screen.findByRole("button", { name: /\+ Nueva brecha/i }));
    fireEvent.click(screen.getByRole("button", { name: /\+ Nuevo grupo/i }));
    const titulo = await screen.findByLabelText("Qué no se sabe hacer");
    esperaObligatorio(titulo);
    // training.service: «Una brecha de sector se identifica con una etiqueta».
    esperaObligatorio(screen.getByLabelText("Qué sector"));
    // Vacío llega como 0 y el API responde «un entero de 1 en adelante».
    esperaObligatorio(screen.getByLabelText("A cuántas personas afecta"));
    expect(leyendaEn(titulo.closest("section")!)).not.toBeNull();
    esperaObligatorio(screen.getByLabelText("Nombre del grupo"));
  });
});

describe("#274 — los mínimos de título son los del API", () => {
  const rellenarElResto = () => {
    fireEvent.change(screen.getByLabelText("Qué sector"), { target: { value: "Agroindustria" } });
    fireEvent.change(screen.getByLabelText("A cuántas personas afecta"), {
      target: { value: "4" },
    });
  };

  it("brecha: lo anuncia y no deja registrar por debajo; en el mínimo, sí", async () => {
    brechas.mockResolvedValue({ brechas: [], total: 0 });
    render(<TrainingGaps organizationId={MI_ORG} />);
    fireEvent.click(await screen.findByRole("button", { name: /\+ Nueva brecha/i }));
    const titulo = await screen.findByLabelText("Qué no se sabe hacer");
    rellenarElResto();
    const registrar = screen.getByRole("button", { name: "Registrar brecha" }) as HTMLButtonElement;

    fireEvent.change(titulo, { target: { value: "x".repeat(MIN_TITULO_BRECHA - 1) } });
    expect(registrar.disabled).toBe(true);
    expect(document.getElementById("gap-registrar-motivo")!.textContent).toContain(
      `al menos ${MIN_TITULO_BRECHA} caracteres`,
    );

    fireEvent.change(titulo, { target: { value: "x".repeat(MIN_TITULO_BRECHA) } });
    expect(registrar.disabled).toBe(false);
  });

  it("brecha: si el envío llega igual por debajo, dice qué hacer y no viaja", async () => {
    brechas.mockResolvedValue({ brechas: [], total: 0 });
    render(<TrainingGaps organizationId={MI_ORG} />);
    fireEvent.click(await screen.findByRole("button", { name: /\+ Nueva brecha/i }));
    const titulo = await screen.findByLabelText("Qué no se sabe hacer");
    rellenarElResto();
    fireEvent.change(titulo, { target: { value: "x".repeat(MIN_TITULO_BRECHA - 1) } });
    fireEvent.submit(titulo.closest("form")!);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain(`al menos ${MIN_TITULO_BRECHA} caracteres`);
    expect(crear).not.toHaveBeenCalled();
  });

  it("grupo: lo anuncia y no deja crear por debajo; en el mínimo, sí; y el envío forzado no viaja", async () => {
    vi.mocked(createCluster).mockClear();
    brechas.mockResolvedValue({ brechas: [], total: 0 });
    render(<TrainingGaps organizationId={MI_ORG} />);
    fireEvent.click(await screen.findByRole("button", { name: /\+ Nuevo grupo/i }));
    const nombre = await screen.findByLabelText("Nombre del grupo");
    const crearGrupo = screen.getByRole("button", { name: "Crear grupo" }) as HTMLButtonElement;

    fireEvent.change(nombre, { target: { value: "x".repeat(MIN_TITULO_GRUPO - 1) } });
    expect(crearGrupo.disabled).toBe(true);
    expect(document.getElementById("grupo-crear-motivo")!.textContent).toContain(
      `al menos ${MIN_TITULO_GRUPO} caracteres`,
    );
    fireEvent.submit(nombre.closest("form")!);
    expect((await screen.findByRole("alert")).textContent).toContain(
      `al menos ${MIN_TITULO_GRUPO} caracteres`,
    );
    expect(vi.mocked(createCluster)).not.toHaveBeenCalled();

    fireEvent.change(nombre, { target: { value: "x".repeat(MIN_TITULO_GRUPO) } });
    expect(crearGrupo.disabled).toBe(false);
  });

  it("pasa axe con los dos altas por debajo del mínimo", async () => {
    brechas.mockResolvedValue({ brechas: [], total: 0 });
    const { container } = render(<TrainingGaps organizationId={MI_ORG} />);
    fireEvent.click(await screen.findByRole("button", { name: /\+ Nueva brecha/i }));
    fireEvent.click(screen.getByRole("button", { name: /\+ Nuevo grupo/i }));
    fireEvent.change(await screen.findByLabelText("Qué no se sabe hacer"), {
      target: { value: "x" },
    });
    fireEvent.change(screen.getByLabelText("Nombre del grupo"), { target: { value: "x" } });
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("#276 — la nota del mínimo se ata al campo, no sólo al botón", () => {
  it("brecha: el campo apunta a la nota mientras el título es corto", async () => {
    brechas.mockResolvedValue({ brechas: [], total: 0 });
    render(<TrainingGaps organizationId={MI_ORG} />);
    fireEvent.click(await screen.findByRole("button", { name: /\+ Nueva brecha/i }));
    const titulo = await screen.findByLabelText("Qué no se sabe hacer");

    fireEvent.change(titulo, { target: { value: "x".repeat(MIN_TITULO_BRECHA - 1) } });
    expect(titulo.getAttribute("aria-describedby")).toBe("gap-registrar-motivo");
    expect(document.getElementById(titulo.getAttribute("aria-describedby")!)!.textContent).toMatch(
      /al menos \d+\s+caracteres/,
    );

    fireEvent.change(titulo, { target: { value: "x".repeat(MIN_TITULO_BRECHA) } });
    expect(titulo.getAttribute("aria-describedby")).toBeNull();
  });

  it("grupo: el campo apunta a la nota mientras el nombre es corto", async () => {
    brechas.mockResolvedValue({ brechas: [], total: 0 });
    render(<TrainingGaps organizationId={MI_ORG} />);
    fireEvent.click(await screen.findByRole("button", { name: /\+ Nuevo grupo/i }));
    const nombre = await screen.findByLabelText("Nombre del grupo");

    fireEvent.change(nombre, { target: { value: "x".repeat(MIN_TITULO_GRUPO - 1) } });
    expect(nombre.getAttribute("aria-describedby")).toBe("grupo-crear-motivo");
    expect(document.getElementById(nombre.getAttribute("aria-describedby")!)!.textContent).toMatch(
      /al menos \d+\s+caracteres/,
    );

    fireEvent.change(nombre, { target: { value: "x".repeat(MIN_TITULO_GRUPO) } });
    expect(nombre.getAttribute("aria-describedby")).toBeNull();
  });
});
