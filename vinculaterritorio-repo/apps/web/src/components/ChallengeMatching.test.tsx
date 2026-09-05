/**
 * Lo que se prueba aquí es el P0 del módulo visto desde la pantalla: RF-004,
 * «no incorporar candidatos automáticamente por una recomendación».
 *
 * Una interfaz puede cumplir el requisito en el servidor y romperlo en la
 * práctica: basta con que el botón «Invitar» aparezca junto a un candidato
 * recién propuesto por la IA y haga las dos llamadas seguidas. El API lo
 * rechazaría, pero el diseño ya habría comunicado que eso es un solo paso.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { ChallengeMatching } from "./ChallengeMatching";
import {
  listCandidates,
  listCompatibleCapabilities,
  shortlistCandidate,
  inviteCandidate,
  expireOverdueInvitations,
} from "@/services/matching";

vi.mock("@/services/matching", () => ({
  listCandidates: vi.fn(),
  listCompatibleCapabilities: vi.fn(),
  proposeCandidate: vi.fn(),
  shortlistCandidate: vi.fn(),
  discardCandidate: vi.fn(),
  inviteCandidate: vi.fn(),
  respondInvitation: vi.fn(),
  expireOverdueInvitations: vi.fn(),
}));

const candidatos = vi.mocked(listCandidates);
const compatibles = vi.mocked(listCompatibleCapabilities);
const shortlist = vi.mocked(shortlistCandidate);
const invitar = vi.mocked(inviteCandidate);
const caducar = vi.mocked(expireOverdueInvitations);

const cand = (over: Record<string, unknown> = {}) => ({
  id: "cand-1",
  challengeId: "ch-1",
  capabilityId: "cap-1",
  capabilityTitle: "Packing con cadena de frío",
  subjectType: "organizacion",
  organizationName: "Agrícola Las Vegas Ltda.",
  origin: "ia",
  rationale: "Tiene planta de frío a 40 km del predio.",
  score: 0.82,
  status: "propuesto",
  shortlistedAt: null,
  discardedReason: null,
  invitationStatus: null,
  invitationExpiresAt: null,
  createdAt: "2026-09-05T00:00:00.000Z",
  ...over,
});

beforeEach(() => {
  for (const m of [candidatos, compatibles, shortlist, invitar, caducar]) m.mockReset();
  compatibles.mockResolvedValue([]);
  caducar.mockResolvedValue({ expired: 0 });
});

describe("ChallengeMatching — RF-004", () => {
  it("un candidato propuesto NO ofrece invitar: primero hay que ponerlo en lista corta", async () => {
    candidatos.mockResolvedValue([cand() as never]);
    render(<ChallengeMatching challengeId="ch-1" />);

    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).getByRole("button", { name: /lista corta/i })).toBeDefined();
    expect(
      within(fila).queryByRole("button", { name: /invitar/i }),
      "invitar junto a un propuesto convierte dos decisiones en un clic",
    ).toBeNull();
  });

  it("y en lista corta SÍ lo ofrece", async () => {
    // El lado que debe pasar: sin él, lo anterior se cumpliría no ofreciendo
    // nunca invitar.
    candidatos.mockResolvedValue([
      cand({ status: "en_shortlist", shortlistedAt: "2026-09-05T01:00:00.000Z" }) as never,
    ]);
    render(<ChallengeMatching challengeId="ch-1" />);

    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).getByRole("button", { name: /invitar/i })).toBeDefined();
  });

  it("marca de dónde salió el candidato: la IA propone, no decide", async () => {
    candidatos.mockResolvedValue([cand({ origin: "ia" }) as never]);
    render(<ChallengeMatching challengeId="ch-1" />);
    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).getByText(/sugerido por IA/i)).toBeDefined();
  });

  it("el fundamento se muestra siempre: es lo que permite discutir el match", async () => {
    candidatos.mockResolvedValue([cand() as never]);
    render(<ChallengeMatching challengeId="ch-1" />);
    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).getByText(/planta de frío a 40 km/)).toBeDefined();
  });

  it("un descartado muestra su motivo y no ofrece ninguna acción", async () => {
    candidatos.mockResolvedValue([
      cand({ status: "descartado", discardedReason: "Sin capacidad en temporada alta." }) as never,
    ]);
    render(<ChallengeMatching challengeId="ch-1" />);

    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).getByText(/Sin capacidad en temporada alta/)).toBeDefined();
    expect(within(fila).queryByRole("button", { name: /lista corta/i })).toBeNull();
    expect(within(fila).queryByRole("button", { name: /invitar/i })).toBeNull();
  });

  it("caduca las vencidas al abrir, antes de pintar los estados", async () => {
    // Sin esto, una invitación vencida hace semanas se mostraría como «enviada»
    // y alguien esperaría una respuesta que ya no puede llegar.
    candidatos.mockResolvedValue([]);
    render(<ChallengeMatching challengeId="ch-1" />);
    await waitFor(() => expect(caducar).toHaveBeenCalled());
    expect(candidatos).toHaveBeenCalled();
  });

  it("si caducar falla, la lista se muestra igual", async () => {
    // Es una tarea de mantenimiento: que falle no puede dejar la pantalla en
    // blanco.
    caducar.mockImplementation(() => Promise.reject(new Error("sin permiso")));
    candidatos.mockResolvedValue([cand() as never]);
    render(<ChallengeMatching challengeId="ch-1" />);
    expect(await screen.findByTestId("cand-cand-1")).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("el error del API se muestra tal cual, no se reescribe", async () => {
    candidatos.mockImplementation(() =>
      Promise.reject(new Error("No se pudieron cargar los candidatos.")),
    );
    render(<ChallengeMatching challengeId="ch-1" />);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("No se pudieron cargar los candidatos.");
  });

  it("sin candidatos explica el camino, sin parecer un error", async () => {
    candidatos.mockResolvedValue([]);
    render(<ChallengeMatching challengeId="ch-1" />);
    await waitFor(() => expect(screen.getByText(/Todavía no hay candidatos/)).toBeDefined());
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
