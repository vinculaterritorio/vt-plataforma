/**
 * Lo que se prueba aquí es que la pantalla no ofrezca lo que el API va a
 * rechazar. Descubrir una regla a base de errores es una forma mala de
 * aprenderla, y en M07 las reglas son sobre quién decide sobre quién.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { InternshipsList } from "./InternshipsList";
import { esperaObligatorio, leyendaEn } from "@/__tests__/obligatorio";
import {
  listOpportunities,
  listApplications,
  listAssignments,
  listCheckpoints,
  createAssignment,
  createCheckpoint,
  closeAssignment,
} from "@/services/internships";

vi.mock("@/services/internships", () => ({
  listOpportunities: vi.fn(),
  createOpportunity: vi.fn(),
  publishOpportunity: vi.fn(),
  listApplications: vi.fn(),
  apply: vi.fn(),
  selectApplication: vi.fn(),
  discardApplication: vi.fn(),
  createAssignment: vi.fn(),
  listAssignments: vi.fn(),
  listCheckpoints: vi.fn(),
  createCheckpoint: vi.fn(),
  closeAssignment: vi.fn(),
}));

const oportunidades = vi.mocked(listOpportunities);
const postulaciones = vi.mocked(listApplications);
const asignaciones = vi.mocked(listAssignments);
const hitos = vi.mocked(listCheckpoints);
const asignar = vi.mocked(createAssignment);
const anotar = vi.mocked(createCheckpoint);
const cerrar = vi.mocked(closeAssignment);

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
  asignaciones.mockReset();
  hitos.mockReset();
  asignar.mockReset();
  anotar.mockReset();
  cerrar.mockReset();
  postulaciones.mockResolvedValue([]);
  asignaciones.mockResolvedValue([]);
  hitos.mockResolvedValue([]);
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

const asignacion = (over: Record<string, unknown> = {}) => ({
  id: "as-1",
  applicationId: "ap-1",
  applicantName: "Ana Soto",
  opportunityTitle: "Práctica en packing",
  startsOn: "2026-10-01",
  endsOn: null,
  status: "en_curso",
  closingNote: null,
  ...over,
});

describe("#425 — asignar, anotar hitos y cerrar", () => {
  it("asignar una postulación seleccionada crea la fila y la lista la muestra", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [op() as never], total: 1 });
    postulaciones.mockResolvedValue([post({ status: "seleccionada" }) as never]);
    asignar.mockResolvedValue(asignacion() as never);
    render(<InternshipsList organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("op-op-1");
    fireEvent.click(await within(fila).findByRole("button", { name: "Asignar" }));
    fireEvent.change(within(fila).getByLabelText("Desde cuándo"), {
      target: { value: "2026-10-01" },
    });
    fireEvent.click(within(fila).getByRole("button", { name: "Crear la asignación" }));

    expect(await screen.findByTestId("asig-as-1")).toBeDefined();
    expect(asignar).toHaveBeenCalledWith("ap-1", "2026-10-01", {
      endsOn: undefined,
      tutorMembershipId: undefined,
    });
    expect(screen.queryByRole("button", { name: /postular/i })).toBeNull();
  });

  it("un segundo hito no borra el primero", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [op() as never], total: 1 });
    asignaciones.mockResolvedValue([asignacion() as never]);
    hitos.mockResolvedValue([
      { id: "h-1", occurredOn: "2026-10-02", kind: "seguimiento", summary: "Llegó al packing.", score: null },
    ] as never);
    anotar.mockResolvedValue({
      id: "h-2",
      occurredOn: "2026-10-15",
      kind: "seguimiento",
      summary: "Entregó el informe de avance.",
      score: null,
    } as never);
    render(<InternshipsList organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("asig-as-1");
    expect(within(fila).getByText(/Llegó al packing/)).toBeDefined();
    fireEvent.click(within(fila).getByRole("button", { name: "Anotar hito" }));
    fireEvent.change(within(fila).getByLabelText("Fecha del hito"), {
      target: { value: "2026-10-15" },
    });
    fireEvent.change(within(fila).getByLabelText("Qué se observó"), {
      target: { value: "Entregó el informe de avance." },
    });
    fireEvent.click(within(fila).getByRole("button", { name: "Registrar hito" }));

    expect(await within(fila).findByText(/Entregó el informe de avance/)).toBeDefined();
    expect(within(fila).getByText(/Llegó al packing/)).toBeDefined();
  });

  it("cerrar deja la asignación cerrada y no ofrece volver a abrirla", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [op() as never], total: 1 });
    asignaciones.mockResolvedValue([asignacion() as never]);
    cerrar.mockResolvedValue(
      asignacion({
        status: "completada",
        closingNote: "Completó las horas y entregó el informe.",
      }) as never,
    );
    render(<InternshipsList organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("asig-as-1");
    fireEvent.click(within(fila).getByRole("button", { name: "Cerrar" }));
    fireEvent.change(within(fila).getByLabelText("Cómo terminó, en una nota"), {
      target: { value: "Completó las horas y entregó el informe." },
    });
    fireEvent.click(within(fila).getByRole("button", { name: "Revisar el cierre" }));
    expect(within(fila).getByText(/no se vuelve a abrir/i)).toBeDefined();
    fireEvent.click(within(fila).getByRole("button", { name: "Cerrar la asignación" }));

    expect(await within(fila).findByText(/Esta asignación está cerrada/)).toBeDefined();
    expect(within(fila).queryByRole("button", { name: "Cerrar" })).toBeNull();
    expect(within(fila).queryByRole("button", { name: "Cerrar la asignación" })).toBeNull();
  });

  // CONTRA de la integración (27-10). El POST de cierre devuelve `RETURNING *`
  // de internship_assignment: sin nombre ni oportunidad. La prueba de arriba
  // los simulaba en la respuesta, que es justo el caso donde no se ve.
  it("cerrar conserva el nombre y la oportunidad aunque la respuesta no los traiga", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [op() as never], total: 1 });
    asignaciones.mockResolvedValue([asignacion() as never]);
    cerrar.mockResolvedValue(
      asignacion({
        applicantName: null,
        opportunityTitle: null,
        status: "completada",
        closingNote: "Completó las horas y entregó el informe.",
      }) as never,
    );
    render(<InternshipsList organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("asig-as-1");
    fireEvent.click(within(fila).getByRole("button", { name: "Cerrar" }));
    fireEvent.change(within(fila).getByLabelText("Cómo terminó, en una nota"), {
      target: { value: "Completó las horas y entregó el informe." },
    });
    fireEvent.click(within(fila).getByRole("button", { name: "Revisar el cierre" }));
    fireEvent.click(within(fila).getByRole("button", { name: "Cerrar la asignación" }));

    expect(await within(fila).findByText(/Esta asignación está cerrada/)).toBeDefined();
    expect(within(fila).getByText(/Ana Soto/)).toBeDefined();
    expect(within(fila).getByText(/Práctica en packing/)).toBeDefined();
  });

  it("registrar un hito no convierte «no se pudieron leer los hitos» en una lista de uno", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [op() as never], total: 1 });
    asignaciones.mockResolvedValue([asignacion() as never]);
    const previo = { id: "h-1", occurredOn: "2026-10-02", kind: "seguimiento", summary: "Llegó al packing.", score: null };
    const nuevo = { id: "h-2", occurredOn: "2026-10-15", kind: "seguimiento", summary: "Entregó el informe de avance.", score: null };
    hitos.mockRejectedValueOnce(new Error("caído")).mockResolvedValue([previo, nuevo] as never);
    anotar.mockResolvedValue(nuevo as never);
    render(<InternshipsList organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("asig-as-1");
    expect(await within(fila).findByText(/No se pudieron leer los hitos/)).toBeDefined();
    fireEvent.click(within(fila).getByRole("button", { name: "Anotar hito" }));
    fireEvent.change(within(fila).getByLabelText("Fecha del hito"), { target: { value: "2026-10-15" } });
    fireEvent.change(within(fila).getByLabelText("Qué se observó"), {
      target: { value: "Entregó el informe de avance." },
    });
    fireEvent.click(within(fila).getByRole("button", { name: "Registrar hito" }));

    expect(await within(fila).findByText(/Entregó el informe de avance/)).toBeDefined();
    // El anterior también: se volvieron a leer, no se supuso que no había.
    expect(within(fila).getByText(/Llegó al packing/)).toBeDefined();
  });

  it("una nota que no es un entero del 1 al 7 no se envía: se dice", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [op() as never], total: 1 });
    asignaciones.mockResolvedValue([asignacion() as never]);
    render(<InternshipsList organizationId={MI_ORG} />);

    const fila = await screen.findByTestId("asig-as-1");
    fireEvent.click(within(fila).getByRole("button", { name: "Anotar hito" }));
    fireEvent.change(within(fila).getByLabelText("Fecha del hito"), { target: { value: "2026-10-15" } });
    fireEvent.change(within(fila).getByLabelText("Qué se observó"), {
      target: { value: "Entregó el informe de avance." },
    });
    fireEvent.change(within(fila).getByLabelText("Nota, si corresponde"), { target: { value: "5,8" } });
    fireEvent.click(within(fila).getByRole("button", { name: "Registrar hito" }));

    expect((await screen.findByRole("alert")).textContent).toContain("del 1 al 7");
    expect(anotar).not.toHaveBeenCalled();
  });

  it("sin internship.manage no están asignar ni cerrar, y sí se ven hitos", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [op() as never], total: 1 });
    postulaciones.mockResolvedValue([post({ status: "seleccionada" }) as never]);
    asignaciones.mockResolvedValue([asignacion() as never]);
    hitos.mockResolvedValue([
      { id: "h-1", occurredOn: "2026-10-02", kind: "seguimiento", summary: "Llegó al packing.", score: null },
    ] as never);
    render(<InternshipsList organizationId={MI_ORG} puedeGestionar={false} />);

    const oportunidad = await screen.findByTestId("op-op-1");
    await within(oportunidad).findByText(/Ana Soto/);
    expect(within(oportunidad).queryByRole("button", { name: "Asignar" })).toBeNull();
    const fila = screen.getByTestId("asig-as-1");
    expect(within(fila).getByText(/Llegó al packing/)).toBeDefined();
    expect(within(fila).queryByRole("button", { name: "Cerrar" })).toBeNull();
    expect(within(fila).queryByRole("button", { name: "Anotar hito" })).toBeNull();
  });

  it("si las asignaciones no se pudieron leer, no dice que no hay", async () => {
    oportunidades.mockResolvedValue({ oportunidades: [op() as never], total: 1 });
    asignaciones.mockRejectedValue(new Error("Sin conexión"));
    render(<InternshipsList organizationId={MI_ORG} />);

    const aviso = await screen.findByText(/No se pudieron cargar las asignaciones/);
    expect(aviso).toBeDefined();
    expect(screen.queryByText(/Todavía no hay asignaciones/)).toBeNull();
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
