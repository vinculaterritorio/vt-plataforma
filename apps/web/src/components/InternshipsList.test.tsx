/**
 * Lo que se prueba aquí es que la pantalla no ofrezca lo que el API va a
 * rechazar. Descubrir una regla a base de errores es una forma mala de
 * aprenderla, y en M07 las reglas son sobre quién decide sobre quién.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { InternshipsList } from "./InternshipsList";
import { esperaObligatorio, leyendaEn } from "@/__tests__/obligatorio";
import { listOpportunities, listApplications, apply, withdrawApplication } from "@/services/internships";
import { canApplyToInternships } from "@/services/roles";

expect.extend(toHaveNoViolations);

vi.mock("@/services/internships", () => ({
  listOpportunities: vi.fn(),
  createOpportunity: vi.fn(),
  publishOpportunity: vi.fn(),
  listApplications: vi.fn(),
  apply: vi.fn(),
  withdrawApplication: vi.fn(),
  selectApplication: vi.fn(),
  discardApplication: vi.fn(),
  createAssignment: vi.fn(),
  listAssignments: vi.fn(),
}));

const oportunidades = vi.mocked(listOpportunities);
const postulaciones = vi.mocked(listApplications);
const postular = vi.mocked(apply);
const retirar = vi.mocked(withdrawApplication);

const MI_ORG = "org-A";

const op = (over: Record<string, unknown> = {}) => ({
  id: "op-1",
  organizationId: MI_ORG,
  organizationName: "Universidad Adventista de Chile",
  kind: "practica",
  title: "Práctica en packing",
  description: null,
  vacancies: 1,
  startsOn: null,
  endsOn: null,
  applicationsCloseOn: "2099-12-31",
  subjectType: null,
  subjectId: null,
  status: "publicada",
  ...over,
});

const post = (over: Record<string, unknown> = {}) => ({
  id: "ap-1",
  opportunityId: "op-1",
  applicantName: "Ana Soto",
  applicantOrganizationName: "Universidad del Biobío",
  motivation: "Quiere trabajar en cadena de frío.",
  status: "postulada",
  selectedAt: null,
  rejectedReason: null,
  createdAt: "2026-09-01T00:00:00.000Z",
  ...over,
});

beforeEach(() => {
  oportunidades.mockReset();
  postulaciones.mockReset();
  postulaciones.mockResolvedValue([]);
  postular.mockReset();
  retirar.mockReset();
});

describe("InternshipsList", () => {
  it("la oportunidad de otra institución dice de quién es y no ofrece gobernarla", async () => {
    // En BORRADOR a proposito. Con la ajena ya publicada este test pasaba solo
    // porque `status === borrador` bloqueaba el boton, y el gate `esMia` nunca
    // se evaluaba: verde por la razon equivocada. Hoy la politica no deja ver
    // un borrador ajeno, pero la pantalla no debe depender de eso.
    oportunidades.mockResolvedValue({ oportunidades: [
      op({
        id: "ajena",
        organizationId: "org-Z",
        organizationName: "Agrícola Las Vegas Ltda.",
        status: "borrador",
        applicationsCloseOn: null,
      }) as never,
    ], total: 1 });
    render(<InternshipsList organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("op-ajena");
    expect(within(fila).getByText(/Agrícola Las Vegas/)).toBeDefined();
    expect(
      within(fila).queryByRole("button", { name: /publicar/i }),
      "el API responde 404; no se ofrece el boton",
    ).toBeNull();
  });

  it("y la propia sí ofrece publicarla cuando es borrador", async () => {
    // El lado que debe pasar: sin él, lo anterior se cumpliría no ofreciendo
    // nunca publicar.
    oportunidades.mockResolvedValue({ oportunidades: [
      op({ status: "borrador", applicationsCloseOn: null }) as never,
    ], total: 1 });
    render(<InternshipsList organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("op-op-1");
    expect(within(fila).getByRole("button", { name: /publicar/i })).toBeDefined();
  });

  it("una oportunidad con el plazo vencido se ve cerrada y no ofrece postular", async () => {
    // Aceptar tarde crea una expectativa que nadie va a cumplir; ofrecerlo y
    // luego rechazarlo es la peor de las dos opciones.
    oportunidades.mockResolvedValue({ oportunidades: [
      op({ id: "vieja", organizationId: "org-Z", applicationsCloseOn: "2020-01-01" }) as never,
    ], total: 1 });
    render(<InternshipsList organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("op-vieja");
    expect(within(fila).getByText(/plazo cerrado/i)).toBeDefined();
    expect(within(fila).queryByRole("button", { name: /postular/i })).toBeNull();
  });

  it("el plazo se pinta como el día guardado, también al oeste de UTC (#285)", async () => {
    // El API manda `applicationsCloseOn: "2020-01-01"` desde #285; `new Date`
    // lo pintaba «31-12-2019» en Chile. El huso se fija para no depender de la máquina.
    const antes = process.env.TZ;
    process.env.TZ = "America/Santiago";
    try {
      oportunidades.mockResolvedValue({ oportunidades: [
        op({ id: "vieja", organizationId: "org-Z", applicationsCloseOn: "2020-01-01" }) as never,
      ], total: 1 });
      render(<InternshipsList organizationId={MI_ORG} />);
      const fila = await screen.findByTestId("op-vieja");
      expect(fila.textContent).toContain("cerró el 01-01-2020");
    } finally {
      if (antes === undefined) delete process.env.TZ;
      else process.env.TZ = antes;
    }
  });

  it("seleccionar sólo se ofrece a quien publicó (RF-006)", async () => {
    // Quien acompaña a la postulante la VE —eso es RF-009— y no elige por la
    // empresa. Ofrecer el botón enseñaría lo contrario.
    oportunidades.mockResolvedValue({ oportunidades: [
      op({ id: "ajena", organizationId: "org-Z" }) as never,
    ], total: 1 });
    postulaciones.mockResolvedValue([post({ opportunityId: "ajena" }) as never]);
    render(<InternshipsList organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("op-ajena");
    await waitFor(() => expect(within(fila).getByText(/Ana Soto/)).toBeDefined());
    expect(within(fila).queryByRole("button", { name: /seleccionar/i })).toBeNull();
  });

  it("y sí a quien publicó", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [op() as never], total: 1 });
    postulaciones.mockResolvedValue([post() as never]);
    render(<InternshipsList organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("op-op-1");
    await waitFor(() =>
      expect(within(fila).getByRole("button", { name: /seleccionar/i })).toBeDefined(),
    );
  });

  it("una postulación descartada muestra su motivo", async () => {
    // Sin él, quien postuló no sabe qué mejorar.
    oportunidades.mockResolvedValue({ oportunidades: [op() as never], total: 1 });
    postulaciones.mockResolvedValue([
      post({ status: "descartada", rejectedReason: "Sin cursos de refrigeración aprobados." }) as never,
    ]);
    render(<InternshipsList organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("op-op-1");
    await waitFor(() =>
      expect(within(fila).getByText(/Sin cursos de refrigeración/)).toBeDefined(),
    );
  });

  it("dice de qué institución viene quien postula", async () => {
    // Una práctica multiinstitucional sin eso no se puede coordinar.
    oportunidades.mockResolvedValue({ oportunidades: [op() as never], total: 1 });
    postulaciones.mockResolvedValue([post() as never]);
    render(<InternshipsList organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("op-op-1");
    await waitFor(() => expect(within(fila).getByText(/Universidad del Biobío/)).toBeDefined());
  });

  it("#314 g2: sin nombre (quien publica, antes de seleccionar) lo dice en texto, no empieza en «·»", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [op() as never], total: 1 });
    postulaciones.mockResolvedValue([post({ applicantName: null, motivation: null }) as never]);
    render(<InternshipsList organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("op-op-1");
    const linea = await within(fila).findByText(/El nombre se muestra al seleccionar/);
    expect(linea.textContent).toMatch(/^El nombre se muestra al seleccionar · Universidad del Biobío/);
    expect(within(fila).queryByText(/^\s*·/)).toBeNull();
  });

  it("y con nombre (la postulante, o ya seleccionada) lo muestra", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [op() as never], total: 1 });
    postulaciones.mockResolvedValue([post() as never]);
    render(<InternshipsList organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("op-op-1");
    await waitFor(() => expect(within(fila).getByText(/Ana Soto · Universidad del Biobío/)).toBeDefined());
    expect(within(fila).queryByText(/El nombre se muestra al seleccionar/)).toBeNull();
  });

  it("sin oportunidades lo explica", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [], total: 0 });
    render(<InternshipsList organizationId={MI_ORG} />);
    await waitFor(() => expect(screen.getByText(/No hay oportunidades/i)).toBeDefined());
  });

  it("cuando el API falla lo dice", async () => {
    oportunidades.mockImplementation(() => Promise.reject(new Error("No se pudo cargar.")));
    render(<InternshipsList organizationId={MI_ORG} />);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("No se pudo cargar.");
  });
});

/**
 * Las postulaciones que no se pudieron leer, por sus dos lados.
 *
 * El primero es el que faltaba: hasta el 08-09-2026, si fallaba la consulta de
 * postulaciones de una oportunidad se guardaba un array VACÍO y esa oportunidad
 * se veía exactamente igual que una a la que no postuló nadie. Quien la publicó
 * podía cerrarla creyendo que no interesó.
 */
describe("InternshipsList — las postulaciones no se callan al fallar", () => {
  it("si no se pudieron leer, LO DICE en esa oportunidad", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [op() as never], total: 1 });
    postulaciones.mockRejectedValue(new Error("se cayó la red"));
    render(<InternshipsList organizationId={MI_ORG} />);

    expect(
      await screen.findByTestId("post-fallo-op-1"),
      "un fallo al leer postulaciones se veía como «no postuló nadie»",
    ).toBeDefined();
  });

  it("y si de verdad no postuló nadie, NO dice nada", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [op() as never], total: 1 });
    postulaciones.mockResolvedValue([]);
    render(<InternshipsList organizationId={MI_ORG} />);

    await screen.findByText(/Práctica en packing/i);
    expect(
      screen.queryByTestId("post-fallo-op-1"),
      "avisa de un fallo que no hubo",
    ).toBeNull();
  });
});

describe("#223 — obligatorio en el alta de oportunidad", () => {
  it("el nombre sí (internship.service «La oportunidad necesita un título»), con la leyenda", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [], total: 0 });
    render(<InternshipsList organizationId={MI_ORG} />);
    const nombre = await screen.findByLabelText("Nombre de la oportunidad");
    esperaObligatorio(nombre);
    expect(leyendaEn(nombre.closest("section")!)).not.toBeNull();
  });
});

/*
 * #314 g2 — «Postula la universidad» (decisión del dueño D-20.1). La pantalla
 * ofrece postular sólo a un gestor institucional de una universidad, sobre una
 * oportunidad publicada y abierta de OTRA organización; y dice, antes de
 * enviar, quién verá el nombre (Guardar ≠ publicar).
 */
describe("#314 g2 — postular y retirar (D-20.1)", () => {
  const ajenaPublicada = () =>
    op({ id: "ajena", organizationId: "org-Z", organizationName: "Agrícola Las Vegas Ltda." }) as never;

  it("la regla de la pantalla es la del API: sólo gestor institucional en una universidad", () => {
    expect(canApplyToInternships("gestor_institucional", "universidad")).toBe(true);
    expect(canApplyToInternships("representante_empresarial", "empresa")).toBe(false);
    expect(canApplyToInternships("gestor_regional", "operador")).toBe(false);
    expect(canApplyToInternships("gestor_regional", "estado")).toBe(false);
    expect(canApplyToInternships("representante_empresarial", "universidad")).toBe(false);
    expect(canApplyToInternships("gestor_institucional", undefined)).toBe(false);
  });

  it("sin permiso (una empresa) no se ofrece postular", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [ajenaPublicada()], total: 1 });
    render(<InternshipsList organizationId={MI_ORG} />);
    const fila = await screen.findByTestId("op-ajena");
    expect(within(fila).queryByRole("button", { name: /postular/i })).toBeNull();
  });

  it("a la propia oportunidad tampoco, aunque se pueda postular", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [op() as never], total: 1 });
    render(<InternshipsList organizationId={MI_ORG} puedePostular />);
    const fila = await screen.findByTestId("op-op-1");
    expect(within(fila).queryByRole("button", { name: /postular/i })).toBeNull();
  });

  it("la universidad postula por teclado: dice quién verá el nombre, exige el nombre y lo envía limpio", async () => {
    const user = userEvent.setup();
    oportunidades.mockResolvedValue({ oportunidades: [ajenaPublicada()], total: 1 });
    postular.mockResolvedValue([]);
    const { container } = render(<InternshipsList organizationId={MI_ORG} puedePostular />);
    const fila = await screen.findByTestId("op-ajena");

    const abrir = within(fila).getByRole("button", { name: "Postular a una persona estudiante" });
    abrir.focus();
    await user.keyboard("{Enter}");

    const formulario = within(fila).getByRole("form", { name: /Postular a Práctica en packing/ });
    expect(formulario.textContent).toMatch(/Agrícola Las Vegas Ltda\. verá que la postula tu universidad/);
    expect(formulario.textContent).toMatch(/sólo si la selecciona/);
    const enviar = within(formulario).getByRole("button", { name: "Enviar postulación" });
    expect((enviar as HTMLButtonElement).disabled, "sin nombre no se envía").toBe(true);

    const nombre = within(formulario).getByLabelText(/Nombre de la persona estudiante/);
    esperaObligatorio(nombre);
    expect(nombre.getAttribute("aria-describedby")).toContain("postular-ajena-quien-ve");
    await user.click(nombre);
    await user.keyboard("  Javiera Soto  ");
    await user.tab();
    await user.keyboard("Quiere hacer su tesis en frío.");
    expect(await axe(container)).toHaveNoViolations();

    await user.tab();
    expect(document.activeElement).toBe(enviar);
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(postular).toHaveBeenCalledWith("ajena", {
        applicantName: "Javiera Soto",
        motivation: "Quiere hacer su tesis en frío.",
      }),
    );
  });

  it("si el API rechaza, lo dice y deja el formulario para corregir", async () => {
    const user = userEvent.setup();
    oportunidades.mockResolvedValue({ oportunidades: [ajenaPublicada()], total: 1 });
    postular.mockRejectedValue(new Error("Tu universidad ya postuló a una persona con ese nombre a esta oportunidad."));
    render(<InternshipsList organizationId={MI_ORG} puedePostular />);
    const fila = await screen.findByTestId("op-ajena");
    await user.click(within(fila).getByRole("button", { name: "Postular a una persona estudiante" }));
    await user.type(within(fila).getByLabelText(/Nombre de la persona estudiante/), "Tomás Rivas");
    await user.click(within(fila).getByRole("button", { name: "Enviar postulación" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/ya postuló a una persona con ese nombre/);
    expect(within(fila).getByRole("form", { name: /Postular a/ })).toBeDefined();
  });

  it("retirar pide confirmación, dice que borra los datos y llama al API", async () => {
    const user = userEvent.setup();
    oportunidades.mockResolvedValue({ oportunidades: [ajenaPublicada()], total: 1 });
    postulaciones.mockResolvedValue([post({ opportunityId: "ajena", applicantName: "Javiera Soto" }) as never]);
    retirar.mockResolvedValue(post({ status: "retirada" }) as never);
    const { container } = render(<InternshipsList organizationId={MI_ORG} puedePostular />);
    const fila = await screen.findByTestId("op-ajena");
    await user.click(await within(fila).findByRole("button", { name: "Retirar" }));
    const grupo = within(fila).getByRole("group");
    expect(grupo.textContent).toMatch(/borra el nombre y la motivación.*no se\s+puede deshacer/s);
    expect(await axe(container)).toHaveNoViolations();
    expect(retirar).not.toHaveBeenCalled();
    await user.click(within(grupo).getByRole("button", { name: "Retirar y borrar sus datos" }));
    await waitFor(() => expect(retirar).toHaveBeenCalledWith("ap-1"));
  });

  it("una retirada no ofrece retirar y dice que sus datos se borraron", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [ajenaPublicada()], total: 1 });
    postulaciones.mockResolvedValue([
      post({ opportunityId: "ajena", applicantName: null, motivation: null, status: "retirada" }) as never,
    ]);
    render(<InternshipsList organizationId={MI_ORG} puedePostular />);
    const fila = await screen.findByTestId("op-ajena");
    await within(fila).findByText(/el nombre y la motivación se borraron/);
    expect(within(fila).queryByRole("button", { name: "Retirar" })).toBeNull();
  });
});
