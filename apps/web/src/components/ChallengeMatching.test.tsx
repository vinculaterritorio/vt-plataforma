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
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { axe, toHaveNoViolations } from "jest-axe";
import { ChallengeMatching } from "./ChallengeMatching";
import {
  listCandidates,
  listCompatibleCapabilities,
  shortlistCandidate,
  inviteCandidate,
  respondInvitation,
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
  // El tope REAL del servicio, no un número de test: si el servicio lo cambia y
  // esta copia no, el aviso de borde deja de casar y estos casos se ponen rojos.
  TOPE_DE_COMPATIBLES: 50,
}));

expect.extend(toHaveNoViolations);

const candidatos = vi.mocked(listCandidates);
const compatibles = vi.mocked(listCompatibleCapabilities);
const shortlist = vi.mocked(shortlistCandidate);
const invitar = vi.mocked(inviteCandidate);
const responder = vi.mocked(respondInvitation);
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
  invitationId: null,
  invitationStatus: null,
  invitationExpiresAt: null,
  createdAt: "2026-09-05T00:00:00.000Z",
  ...over,
});

/** En lista corta y ya invitado, que es donde vive el ciclo de la invitación. */
const invitado = (estado: string) =>
  cand({
    status: "en_shortlist",
    shortlistedAt: "2026-09-05T01:00:00.000Z",
    invitationId: "inv-1",
    invitationStatus: estado,
  });

beforeEach(() => {
  for (const m of [candidatos, compatibles, shortlist, invitar, responder, caducar]) {
    m.mockReset();
  }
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

/**
 * El ciclo de vida de la invitación, que hasta el 05-09-2026 se miraba sólo por
 * HTTP. En el navegador la pantalla se quedaba clavada en «invitación enviada»:
 * no había forma de responderla, ni de volver a invitar cuando vencía, y un
 * doble clic mandaba dos.
 */
describe("ChallengeMatching — el ciclo de la invitación", () => {
  it("un doble clic en «Invitar» manda UNA invitación, no dos", async () => {
    // Medido en el navegador: dos invitaciones con 16 ms de diferencia, y desde
    // entonces el candidato salía duplicado en la lista para siempre.
    candidatos.mockResolvedValue([
      cand({ status: "en_shortlist", shortlistedAt: "2026-09-05T01:00:00.000Z" }) as never,
    ]);
    // Nunca resuelve: así el segundo clic cae mientras el primero sigue en vuelo,
    // que es exactamente lo que pasa con un doble clic real.
    invitar.mockImplementation(() => new Promise(() => {}));

    render(<ChallengeMatching challengeId="ch-1" />);
    const fila = await screen.findByTestId("cand-cand-1");
    const boton = within(fila).getByRole("button", { name: /invitar/i });
    fireEvent.click(boton);
    fireEvent.click(boton);

    expect(invitar).toHaveBeenCalledTimes(1);
    expect((boton as HTMLButtonElement).disabled, "y mientras tanto no admite otro").toBe(true);
  });

  it("con la invitación enviada se puede registrar la respuesta recibida", async () => {
    candidatos.mockResolvedValue([invitado("enviada") as never]);
    responder.mockResolvedValue({ id: "inv-1", status: "aceptada" } as never);

    render(<ChallengeMatching challengeId="ch-1" />);
    const fila = await screen.findByTestId("cand-cand-1");
    fireEvent.click(within(fila).getByRole("button", { name: /aceptó/i }));

    await waitFor(() => expect(responder).toHaveBeenCalledWith("inv-1", "aceptada"));
  });

  /*
   * C-2 de #343 (13-10-2026). Desde que la invitada responde por su cuenta, quien
   * invita puede pulsar «Registrar que aceptó» sobre una invitación que su
   * pantalla todavía pinta «enviada» y que ya tiene respuesta. El API no la
   * pisa: contesta 409 con una frase que dice qué pasó y qué hacer. Aquí sólo
   * se fija que esa frase llega a la persona TAL CUAL: esta pantalla no la
   * traduce ni la sustituye por una suya. El componente no cambió.
   */
  it("si la invitación ya tenía respuesta, el 409 del servidor se pinta tal cual", async () => {
    const YA_NO_ADMITE_RESPUESTA =
      "Esa invitación ya no está pendiente: ya tiene respuesta o venció, y lo que quedó registrado no se cambia. " +
      "Vuelve a cargar los candidatos del desafío para ver cómo quedó; si no fue aceptada y sigue interesando, " +
      "envía una invitación nueva.";
    candidatos.mockResolvedValue([invitado("enviada") as never]);
    responder.mockRejectedValue(
      Object.assign(new Error(YA_NO_ADMITE_RESPUESTA), { status: 409, code: "VT_CONFLICT" }),
    );

    render(<ChallengeMatching challengeId="ch-1" />);
    const fila = await screen.findByTestId("cand-cand-1");
    fireEvent.click(within(fila).getByRole("button", { name: /aceptó/i }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toBe(YA_NO_ADMITE_RESPUESTA);
    // Ni el código ni el estado HTTP: sólo la frase.
    expect(alerta.textContent).not.toMatch(/VT_|409/);
    // Y no se anuncia un éxito que no hubo.
    expect(screen.queryByText("Registrada la aceptación.")).toBeNull();
  });

  /*
   * W-1 del CONTRA (#343). Un 409 dice que lo que la pantalla enseña YA NO ES
   * VERDAD: la invitada respondió por su cuenta, o la invitación venció, o el
   * candidato ya tenía una en curso. Hasta el 13-10-2026 la pantalla pintaba
   * la frase del servidor —«vuelve a cargar los candidatos del desafío para
   * ver cómo quedó»— y dejaba la fila como estaba, con «Registrar que aceptó»
   * todavía ofrecido sobre una invitación que ya tenía respuesta. Recargar era
   * cosa de la persona, y no había con qué: sólo F5.
   */
  describe("tras un 409 se recargan los candidatos (W-1)", () => {
    const YA_NO_ADMITE_RESPUESTA =
      "Esa invitación ya no está pendiente: ya tiene respuesta o venció, y lo que quedó registrado no se cambia. " +
      "Vuelve a cargar los candidatos del desafío para ver cómo quedó; si no fue aceptada y sigue interesando, " +
      "envía una invitación nueva.";
    const conflicto = (mensaje: string) => Object.assign(new Error(mensaje), { status: 409, code: "VT_CONFLICT" });

    it("al registrar que aceptó: vuelve a pedir la lista, y la fila deja de ofrecer una respuesta que ya está dada", async () => {
      // La pantalla la ve «enviada»; entre tanto, la invitada la aceptó.
      candidatos
        .mockResolvedValueOnce([invitado("enviada") as never])
        .mockResolvedValue([{ ...invitado("aceptada"), invitationRespondedBy: "invited" } as never]);
      responder.mockRejectedValue(conflicto(YA_NO_ADMITE_RESPUESTA));

      render(<ChallengeMatching challengeId="ch-1" />);
      const fila = await screen.findByTestId("cand-cand-1");
      expect(candidatos).toHaveBeenCalledTimes(1);
      fireEvent.click(within(fila).getByRole("button", { name: /aceptó/i }));

      // La frase del servidor sigue a la vista, tal cual…
      expect((await screen.findByRole("alert")).textContent).toBe(YA_NO_ADMITE_RESPUESTA);
      // …y la lista se volvió a pedir sin que nadie recargara la página.
      await waitFor(() => expect(candidatos).toHaveBeenCalledTimes(2));
      await waitFor(() =>
        expect(within(screen.getByTestId("cand-cand-1")).queryByRole("button", { name: /aceptó/i })).toBeNull(),
      );
      const ahora = screen.getByTestId("cand-cand-1");
      expect(within(ahora).queryByRole("button", { name: /rechazó/i })).toBeNull();
      expect(ahora.textContent).toMatch(/invitación aceptada/);
      // No se anuncia un éxito que no hubo.
      expect(screen.queryByText("Registrada la aceptación.")).toBeNull();
    });

    it("al registrar el rechazo con nota: recarga, y el formulario de la nota se cierra con la respuesta ya dada", async () => {
      candidatos
        .mockResolvedValueOnce([invitado("enviada") as never])
        .mockResolvedValue([{ ...invitado("aceptada"), invitationRespondedBy: "invited" } as never]);
      responder.mockRejectedValue(conflicto(YA_NO_ADMITE_RESPUESTA));

      render(<ChallengeMatching challengeId="ch-1" />);
      const fila = await screen.findByTestId("cand-cand-1");
      fireEvent.click(within(fila).getByRole("button", { name: "Registrar que rechazó" }));
      fireEvent.change(within(fila).getByLabelText(/Qué dijeron al rechazar/), { target: { value: "No pueden." } });
      fireEvent.click(within(fila).getByRole("button", { name: "Registrar el rechazo" }));

      await waitFor(() => expect(candidatos).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(screen.queryByLabelText(/Qué dijeron al rechazar/)).toBeNull());
      expect(screen.queryByRole("button", { name: "Registrar el rechazo" })).toBeNull();
      expect(screen.getByRole("alert").textContent).toBe(YA_NO_ADMITE_RESPUESTA);
    });

    it("al invitar: si el candidato ya tenía una invitación en curso, recarga y deja de ofrecer «Invitar»", async () => {
      const EN_CURSO = "Ese candidato ya tiene una invitación en curso.";
      const enListaCorta = cand({ status: "en_shortlist", shortlistedAt: "2026-09-05T01:00:00.000Z" });
      candidatos.mockResolvedValueOnce([enListaCorta as never]).mockResolvedValue([invitado("enviada") as never]);
      invitar.mockRejectedValue(conflicto(EN_CURSO));

      render(<ChallengeMatching challengeId="ch-1" />);
      const fila = await screen.findByTestId("cand-cand-1");
      fireEvent.click(within(fila).getByRole("button", { name: "Invitar a colaborar" }));

      expect((await screen.findByRole("alert")).textContent).toBe(EN_CURSO);
      await waitFor(() => expect(candidatos).toHaveBeenCalledTimes(2));
      await waitFor(() =>
        expect(
          within(screen.getByTestId("cand-cand-1")).queryByRole("button", { name: "Invitar a colaborar" }),
        ).toBeNull(),
      );
      expect(screen.getByTestId("cand-cand-1").textContent).toMatch(/invitación enviada/);
      expect(screen.queryByText("Invitación enviada.")).toBeNull();
    });

    it("el otro lado: un fallo que NO es un 409 no recarga — la lista sigue siendo verdad", async () => {
      candidatos.mockResolvedValue([invitado("enviada") as never]);
      responder.mockRejectedValue(
        Object.assign(new Error("El servidor no pudo atender la solicitud en este momento."), { status: 503 }),
      );

      render(<ChallengeMatching challengeId="ch-1" />);
      const fila = await screen.findByTestId("cand-cand-1");
      fireEvent.click(within(fila).getByRole("button", { name: /aceptó/i }));

      await screen.findByRole("alert");
      // Se espera a que la acción termine (los botones vuelven a habilitarse)
      // antes de contar: si no, «una sola llamada» se afirmaría demasiado pronto.
      await waitFor(() =>
        expect((within(fila).getByRole("button", { name: /aceptó/i }) as HTMLButtonElement).disabled).toBe(false),
      );
      expect(candidatos).toHaveBeenCalledTimes(1);
    });

    it("si la recarga tras el 409 falla, la frase del servidor se queda y la pantalla no se rompe", async () => {
      candidatos
        .mockResolvedValueOnce([invitado("enviada") as never])
        .mockRejectedValue(new Error("No se pudo conectar con el servidor."));
      responder.mockRejectedValue(conflicto(YA_NO_ADMITE_RESPUESTA));

      render(<ChallengeMatching challengeId="ch-1" />);
      const fila = await screen.findByTestId("cand-cand-1");
      fireEvent.click(within(fila).getByRole("button", { name: /aceptó/i }));

      await waitFor(() => expect(candidatos).toHaveBeenCalledTimes(2));
      // Lo que se dice es lo que pasó con la acción, no el fallo de la relectura.
      expect(screen.getByRole("alert").textContent).toBe(YA_NO_ADMITE_RESPUESTA);
      expect(screen.getByTestId("cand-cand-1")).toBeDefined();
      await waitFor(() =>
        expect(
          (within(screen.getByTestId("cand-cand-1")).getByRole("button", { name: /aceptó/i }) as HTMLButtonElement)
            .disabled,
        ).toBe(false),
      );
    });
  });

  /*
   * Q-1 del CONTRA (13-10-2026). Guardar ≠ publicar: junto al campo en que
   * quien invita escribe una nota al registrar un rechazo se dice, en texto,
   * quién la leerá. Hasta ese día el campo no decía nada.
   *
   * Lo que se dice es lo que HOY pasa, leído del API y de la 0089:
   *  · la nota queda en `collaboration_invitation.response_note`, fila de la
   *    organización que invita, y sale en su descarga de datos;
   *  · ninguna pantalla la muestra: `MatchCandidate` no la trae;
   *  · la invitada NO la lee. Lee su invitación sólo mientras está vigente
   *    (política `collaboration_invitation_la_lee_la_invitada`), y una
   *    rechazada no lo está.
   * Esta pantalla sólo ofrece nota al registrar un RECHAZO. La que el API
   * admite al anotar una ACEPTACIÓN —y que la invitada sí leería en su ficha—
   * no tiene campo aquí.
   */
  describe("la nota del rechazo dice quién la leerá (Q-1)", () => {
    const abrir = async (over: Record<string, unknown> = {}) => {
      candidatos.mockResolvedValue([{ ...invitado("enviada"), ...over } as never]);
      const vista = render(<ChallengeMatching challengeId="ch-1" />);
      const fila = await screen.findByTestId("cand-cand-1");
      fireEvent.click(within(fila).getByRole("button", { name: "Registrar que rechazó" }));
      return { fila, vista };
    };
    const dicho = (el: HTMLElement) => (el.textContent ?? "").replace(/\s+/g, " ").trim();

    it("junto al campo, en texto: quién la lee, dónde, y que la invitada no", async () => {
      const { fila } = await abrir();
      const nota = within(fila).getByText("Quién leerá esta nota:").parentElement!;
      expect(dicho(nota)).toBe(
        "Quién leerá esta nota: las personas de tu organización, y hoy sólo en la descarga de sus datos: ninguna pantalla la muestra. " +
          "Agrícola Las Vegas Ltda. no la leerá: con el rechazo registrado deja de ver esta invitación.",
      );
    });

    it("el campo la lleva como descripción (`aria-describedby`)", async () => {
      const { fila } = await abrir();
      const nota = within(fila).getByText("Quién leerá esta nota:").parentElement!;
      const campo = within(fila).getByLabelText(/Qué dijeron al rechazar/);
      expect(nota.id).not.toBe("");
      expect((campo.getAttribute("aria-describedby") ?? "").split(/\s+/)).toContain(nota.id);
    });

    it("sin el nombre de la organización invitada, la nombra por lo que es", async () => {
      const { fila } = await abrir({ organizationName: null });
      const nota = within(fila).getByText("Quién leerá esta nota:").parentElement!;
      expect(dicho(nota)).toContain("La organización invitada no la leerá:");
    });

    it("no promete que la otra parte la verá", async () => {
      const { fila } = await abrir();
      expect(dicho(fila)).not.toMatch(/(la|lo) (verá|recibirá)|se le (enviará|entregará)|junto con la nota/i);
    });

    it("no aparece mientras no se abre el campo: sin campo no hay nada que advertir", async () => {
      candidatos.mockResolvedValue([invitado("enviada") as never]);
      render(<ChallengeMatching challengeId="ch-1" />);
      await screen.findByTestId("cand-cand-1");
      expect(screen.queryByText("Quién leerá esta nota:")).toBeNull();
    });

    it("teclado: del campo se llega a «Registrar el rechazo» y a «Cancelar», en ese orden, sin pasar por el aviso", async () => {
      const { fila } = await abrir();
      const campo = within(fila).getByLabelText(/Qué dijeron al rechazar/);
      const aviso = within(fila).getByText("Quién leerá esta nota:").parentElement!;
      // El aviso es texto: no se le da foco ni se mete en el orden de tabulación.
      expect(aviso.hasAttribute("tabindex")).toBe(false);
      // Orden del documento = orden de tabulación: campo → aviso (no enfocable)
      // → «Registrar el rechazo» → «Cancelar».
      const registrar = within(fila).getByRole("button", { name: "Registrar el rechazo" });
      const cancelar = within(fila).getByRole("button", { name: "Cancelar" });
      const SIGUE = Node.DOCUMENT_POSITION_FOLLOWING;
      expect(campo.compareDocumentPosition(aviso) & SIGUE).toBe(SIGUE);
      expect(aviso.compareDocumentPosition(registrar) & SIGUE).toBe(SIGUE);
      expect(registrar.compareDocumentPosition(cancelar) & SIGUE).toBe(SIGUE);
    });

    it("axe sin violaciones con el campo de la nota abierto", async () => {
      const { vista } = await abrir();
      expect(await axe(vista.container)).toHaveNoViolations();
    });
  });

  /*
   * ATRIBUCIÓN (concilio del 13-10-2026, P8; #343). Quien invita lee de cada
   * candidato de qué lado vino la respuesta (`invitationRespondedBy`). Lo que
   * tiene que poder distinguir: una invitación «aceptada» que respondió la
   * organización invitada, de una que su propia organización dejó anotada —que
   * NO es una aceptación de la otra parte—. Con texto, en la línea del
   * candidato; sin el dato no se dice nada.
   */
  describe("la respuesta dice de qué lado vino (P8)", () => {
    const filaCon = async (estado: string, lado: unknown) => {
      candidatos.mockResolvedValue([{ ...invitado(estado), invitationRespondedBy: lado } as never]);
      render(<ChallengeMatching challengeId="ch-1" />);
      return (await screen.findByTestId("cand-cand-1")).textContent ?? "";
    };

    it("aceptada por la organización invitada", async () => {
      expect(await filaCon("aceptada", "invited")).toContain(
        "invitación aceptada, respondida por la organización invitada",
      );
    });

    it("aceptada pero ANOTADA por quien invita: dice que la invitada no la respondió", async () => {
      const fila = await filaCon("aceptada", "inviter");
      expect(fila).toContain(
        "invitación aceptada, anotada por quien invita (la organización invitada no la respondió en la plataforma)",
      );
      expect(fila).not.toContain("respondida por la organización invitada");
    });

    it("rechazada: lo mismo, por los dos lados", async () => {
      expect(await filaCon("rechazada", "invited")).toContain(
        "invitación rechazada, respondida por la organización invitada",
      );
    });

    it("rechazada y anotada por quien invita", async () => {
      expect(await filaCon("rechazada", "inviter")).toContain(
        "invitación rechazada, anotada por quien invita (la organización invitada no la respondió en la plataforma)",
      );
    });

    it.each([
      ["`null`", null],
      ["ausente (un API anterior)", undefined],
      ["un código que la web no conoce", "quien_invita"],
    ])("aceptada con el lado %s: no se dice de quién vino", async (_caso, lado) => {
      const fila = await filaCon("aceptada", lado);
      expect(fila).toContain("invitación aceptada");
      expect(fila).not.toMatch(/respondida por|anotada por|quien_invita/);
    });

    it.each(["enviada", "expirada"])("%s: sin respuesta no hay lado que decir, aunque llegara uno", async (estado) => {
      const fila = await filaCon(estado, "invited");
      expect(fila).not.toMatch(/respondida por|anotada por/);
    });

    it("no se nombra a ninguna persona, y no aparece ninguna acción nueva", async () => {
      candidatos.mockResolvedValue([{ ...invitado("aceptada"), invitationRespondedBy: "inviter" } as never]);
      render(<ChallengeMatching challengeId="ch-1" />);
      const fila = await screen.findByTestId("cand-cand-1");
      expect(fila.textContent).not.toMatch(/María|Rodrigo|@|identidad|usuario/i);
      // Con la respuesta ya dada, la fila no ofrece nada: ni antes ni ahora.
      expect(within(fila).queryAllByRole("button")).toHaveLength(0);
    });
  });

  it("una invitación ya respondida no se vuelve a responder", async () => {
    // El otro lado: sin él, lo anterior se cumpliría ofreciendo los botones
    // siempre, y se pediría al API una respuesta que contesta 409.
    candidatos.mockResolvedValue([invitado("aceptada") as never]);
    render(<ChallengeMatching challengeId="ch-1" />);
    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).queryByRole("button", { name: /aceptó/i })).toBeNull();
    expect(within(fila).queryByRole("button", { name: /rechazó/i })).toBeNull();
    expect(
      within(fila).queryByRole("button", { name: /invitar/i }),
      "a quien ya aceptó no se le vuelve a invitar",
    ).toBeNull();
  });

  it("si la invitación venció, se puede volver a invitar (RF-010)", async () => {
    // El propio API lo dice al rechazar una respuesta tardía: «si sigue
    // interesando, envía una nueva». La pantalla no daba por dónde.
    candidatos.mockResolvedValue([invitado("expirada") as never]);
    render(<ChallengeMatching challengeId="ch-1" />);
    const fila = await screen.findByTestId("cand-cand-1");
    fireEvent.click(within(fila).getByRole("button", { name: /invitar de nuevo/i }));
    await waitFor(() => expect(invitar).toHaveBeenCalledWith("cand-1"));
  });

  it("y si la rechazaron, también", async () => {
    candidatos.mockResolvedValue([invitado("rechazada") as never]);
    render(<ChallengeMatching challengeId="ch-1" />);
    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).getByRole("button", { name: /invitar de nuevo/i })).toBeDefined();
  });

  it("con una invitación viva NO se ofrece volver a invitar", async () => {
    candidatos.mockResolvedValue([invitado("enviada") as never]);
    render(<ChallengeMatching challengeId="ch-1" />);
    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).queryByRole("button", { name: /invitar de nuevo/i })).toBeNull();
  });

  it("sin id de invitación no se ofrece responder: la ruta va por identificador", async () => {
    // Si el API dejara de mandarlo, un botón que no puede funcionar es peor que
    // ningún botón.
    candidatos.mockResolvedValue([
      cand({
        status: "en_shortlist",
        shortlistedAt: "2026-09-05T01:00:00.000Z",
        invitationStatus: "enviada",
      }) as never,
    ]);
    render(<ChallengeMatching challengeId="ch-1" />);
    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).queryByRole("button", { name: /aceptó/i })).toBeNull();
  });

  it('«Invitación enviada» lleva role="status" (#345)', async () => {
    candidatos.mockResolvedValue([
      cand({
        status: "en_shortlist",
        shortlistedAt: "2026-09-05T01:00:00.000Z",
        invitationStatus: null,
      }) as never,
    ]);
    invitar.mockResolvedValue({ id: "inv-1", status: "enviada" } as never);
    render(<ChallengeMatching challengeId="ch-1" />);
    const fila = await screen.findByTestId("cand-cand-1");
    fireEvent.click(within(fila).getByRole("button", { name: /invitar/i }));
    const aviso = await screen.findByRole("status");
    expect(aviso.textContent).toContain("Invitación enviada.");
  });
});

describe("ChallengeMatching — la lista de compatibles no corta en silencio", () => {
  // El API topa la búsqueda de compatibles en 50 (match.service.ts) y no manda
  // un total. Antes del 14-09-2026 la pantalla pintaba las 50 y callaba:
  // cincuenta de cincuenta y cincuenta de doscientas se leen igual, y un gestor
  // concluye que no hay más capacidad para su desafío. Es la familia del corte
  // mudo, y esta pantalla era la que faltaba de la tanda.
  const compat = (i: number) => ({
    capabilityId: `cap-${i}`,
    title: `Capacidad ${i}`,
    organizationName: "Agrícola Las Vegas Ltda.",
    description: null,
    validationStatus: "validada",
  });

  it("al llegar al tope de 50 avisa de que puede haber más", async () => {
    candidatos.mockResolvedValue([]);
    compatibles.mockResolvedValue(
      Array.from({ length: 50 }, (_, i) => compat(i)) as never,
    );
    render(<ChallengeMatching challengeId="ch-1" />);

    // Las compatibles se cargan al buscar, no al montar.
    fireEvent.click(await screen.findByRole("button", { name: /^buscar$/i }));

    // El aviso de ListaCortada con total desconocido: «Se muestran las primeras 50».
    expect(await screen.findByText(/se muestran las primeras 50/i)).toBeDefined();
  });

  it("por debajo del tope NO avisa: decir «puede faltar» cuando están todas es ruido", async () => {
    candidatos.mockResolvedValue([]);
    compatibles.mockResolvedValue(
      Array.from({ length: 49 }, (_, i) => compat(i)) as never,
    );
    render(<ChallengeMatching challengeId="ch-1" />);

    // Las compatibles se cargan al buscar, no al montar.
    fireEvent.click(await screen.findByRole("button", { name: /^buscar$/i }));

    // Señal de que la lista está pintada: 49 botones «Proponer como candidata»,
    // uno por fila. Más robusta que buscar el título, que va troceado en varios
    // nodos de texto dentro del mismo span. Sin esta espera, la ausencia del
    // aviso se afirmaría antes de que la búsqueda termine y pasaría por accidente.
    const filas = await screen.findAllByRole("button", { name: /proponer como candidata/i });
    expect(filas).toHaveLength(49);
    expect(screen.queryByText(/se muestran las primeras/i)).toBeNull();
  });
});
