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
import { render, screen, waitFor, within } from "@testing-library/react";
import { ProjectMeetings } from "./ProjectMeetings";
import {
  listMeetings,
  listParticipants,
  listAgreements,
  listMinutes,
} from "@/services/meetings";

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

const reuniones = vi.mocked(listMeetings);
const participantes = vi.mocked(listParticipants);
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
  for (const m of [reuniones, participantes, acuerdos, actas]) m.mockReset();
  reuniones.mockResolvedValue([reunion as never]);
  participantes.mockResolvedValue([]);
  acuerdos.mockResolvedValue([]);
  actas.mockResolvedValue([]);
});

describe("ProjectMeetings", () => {
  it("ordena por la fecha en que se celebró, no por la de registro", async () => {
    // Una reunión se minuta días después. Ordenar por `createdAt` pondría el
    // acta tardía después de cosas que ocurrieron más tarde.
    reuniones.mockResolvedValue([
      { ...reunion, id: "mt-1", title: "Antigua", heldAt: "2026-08-01T10:00:00.000Z", createdAt: "2026-09-10T10:00:00.000Z" } as never,
      { ...reunion, id: "mt-2", title: "Reciente", heldAt: "2026-09-01T10:00:00.000Z", createdAt: "2026-09-02T10:00:00.000Z" } as never,
    ]);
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
    reuniones.mockResolvedValue([]);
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
});
