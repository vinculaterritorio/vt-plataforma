/**
 * Reuniones de un proyecto. Lo que se prueba aquí:
 *
 *  1. Que un participante de otra institución se nombra por su institución y
 *     NO deja un hueco. `fullName: null` no es un dato que falte, es el recorte
 *     de privacidad, y un «—» invitaría a alguien a «arreglarlo».
 *  2. Que las versiones anteriores de un acta siguen a la vista. Si al emitir la
 *     v2 desapareciera la v1, la pantalla estaría contando la misma mentira que
 *     un UPDATE: que sólo existe la última.
 *  3. Que un acuerdo vencido se distingue de uno al día. Un acuerdo con fecha
 *     pasada y estado «abierto» es exactamente lo que hay que mirar.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { axe } from "jest-axe";
import { ProjectMeetings } from "./ProjectMeetings";
import {
  createMeeting,
  listMeetings,
  listParticipants,
  addParticipant,
  listAgreements,
  listMinutes,
} from "@/services/meetings";
import { listCandidateMembers } from "@/services/projects";

vi.mock("@/services/meetings", () => ({
  listMeetings: vi.fn(),
  createMeeting: vi.fn(),
  listParticipants: vi.fn(),
  addParticipant: vi.fn(),
  listAgreements: vi.fn(),
  createAgreement: vi.fn(),
  closeAgreement: vi.fn(),
  listMinutes: vi.fn(),
  issueMinutes: vi.fn(),
}));

vi.mock("@/services/projects", () => ({
  listCandidateMembers: vi.fn(),
}));

const reuniones = vi.mocked(listMeetings);
const participantes = vi.mocked(listParticipants);
const sumar = vi.mocked(addParticipant);
const candidatos = vi.mocked(listCandidateMembers);
const acuerdos = vi.mocked(listAgreements);
const actas = vi.mocked(listMinutes);

const reunion = {
  id: "mt-1",
  title: "Kickoff con la cooperativa",
  heldAt: "2026-09-01T15:00:00.000Z",
  modality: "presencial",
  place: null,
  subjectType: "project",
  subjectId: "proj-1",
  visibility: "institucional",
  createdAt: "2026-09-02T10:00:00.000Z",
};

beforeEach(() => {
  for (const m of [reuniones, participantes, acuerdos, actas, sumar, candidatos]) m.mockReset();
  reuniones.mockResolvedValue({ reuniones: [reunion as never], total: 1 });
  participantes.mockResolvedValue([]);
  acuerdos.mockResolvedValue([]);
  actas.mockResolvedValue([]);
  candidatos.mockResolvedValue([]);
});

describe("ProjectMeetings", () => {
  it("ordena por la fecha en que se celebró, no por la de registro", async () => {
    // Una reunión se minuta días después. Ordenar por `createdAt` pondría el
    // acta tardía después de cosas que ocurrieron más tarde.
    reuniones.mockResolvedValue({
      reuniones: [
        { ...reunion, id: "mt-1", title: "Antigua", heldAt: "2026-08-01T10:00:00.000Z", createdAt: "2026-09-10T10:00:00.000Z" } as never,
        { ...reunion, id: "mt-2", title: "Reciente", heldAt: "2026-09-01T10:00:00.000Z", createdAt: "2026-09-02T10:00:00.000Z" } as never,
      ],
      total: 2,
    });
    render(<ProjectMeetings projectId="proj-1" />);

    const items = await screen.findAllByTestId(/^mt-/);
    expect(items.map((i) => i.getAttribute("data-testid"))).toEqual(["mt-mt-2", "mt-mt-1"]);
  });

  it("nombra por su institución a quien es de otra, sin dejar un hueco", async () => {
    participantes.mockResolvedValue([
      { id: "p-1", role: "convoca", attended: true, fullName: "María Fuentes", externalLabel: null, organizationName: "UnACh" } as never,
      { id: "p-2", role: "asistente", attended: true, fullName: null, externalLabel: null, organizationName: "Agrícola Las Vegas Ltda." } as never,
    ]);
    render(<ProjectMeetings projectId="proj-1" />);

    const fila = await screen.findByTestId("mt-mt-1");
    expect(within(fila).getByText(/María Fuentes/)).toBeDefined();
    expect(within(fila).getByText(/Participante de Agrícola Las Vegas/i)).toBeDefined();
    expect(within(fila).queryByText("—")).toBeNull();
  });

  it("y a quien no tiene cuenta, por el nombre que alguien escribió", async () => {
    participantes.mockResolvedValue([
      { id: "p-3", role: "contraparte", attended: true, fullName: null, externalLabel: "Presidenta de la cooperativa", organizationName: null } as never,
    ]);
    render(<ProjectMeetings projectId="proj-1" />);
    const fila = await screen.findByTestId("mt-mt-1");
    expect(within(fila).getByText(/Presidenta de la cooperativa/)).toBeDefined();
  });

  it("las versiones anteriores del acta siguen a la vista", async () => {
    // Si la v1 desapareciera al emitir la v2, la pantalla contaría la misma
    // mentira que un UPDATE: que sólo existe la última.
    actas.mockResolvedValue([
      { id: "a-2", version: 2, content: "Acta corregida tras revisión.", createdAt: "2026-09-03T10:00:00.000Z" } as never,
      { id: "a-1", version: 1, content: "Acta inicial de la sesión.", createdAt: "2026-09-02T10:00:00.000Z" } as never,
    ]);
    render(<ProjectMeetings projectId="proj-1" />);

    const fila = await screen.findByTestId("mt-mt-1");
    expect(within(fila).getByText(/Acta corregida/)).toBeDefined();
    expect(within(fila).getByText(/Acta inicial/), "la anterior no se borra").toBeDefined();
    expect(within(fila).getByText(/versión 2/i)).toBeDefined();
  });

  it("un acuerdo vencido y abierto se distingue de uno al día", async () => {
    acuerdos.mockResolvedValue([
      { id: "ag-1", meetingId: "mt-1", description: "Entregar el listado de socios.", assigneeMembershipId: null, dueOn: "2020-01-01", status: "abierto", completedAt: null, completionNote: null } as never,
      { id: "ag-2", meetingId: "mt-1", description: "Revisar el convenio marco.", assigneeMembershipId: null, dueOn: "2099-01-01", status: "abierto", completedAt: null, completionNote: null } as never,
    ]);
    render(<ProjectMeetings projectId="proj-1" />);

    const fila = await screen.findByTestId("mt-mt-1");
    expect(within(fila).getByText(/vencido/i)).toBeDefined();
    // Y sólo uno: el que aún tiene plazo no se marca.
    expect(within(fila).getAllByText(/vencido/i).length).toBe(1);
  });

  // ─────────────────────────────────────────── EL DÍA ES EL DE CHILE
  //
  // `dueOn` es un DÍA DE CALENDARIO, no un instante. Los tres casos de abajo son
  // los que `new Date(dueOn) < new Date()` contestaba mal, y ninguno es
  // rebuscado: el primero pasa TODOS los días, y el segundo TODAS las noches.
  //
  // El reloj se fija a mano porque un test que dependiera de la fecha real
  // caducaría solo, y porque el defecto sólo se ve en franjas concretas del día.
  const conReloj = (instante: string, fn: () => Promise<void>) => async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(instante));
    try {
      await fn();
    } finally {
      vi.useRealTimers();
    }
  };

  const acuerdoAbierto = (dueOn: string) => ({
    id: "ag-hoy",
    meetingId: "mt-1",
    description: "Entregar el listado de socios.",
    assigneeMembershipId: null,
    dueOn,
    status: "abierto",
    completedAt: null,
    completionNote: null,
  });

  it(
    "el que vence HOY todavía no está vencido: se cumple hasta el final del día",
    conReloj("2026-09-05T13:00:00.000Z", async () => {
      // 09:00 en Chillán del 5 de septiembre. El acuerdo vence el 5: queda todo
      // el día para cumplirlo. Marcarlo «Vencido» al abrir la pantalla es la
      // misma regla que M06 dejó escrita —«un convenio que vence el 15 vale el
      // 15»— y aquí se rompía desde la medianoche.
      acuerdos.mockResolvedValue([acuerdoAbierto("2026-09-05") as never]);
      render(<ProjectMeetings projectId="proj-1" />);
      const fila = await screen.findByTestId("mt-mt-1");
      expect(within(fila).queryByText(/vencido/i)).toBeNull();
    }),
  );

  it(
    "y de noche tampoco se adelanta al día siguiente",
    conReloj("2026-09-05T02:00:00.000Z", async () => {
      // 22:00 en Chillán del 4 de septiembre: en UTC ya es el 5. `dueOn` es el
      // 5, así que faltan más de 24 horas. Comparar el instante de la medianoche
      // UTC contra `now` lo daba por vencido cada noche a partir de las 21:00.
      acuerdos.mockResolvedValue([acuerdoAbierto("2026-09-05") as never]);
      render(<ProjectMeetings projectId="proj-1" />);
      const fila = await screen.findByTestId("mt-mt-1");
      expect(within(fila).queryByText(/vencido/i)).toBeNull();
    }),
  );

  it(
    "el que venció ayer sí lo está: el otro lado del control",
    conReloj("2026-09-05T13:00:00.000Z", async () => {
      acuerdos.mockResolvedValue([acuerdoAbierto("2026-09-04") as never]);
      render(<ProjectMeetings projectId="proj-1" />);
      const fila = await screen.findByTestId("mt-mt-1");
      expect(within(fila).getByText(/vencido/i)).toBeDefined();
    }),
  );

  it(
    "el día que se mira es el de Chile, no el del reloj UTC",
    conReloj("2026-09-05T02:00:00.000Z", async () => {
      // El caso que separa las dos zonas: son las 22:00 del 4 en Chillán y ya el
      // 5 en Greenwich. El plazo era el 4, así que en Chile se acaba de cumplir
      // el último día y todavía no está vencido. Contarlo con el día UTC —o con
      // el del navegador, que puede estar en cualquier parte— lo daría por
      // vencido con el plazo aún corriendo.
      acuerdos.mockResolvedValue([acuerdoAbierto("2026-09-04") as never]);
      render(<ProjectMeetings projectId="proj-1" />);
      const fila = await screen.findByTestId("mt-mt-1");
      expect(within(fila).queryByText(/vencido/i)).toBeNull();
    }),
  );

  it("un acuerdo cumplido no se marca como vencido aunque su fecha pasara", async () => {
    // El lado que debe pasar: lo que importa es si sigue abierto, no la fecha.
    acuerdos.mockResolvedValue([
      { id: "ag-3", meetingId: "mt-1", description: "Ya entregado a tiempo.", assigneeMembershipId: null, dueOn: "2020-01-01", status: "cumplido", completedAt: "2020-01-01T00:00:00.000Z", completionNote: null } as never,
    ]);
    render(<ProjectMeetings projectId="proj-1" />);
    const fila = await screen.findByTestId("mt-mt-1");
    expect(within(fila).queryByText(/vencido/i)).toBeNull();
    expect(within(fila).getByText(/cumplido/i)).toBeDefined();
  });

  it("sin reuniones lo explica, sin parecer un error", async () => {
    reuniones.mockResolvedValue({ reuniones: [], total: 0 });
    render(<ProjectMeetings projectId="proj-1" />);
    await waitFor(() => expect(screen.getByText(/Todavía no hay reuniones/i)).toBeDefined());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("cuando el API falla lo dice", async () => {
    reuniones.mockImplementation(() => Promise.reject(new Error("No se pudo cargar.")));
    render(<ProjectMeetings projectId="proj-1" />);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("No se pudo cargar.");
  });

  it('dice CUÁNTAS reuniones hay, no sólo las que caben', async () => {
    /*
     * Esta pantalla no tenía aviso de lista cortada, y hasta hoy tampoco lo
     * necesitaba: el API devolvía todas. Desde el 12-09-2026 acota a 100 por
     * defecto, así que un proyecto con más reuniones se cortaría EN SILENCIO —
     * justo el defecto que esta tanda existe para quitar—. El aviso entra a la
     * vez que el tope, no después.
     */
    reuniones.mockResolvedValue({
      reuniones: Array.from({ length: 200 }, (_, i) => ({
        ...reunion,
        id: `mt-${i}`,
        title: `Reunión ${i}`,
      })) as never,
      total: 318,
    });
    render(<ProjectMeetings projectId="p-1" />);
    await waitFor(() => expect(screen.getByText(/se muestran 200 de 318/i)).toBeDefined());
  });

  it('y calla cuando están todas: un aviso permanente se ignora', async () => {
    reuniones.mockResolvedValue({ reuniones: [reunion as never], total: 1 });
    render(<ProjectMeetings projectId="p-1" />);
    // Se espera a que la carga HAYA ocurrido antes de afirmar una ausencia.
    await waitFor(() => expect(reuniones).toHaveBeenCalled());
    expect(screen.queryByText(/se muestran/i)).toBeNull();
  });

});

// #229: el alta de reunión va plegada, como las demás de la ficha de proyecto.
describe("ProjectMeetings · alta plegada (#229)", () => {
  const crear = vi.mocked(createMeeting);

  const abrir = async () => {
    render(<ProjectMeetings projectId="proj-1" />);
    const boton = await screen.findByRole("button", { name: "Registrar reunión" });
    return boton as HTMLButtonElement;
  };

  const rellenar = () => {
    fireEvent.change(screen.getByLabelText("Nueva reunión"), { target: { value: "Mesa técnica" } });
    fireEvent.change(screen.getByLabelText("Cuándo se celebró"), { target: { value: "2026-09-20" } });
  };

  it("plegada por defecto; al abrir, el foco en el primer campo; Escape lo devuelve", async () => {
    const boton = await abrir();
    expect(boton.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByLabelText("Nueva reunión")).toBeNull();

    fireEvent.click(boton);
    const campo = screen.getByLabelText("Nueva reunión");
    await waitFor(() => expect(document.activeElement).toBe(campo));

    fireEvent.keyDown(campo, { key: "Escape" });
    expect(screen.queryByLabelText("Nueva reunión")).toBeNull();
    expect(document.activeElement).toBe(boton);
  });

  it("«Cancelar» cierra y devuelve el foco", async () => {
    const boton = await abrir();
    fireEvent.click(boton);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByLabelText("Nueva reunión")).toBeNull();
    expect(document.activeElement).toBe(boton);
  });

  it("guardar bien cierra, devuelve el foco y lo anuncia", async () => {
    crear.mockResolvedValue({} as never);
    const boton = await abrir();
    fireEvent.click(boton);
    rellenar();
    fireEvent.click(screen.getByRole("button", { name: "Guardar reunión" }));
    await waitFor(() => expect(crear).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByLabelText("Nueva reunión")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(boton));
    expect(screen.getByRole("status").textContent).toBe("Reunión registrada.");
  });

  it("guardar mal no cierra y el mensaje queda dentro del formulario", async () => {
    crear.mockRejectedValueOnce(new Error("La reunión necesita un título: escríbelo y vuelve a guardar."));
    const boton = await abrir();
    fireEvent.click(boton);
    rellenar();
    const guardar = screen.getByRole("button", { name: "Guardar reunión" });
    guardar.focus();
    fireEvent.click(guardar);
    const form = screen.getByLabelText("Nueva reunión").closest("form")!;
    const alerta = await within(form).findByRole("alert");
    expect(alerta.textContent).toContain("vuelve a guardar");
    expect(screen.getByLabelText("Nueva reunión")).toBeTruthy();
    // Destino explícito (#229): Chrome suelta el foco del botón deshabilitado.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Nueva reunión")));
  });

  it("sin violaciones de axe, plegada y desplegada", async () => {
    const boton = await abrir();
    const contenedor = boton.closest("div")!.parentElement!;
    expect((await axe(contenedor)).violations).toEqual([]);
    fireEvent.click(boton);
    expect((await axe(contenedor)).violations).toEqual([]);
  });
});

describe("#428 — sumar un participante", () => {
  const persona = {
    id: "pp-1",
    role: "asiste",
    attended: true,
    fullName: "Ana Soto",
    externalLabel: null,
    organizationName: "Universidad Adventista de Chile",
  };

  it("agrega con membershipId y la lista es la que devolvió el servidor", async () => {
    candidatos.mockResolvedValue([
      {
        membershipId: "mem-1",
        fullName: "Ana Soto",
        organizationName: "Universidad Adventista de Chile",
        membershipRole: "gestor_institucional",
      },
    ] as never);
    sumar.mockResolvedValue([persona] as never);
    render(<ProjectMeetings projectId="proj-1" puedeGestionar />);

    const fila = await screen.findByTestId("mt-mt-1");
    fireEvent.change(within(fila).getByLabelText("Persona de la organización"), {
      target: { value: "mem-1" },
    });
    fireEvent.click(within(fila).getByRole("button", { name: "Sumar a la reunión" }));

    await waitFor(() => expect(sumar).toHaveBeenCalledWith("mt-1", { membershipId: "mem-1" }));
    expect(within(fila).getByText("Ana Soto")).toBeDefined();
    expect(sumar.mock.calls[0]?.[1]).not.toHaveProperty("externalLabel");
  });

  it("sin meeting.manage no hay control", async () => {
    render(<ProjectMeetings projectId="proj-1" />);
    await screen.findByTestId("mt-mt-1");
    expect(screen.queryByRole("button", { name: "Sumar a la reunión" })).toBeNull();
    expect(screen.queryByLabelText("Persona de la organización")).toBeNull();
  });

  it("un 404 de reunión ajena no vacía la ficha como si no hubiera participantes", async () => {
    participantes.mockResolvedValue([
      {
        id: "pp-0",
        role: "convoca",
        attended: true,
        fullName: "María Fuentes",
        externalLabel: null,
        organizationName: "UnACh",
      },
    ] as never);
    candidatos.mockResolvedValue([
      {
        membershipId: "mem-1",
        fullName: "Ana Soto",
        organizationName: "Universidad Adventista de Chile",
        membershipRole: "gestor_institucional",
      },
    ] as never);
    sumar.mockRejectedValue(new Error("Esa reunión no existe o no está disponible."));
    render(<ProjectMeetings projectId="proj-1" puedeGestionar />);

    const fila = await screen.findByTestId("mt-mt-1");
    expect(within(fila).getByText(/María Fuentes/)).toBeDefined();
    fireEvent.change(within(fila).getByLabelText("Persona de la organización"), {
      target: { value: "mem-1" },
    });
    fireEvent.click(within(fila).getByRole("button", { name: "Sumar a la reunión" }));

    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toContain("no existe o no está disponible");
    expect(within(fila).getByText(/María Fuentes/)).toBeDefined();
    expect(within(fila).getByText(/Kickoff con la cooperativa/)).toBeDefined();
    expect(screen.queryByText(/no tiene participantes/i)).toBeNull();
  });

  // CONTRA de la integración (27-10): `prev.actas ?? []` convertía el «no se
  // pudo leer» en lista vacía al sumar a alguien, y la fila pasaba a ofrecer
  // «Redactar acta» sobre una reunión que quizá ya la tenía (#310).
  it("sumar a alguien no borra el «no se pudo leer las actas»", async () => {
    actas.mockRejectedValue(new Error("caído"));
    candidatos.mockResolvedValue([
      {
        membershipId: "mem-1",
        fullName: "Ana Soto",
        organizationName: "Universidad Adventista de Chile",
        membershipRole: "gestor_institucional",
      },
    ] as never);
    sumar.mockResolvedValue([persona] as never);
    render(<ProjectMeetings projectId="proj-1" puedeGestionar />);

    const fila = await screen.findByTestId("mt-mt-1");
    expect(await within(fila).findByText(/No se pudo leer las actas/)).toBeDefined();
    fireEvent.change(within(fila).getByLabelText("Persona de la organización"), {
      target: { value: "mem-1" },
    });
    fireEvent.click(within(fila).getByRole("button", { name: "Sumar a la reunión" }));

    await waitFor(() => expect(within(fila).getByText("Ana Soto")).toBeDefined());
    expect(within(fila).getByText(/No se pudo leer las actas/)).toBeDefined();
  });

  it("si no se pudo leer a quién sumar, lo dice en vez de dejar el selector vacío", async () => {
    candidatos.mockRejectedValue(new Error("caído"));
    render(<ProjectMeetings projectId="proj-1" puedeGestionar />);
    const fila = await screen.findByTestId("mt-mt-1");
    expect(await within(fila).findByText("No se pudo leer a quién se puede sumar a la reunión.")).toBeDefined();
  });

  it("lo elegido en una reunión no aparece elegido en otra", async () => {
    reuniones.mockResolvedValue({
      reuniones: [reunion as never, { ...reunion, id: "mt-2", title: "Segunda reunión" } as never],
      total: 2,
    });
    candidatos.mockResolvedValue([
      {
        membershipId: "mem-1",
        fullName: "Ana Soto",
        organizationName: "Universidad Adventista de Chile",
        membershipRole: "gestor_institucional",
      },
    ] as never);
    render(<ProjectMeetings projectId="proj-1" puedeGestionar />);

    const una = await screen.findByTestId("mt-mt-1");
    const otra = await screen.findByTestId("mt-mt-2");
    await within(una).findByRole("option", { name: /Ana Soto/ });
    fireEvent.change(within(una).getByLabelText("Persona de la organización"), {
      target: { value: "mem-1" },
    });
    expect((within(una).getByLabelText("Persona de la organización") as HTMLSelectElement).value).toBe("mem-1");
    expect((within(otra).getByLabelText("Persona de la organización") as HTMLSelectElement).value).toBe("");
  });
});
