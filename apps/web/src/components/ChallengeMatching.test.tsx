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
import userEvent from "@testing-library/user-event";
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
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);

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
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);

    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).getByRole("button", { name: /invitar/i })).toBeDefined();
  });

  it("marca de dónde salió el candidato: la IA propone, no decide", async () => {
    candidatos.mockResolvedValue([cand({ origin: "ia" }) as never]);
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).getByText(/sugerido por IA/i)).toBeDefined();
  });

  it("el fundamento se muestra siempre: es lo que permite discutir el match", async () => {
    candidatos.mockResolvedValue([cand() as never]);
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).getByText(/planta de frío a 40 km/)).toBeDefined();
  });

  it("un descartado muestra su motivo y no ofrece ninguna acción", async () => {
    candidatos.mockResolvedValue([
      cand({ status: "descartado", discardedReason: "Sin capacidad en temporada alta." }) as never,
    ]);
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);

    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).getByText(/Sin capacidad en temporada alta/)).toBeDefined();
    expect(within(fila).queryByRole("button", { name: /lista corta/i })).toBeNull();
    expect(within(fila).queryByRole("button", { name: /invitar/i })).toBeNull();
  });

  it("caduca las vencidas al abrir, antes de pintar los estados", async () => {
    // Sin esto, una invitación vencida hace semanas se mostraría como «enviada»
    // y alguien esperaría una respuesta que ya no puede llegar.
    candidatos.mockResolvedValue([]);
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    // #368: las de ESE desafío, por la ruta que alcanza lo que la Secretaría
    // Técnica envió en nombre de la empresa.
    await waitFor(() => expect(caducar).toHaveBeenCalledWith("ch-1"));
    expect(candidatos).toHaveBeenCalled();
  });

  it("si caducar falla, la lista se muestra igual", async () => {
    // Es una tarea de mantenimiento: que falle no puede dejar la pantalla en
    // blanco.
    caducar.mockImplementation(() => Promise.reject(new Error("sin permiso")));
    candidatos.mockResolvedValue([cand() as never]);
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    expect(await screen.findByTestId("cand-cand-1")).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("el error del API se muestra tal cual, no se reescribe", async () => {
    candidatos.mockImplementation(() =>
      Promise.reject(new Error("No se pudieron cargar los candidatos.")),
    );
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    const aviso = await screen.findByRole("alert");
    expect(aviso.textContent).toContain("No se pudieron cargar los candidatos.");
  });

  it("sin candidatos explica el camino, sin parecer un error", async () => {
    candidatos.mockResolvedValue([]);
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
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

    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    const fila = await screen.findByTestId("cand-cand-1");
    const boton = within(fila).getByRole("button", { name: /invitar/i });
    fireEvent.click(boton);
    fireEvent.click(boton);

    expect(invitar).toHaveBeenCalledTimes(1);
    expect((boton as HTMLButtonElement).disabled, "y mientras tanto no admite otro").toBe(true);
  });

  /*
   * I-19 (#357, concilio del 14-10-2026; interina a ratificar por el dueño).
   * SÓLO RESPONDE LA INVITADA. Hasta ese día, con la invitación enviada, quien
   * invita tenía «Registrar que aceptó» y «Registrar que rechazó» (con una nota
   * opcional) para anotar la respuesta que le dieron por otro medio. El API
   * responde ahora 403 a eso, y la pantalla no lo ofrece: dice en texto quién
   * responde, para que una invitación «enviada» sin ninguna acción no se lea
   * como un fallo de la pantalla.
   */
  describe("I-19: quien invita no registra la respuesta de la invitada", () => {
    it("con la invitación enviada NO se ofrece registrar la respuesta: dice que la responde la organización invitada", async () => {
      candidatos.mockResolvedValue([invitado("enviada") as never]);
      render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
      const fila = await screen.findByTestId("cand-cand-1");
      expect(within(fila).queryByRole("button", { name: /Registrar que/ })).toBeNull();
      expect(within(fila).queryByRole("button", { name: /aceptó|rechazó|rechazo/i })).toBeNull();
      expect(within(fila).queryByLabelText(/Qué dijeron al rechazar/)).toBeNull();
      expect(fila.textContent).toContain("La responde la organización invitada");
      // Con la invitación viva no hay ninguna acción en la fila: ni responder,
      // ni volver a invitar.
      expect(within(fila).queryAllByRole("button")).toHaveLength(0);
      expect(responder).not.toHaveBeenCalled();
    });

    it("el texto no promete lo que no pasa: no dice que quien invita la registre, ni nombra a nadie", async () => {
      candidatos.mockResolvedValue([invitado("enviada") as never]);
      render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
      const fila = await screen.findByTestId("cand-cand-1");
      expect(fila.textContent).not.toMatch(/registra(r|rá)? (la|su) respuesta|anota(r|rá)?/i);
      expect(fila.textContent).not.toMatch(/María|Rodrigo|@/);
    });

    it("sólo con la invitación enviada: con la respuesta dada, el texto ya no está", async () => {
      for (const estado of ["aceptada", "rechazada", "expirada"]) {
        candidatos.mockResolvedValue([{ ...invitado(estado), invitationRespondedBy: "invited" } as never]);
        const vista = render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
        const fila = await screen.findByTestId("cand-cand-1");
        expect(fila.textContent, estado).not.toContain("La responde la organización invitada");
        vista.unmount();
      }
    });

    it("axe sin violaciones con la invitación enviada", async () => {
      candidatos.mockResolvedValue([invitado("enviada") as never]);
      const vista = render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
      await screen.findByTestId("cand-cand-1");
      expect(await axe(vista.container)).toHaveNoViolations();
    });

    /*
     * B del CONTRA de #357. La invitación que la organización se hizo A SÍ
     * MISMA no tenía salida: la fila decía «La responde la organización
     * invitada», que es ella, y no ofrecía nada; la lista de recibidas aparta
     * las propias. El API la deja responder; la pantalla, ahora también. Lo
     * decide el dato del servidor, no un nombre.
     */
    describe("la invitación a sí misma sí se responde desde aquí", () => {
      const aSiMisma = () => ({ ...invitado("enviada"), invitationToOwnOrganization: true });

      it("ofrece Aceptar y Rechazar, dice por qué, y llama al API con su id", async () => {
        candidatos.mockResolvedValue([aSiMisma() as never]);
        responder.mockResolvedValue({ id: "inv-1", status: "aceptada" } as never);
        render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
        const fila = await screen.findByTestId("cand-cand-1");
        expect(fila.textContent).toContain("Tu organización se invitó a sí misma: la respondes tú.");
        expect(fila.textContent).not.toContain("La responde la organización invitada");
        fireEvent.click(within(fila).getByRole("button", { name: "Aceptar la invitación" }));
        await waitFor(() => expect(responder).toHaveBeenCalledWith("inv-1", "aceptada"));
        expect(await screen.findByRole("status")).toHaveProperty("textContent", "Invitación aceptada.");
      });

      it("rechazar llama al API con «rechazada»", async () => {
        candidatos.mockResolvedValue([aSiMisma() as never]);
        responder.mockResolvedValue({ id: "inv-1", status: "rechazada" } as never);
        render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
        const fila = await screen.findByTestId("cand-cand-1");
        fireEvent.click(within(fila).getByRole("button", { name: "Rechazar la invitación" }));
        await waitFor(() => expect(responder).toHaveBeenCalledWith("inv-1", "rechazada"));
      });

      it("sin el dato del servidor (o en false) NO se ofrece: sólo quien se invitó a sí misma responde", async () => {
        for (const valor of [false, undefined]) {
          candidatos.mockResolvedValue([{ ...invitado("enviada"), invitationToOwnOrganization: valor } as never]);
          const vista = render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
          const fila = await screen.findByTestId("cand-cand-1");
          expect(within(fila).queryAllByRole("button"), String(valor)).toHaveLength(0);
          expect(fila.textContent).toContain("La responde la organización invitada");
          vista.unmount();
        }
      });

      it("con la respuesta dada ya no ofrece responder", async () => {
        candidatos.mockResolvedValue([
          { ...invitado("aceptada"), invitationToOwnOrganization: true, invitationRespondedBy: "inviter" } as never,
        ]);
        render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
        const fila = await screen.findByTestId("cand-cand-1");
        expect(within(fila).queryByRole("button", { name: /Aceptar la invitación|Rechazar la invitación/ })).toBeNull();
      });

      it("teclado: «Aceptar» va antes que «Rechazar», los dos en el orden de tabulación, y el texto no", async () => {
        candidatos.mockResolvedValue([aSiMisma() as never]);
        render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
        const fila = await screen.findByTestId("cand-cand-1");
        const texto = within(fila).getByText(/Tu organización se invitó a sí misma/);
        const aceptar = within(fila).getByRole("button", { name: "Aceptar la invitación" });
        const rechazar = within(fila).getByRole("button", { name: "Rechazar la invitación" });
        const SIGUE = Node.DOCUMENT_POSITION_FOLLOWING;
        expect(texto.compareDocumentPosition(aceptar) & SIGUE).toBe(SIGUE);
        expect(aceptar.compareDocumentPosition(rechazar) & SIGUE).toBe(SIGUE);
        expect(texto.hasAttribute("tabindex")).toBe(false);
        expect(aceptar.getAttribute("tabindex")).not.toBe("-1");
        expect(rechazar.getAttribute("tabindex")).not.toBe("-1");
      });

      it("axe sin violaciones con los botones de la invitación a sí misma", async () => {
        candidatos.mockResolvedValue([aSiMisma() as never]);
        const vista = render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
        await screen.findByTestId("cand-cand-1");
        expect(await axe(vista.container)).toHaveNoViolations();
      });
    });

    it("teclado: el texto no entra en el orden de tabulación", async () => {
      candidatos.mockResolvedValue([invitado("enviada") as never]);
      render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
      const fila = await screen.findByTestId("cand-cand-1");
      const texto = within(fila).getByText(/La responde la organización invitada/);
      expect(texto.hasAttribute("tabindex")).toBe(false);
      expect(texto.tagName).not.toBe("BUTTON");
    });
  });

  /*
   * W-1 del CONTRA (#343). Un 409 dice que lo que la pantalla enseña YA NO ES
   * VERDAD: por ejemplo, el candidato ya tenía una invitación en curso. Hasta
   * el 13-10-2026 la pantalla pintaba la frase del servidor —«vuelve a cargar
   * los candidatos del desafío para ver cómo quedó»— y dejaba la fila como
   * estaba. Recargar era cosa de la persona, y no había con qué: sólo F5.
   * (Hasta I-19 se medía también con «Registrar que aceptó»; ese botón ya no
   * existe y la regla se mide con «Invitar».)
   */
  describe("tras un 409 se recargan los candidatos (W-1)", () => {
    const conflicto = (mensaje: string) => Object.assign(new Error(mensaje), { status: 409, code: "VT_CONFLICT" });
    const EN_CURSO = "Ese candidato ya tiene una invitación en curso.";
    const enListaCorta = () => cand({ status: "en_shortlist", shortlistedAt: "2026-09-05T01:00:00.000Z" });

    it("al invitar: si el candidato ya tenía una invitación en curso, recarga y deja de ofrecer «Invitar»", async () => {
      candidatos.mockResolvedValueOnce([enListaCorta() as never]).mockResolvedValue([invitado("enviada") as never]);
      invitar.mockRejectedValue(conflicto(EN_CURSO));

      render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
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
      candidatos.mockResolvedValue([enListaCorta() as never]);
      invitar.mockRejectedValue(
        Object.assign(new Error("El servidor no pudo atender la solicitud en este momento."), { status: 503 }),
      );

      render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
      const fila = await screen.findByTestId("cand-cand-1");
      fireEvent.click(within(fila).getByRole("button", { name: "Invitar a colaborar" }));

      await screen.findByRole("alert");
      // Se espera a que la acción termine (el botón vuelve a habilitarse) antes
      // de contar: si no, «una sola llamada» se afirmaría demasiado pronto.
      await waitFor(() =>
        expect(
          (within(fila).getByRole("button", { name: "Invitar a colaborar" }) as HTMLButtonElement).disabled,
        ).toBe(false),
      );
      expect(candidatos).toHaveBeenCalledTimes(1);
    });

    it("si la recarga tras el 409 falla, la frase del servidor se queda y la pantalla no se rompe", async () => {
      candidatos
        .mockResolvedValueOnce([enListaCorta() as never])
        .mockRejectedValue(new Error("No se pudo conectar con el servidor."));
      invitar.mockRejectedValue(conflicto(EN_CURSO));

      render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
      const fila = await screen.findByTestId("cand-cand-1");
      fireEvent.click(within(fila).getByRole("button", { name: "Invitar a colaborar" }));

      await waitFor(() => expect(candidatos).toHaveBeenCalledTimes(2));
      // Lo que se dice es lo que pasó con la acción, no el fallo de la relectura.
      expect(screen.getByRole("alert").textContent).toBe(EN_CURSO);
      expect(screen.getByTestId("cand-cand-1")).toBeDefined();
      await waitFor(() =>
        expect(
          (within(screen.getByTestId("cand-cand-1")).getByRole("button", { name: "Invitar a colaborar" }) as HTMLButtonElement)
            .disabled,
        ).toBe(false),
      );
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
      render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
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
      render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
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
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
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
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    const fila = await screen.findByTestId("cand-cand-1");
    fireEvent.click(within(fila).getByRole("button", { name: /invitar de nuevo/i }));
    await waitFor(() => expect(invitar).toHaveBeenCalledWith("cand-1"));
  });

  it("y si la rechazaron, también", async () => {
    candidatos.mockResolvedValue([invitado("rechazada") as never]);
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).getByRole("button", { name: /invitar de nuevo/i })).toBeDefined();
  });

  it("con una invitación viva NO se ofrece volver a invitar", async () => {
    candidatos.mockResolvedValue([invitado("enviada") as never]);
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).queryByRole("button", { name: /invitar de nuevo/i })).toBeNull();
  });

  it("sin id de invitación tampoco hay acción, y se dice igual quién responde (I-19)", async () => {
    // Hasta I-19 esto medía que sin id no se ofrecieran los botones de
    // responder. Ya no existen; lo que queda es que el texto no depende del id.
    candidatos.mockResolvedValue([
      cand({
        status: "en_shortlist",
        shortlistedAt: "2026-09-05T01:00:00.000Z",
        invitationStatus: "enviada",
      }) as never,
    ]);
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).queryAllByRole("button")).toHaveLength(0);
    expect(fila.textContent).toContain("La responde la organización invitada");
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
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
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
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);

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
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);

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

/**
 * #352 (decisión del dueño del 13-10-2026, L-214). La empresa dueña ve la lista
 * corta y el estado de cada invitación; quien busca, propone, decide e invita es
 * la Secretaría Técnica. El modo lo elige la ficha con lo que manda el servidor
 * (`matchingAccess`); aquí se mide qué pinta cada modo.
 */
describe("ChallengeMatching — #352, la empresa en lectura", () => {
  const propuesto = cand({ id: "c-prop", capabilityTitle: "Propuesta sin decidir", status: "propuesto" });
  const descartado = cand({
    id: "c-desc",
    capabilityTitle: "Descartada",
    status: "descartado",
    discardedReason: "Sin capacidad en temporada alta.",
  });
  const enLista = cand({
    id: "c-lista",
    capabilityTitle: "Laboratorio de poscosecha",
    status: "en_shortlist",
    shortlistedAt: "2026-10-12T12:00:00.000Z",
  });
  const enListaInvitado = cand({
    id: "c-inv",
    capabilityTitle: "Planta de procesos",
    status: "en_shortlist",
    shortlistedAt: "2026-10-12T12:00:00.000Z",
    invitationId: "inv-9",
    invitationStatus: "enviada",
  });

  it("pinta SÓLO la lista corta: ni los propuestos ni los descartados", async () => {
    candidatos.mockResolvedValue([propuesto, descartado, enLista, enListaInvitado] as never);
    render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
    const lista = await screen.findByRole("list", { name: "Lista corta del desafío" });
    expect(within(lista).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByTestId("cand-c-prop")).toBeNull();
    expect(screen.queryByTestId("cand-c-desc")).toBeNull();
    expect(screen.queryByText(/Sin capacidad en temporada alta/)).toBeNull();
  });

  it("sin proponer, pasar a lista corta, descartar ni invitar; y sin buscador", async () => {
    candidatos.mockResolvedValue([propuesto, enLista, cand({ ...enListaInvitado, invitationStatus: "rechazada" })] as never);
    render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
    await screen.findByRole("list", { name: "Lista corta del desafío" });
    for (const nombre of [/lista corta/i, /descartar/i, /invitar/i, /proponer/i, /^buscar$/i]) {
      expect(screen.queryByRole("button", { name: nombre }), String(nombre)).toBeNull();
    }
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByLabelText(/Buscar capacidades/)).toBeNull();
    expect(compatibles).not.toHaveBeenCalled();
  });

  it("dice el estado de cada invitación, y cuándo todavía no hay", async () => {
    candidatos.mockResolvedValue([enLista, enListaInvitado] as never);
    render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
    expect(within(await screen.findByTestId("cand-c-lista")).getByText(/todavía sin invitación/)).toBeDefined();
    const invitada = screen.getByTestId("cand-c-inv");
    expect(within(invitada).getByText(/invitación enviada/i)).toBeDefined();
    expect(within(invitada).getByText(/La responde la organización invitada/)).toBeDefined();
  });

  it("vacío: quién lo mueve y qué hacer si nadie lo mueve, sin parecer un error", async () => {
    candidatos.mockResolvedValue([propuesto, descartado] as never);
    render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
    expect(await screen.findByText("Todavía no hay nadie en la lista corta")).toBeDefined();
    expect(screen.getByText(/Cuando la Secretaría Técnica pase una capacidad a la lista corta/)).toBeDefined();
    expect(screen.getByText(/pídesela a la administración de la plataforma/)).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
    // Y no el vacío de quien gestiona, que manda a buscar abajo.
    expect(screen.queryByText(/Busca capacidades abajo/)).toBeNull();
  });

  it("H2: en lectura NO caduca invitaciones al abrir (es una escritura de quien gestiona)", async () => {
    candidatos.mockResolvedValue([enLista] as never);
    render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
    await screen.findByTestId("cand-c-lista");
    expect(caducar).not.toHaveBeenCalled();
  });

  it("y en gestión sí, como siempre", async () => {
    candidatos.mockResolvedValue([enLista] as never);
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    await screen.findByTestId("cand-c-lista");
    expect(caducar).toHaveBeenCalledTimes(1);
    expect(caducar).toHaveBeenCalledWith("ch-1");
  });

  it("#368 O2: la empresa en lectura lee «vencida» la que el API proyecta vencida, y no se le ofrece responderla aunque sea suya", async () => {
    candidatos.mockResolvedValue([{ ...invitado("expirada"), invitationToOwnOrganization: true }] as never);
    render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).getByText(/invitación vencida/)).toBeDefined();
    expect(within(fila).queryByRole("button", { name: /Aceptar la invitación|Rechazar la invitación|Invitar de nuevo/ })).toBeNull();
    expect(caducar).not.toHaveBeenCalled();
  });

  it("#368: la vencida, ya materializada, llega «expirada» y se ofrece «Invitar de nuevo»; mientras figure «enviada», no", async () => {
    // El síntoma de #368: la Secretaría Técnica veía «enviada» una invitación
    // vencida que envió en nombre de la empresa, porque nadie la materializaba,
    // y la fila no le ofrecía volver a invitar. Caducar va ANTES de listar.
    candidatos.mockResolvedValue([invitado("expirada")] as never);
    const { unmount } = render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    const fila = await screen.findByTestId("cand-cand-1");
    expect(within(fila).getByRole("button", { name: "Invitar de nuevo" })).toBeDefined();
    expect(caducar.mock.invocationCallOrder[0]).toBeLessThan(candidatos.mock.invocationCallOrder[0]);
    unmount();

    candidatos.mockResolvedValue([invitado("enviada")] as never);
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    const sinCaducar = await screen.findByTestId("cand-cand-1");
    expect(within(sinCaducar).queryByRole("button", { name: "Invitar de nuevo" })).toBeNull();
  });

  for (const [codigo, frase, queHacer] of [
    [403, "Tu rol en esta organización no puede ver la lista corta de este desafío.", "pide a la administración de la plataforma"],
    [404, "La lista corta de este desafío ya no está disponible para tu organización.", "Vuelve a Desafíos"],
  ] as const) {
    it(`H3: un ${codigo} en lectura dice qué pasó y qué hacer, sin «Reintentar» ni el texto del servidor`, async () => {
      candidatos.mockRejectedValue(Object.assign(new Error("SELECT * FROM match_candidate"), { status: codigo }));
      render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
      const aviso = await screen.findByRole("alert");
      expect(aviso.textContent).toContain(frase);
      expect(aviso.textContent).toContain(queHacer);
      expect(aviso.textContent).not.toContain("SELECT");
      expect(screen.queryByRole("button", { name: /reintentar/i })).toBeNull();
    });
  }

  it("H3: un 500 en lectura sí ofrece reintentar", async () => {
    candidatos.mockRejectedValue(Object.assign(new Error("Falló el servidor."), { status: 500 }));
    render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
    expect(await screen.findByRole("button", { name: /reintentar/i })).toBeDefined();
  });

  it("carga: lo dice con su propio nombre", async () => {
    candidatos.mockImplementation(() => new Promise(() => undefined));
    render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
    expect(await screen.findByText("Cargando la lista corta…")).toBeDefined();
  });

  it("error: qué pasó y cómo reintentar, no un «no hay»", async () => {
    candidatos.mockRejectedValueOnce(new Error("sin red"));
    render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
    expect(await screen.findByText(/No se pudo cargar la lista corta de este desafío/)).toBeDefined();
    expect(screen.getByRole("button", { name: /reintentar|volver a intentar/i })).toBeDefined();
    expect(screen.queryByText("Todavía no hay nadie en la lista corta")).toBeNull();
  });

  it("si la invitación es para su propia organización, la responde: es la invitada (I-19)", async () => {
    candidatos.mockResolvedValue([
      cand({ ...enListaInvitado, invitationToOwnOrganization: true }),
    ] as never);
    render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
    const fila = await screen.findByTestId("cand-c-inv");
    expect(within(fila).getByText("Esta invitación es para tu organización: la respondes tú.")).toBeDefined();
    expect(within(fila).getByRole("button", { name: "Aceptar la invitación" })).toBeDefined();
    expect(within(fila).getByRole("button", { name: "Rechazar la invitación" })).toBeDefined();
  });

  it("teclado: con la invitación propia, el Tab recorre sus dos respuestas en orden y nada más", async () => {
    candidatos.mockResolvedValue([
      enLista,
      cand({ ...enListaInvitado, invitationToOwnOrganization: true }),
    ] as never);
    const user = userEvent.setup();
    render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
    await screen.findByTestId("cand-c-inv");
    await user.tab();
    expect(document.activeElement?.textContent).toBe("Aceptar la invitación");
    await user.tab();
    expect(document.activeElement?.textContent).toBe("Rechazar la invitación");
    await user.tab();
    expect(document.activeElement).toBe(document.body);
  });

  it("axe sin violaciones, con lista y vacía", async () => {
    candidatos.mockResolvedValue([enLista, enListaInvitado] as never);
    const llena = render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
    await screen.findByTestId("cand-c-inv");
    expect(await axe(llena.container)).toHaveNoViolations();
    llena.unmount();

    candidatos.mockResolvedValue([]);
    const vacia = render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
    await screen.findByText("Todavía no hay nadie en la lista corta");
    expect(await axe(vacia.container)).toHaveNoViolations();
  });
});

/*
 * #384 (I-33, opción B; concilio del 15-10-2026). El conflicto de la Secretaría
 * Técnica oferente se hace visible: la marca «Propuesta por la propia
 * Secretaría Técnica, que es también la oferente» acompaña al candidato cuya
 * capacidad es de quien gestiona el matching. La pinta quien gestiona y la
 * empresa que decide; sin el dato del servidor (`offeredByManager`) no se
 * dice nada.
 */
describe("ChallengeMatching — #384, la marca de la Secretaría Técnica oferente", () => {
  const propia = cand({
    id: "c-propia",
    capabilityTitle: "Mesa técnica regional",
    status: "en_shortlist",
    shortlistedAt: "2026-10-15T12:00:00.000Z",
    offeredByManager: true,
  });
  const ajena = cand({
    id: "c-ajena",
    capabilityTitle: "Laboratorio de poscosecha",
    status: "en_shortlist",
    shortlistedAt: "2026-10-15T12:00:00.000Z",
    offeredByManager: false,
  });

  it("la empresa en lectura ve la marca en el candidato propio de la Secretaría Técnica", async () => {
    candidatos.mockResolvedValue([propia, ajena] as never);
    render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
    const fila = await screen.findByTestId("cand-c-propia");
    expect(
      within(fila).getByText(/Propuesta por la propia Secretaría Técnica, que es también la oferente/),
    ).toBeDefined();
    // Y no la ve en el de capacidad ajena.
    expect(within(screen.getByTestId("cand-c-ajena")).queryByText(/también la oferente/)).toBeNull();
  });

  it("sin el dato —un API anterior— no se dice nada", async () => {
    candidatos.mockResolvedValue([ajena] as never);
    render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
    await screen.findByTestId("cand-c-ajena");
    expect(screen.queryByText(/también la oferente/)).toBeNull();
  });

  it("quien gestiona la ve igual al proponer y al invitar: la calcula el servidor para quien lee", async () => {
    candidatos.mockResolvedValue([propia] as never);
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    const fila = await screen.findByTestId("cand-c-propia");
    expect(
      within(fila).getByText(/Propuesta por la propia Secretaría Técnica, que es también la oferente/),
    ).toBeDefined();
  });

  it("la marca no bloquea las acciones de la fila", async () => {
    candidatos.mockResolvedValue([propia] as never);
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    const fila = await screen.findByTestId("cand-c-propia");
    expect(within(fila).getByText(/también la oferente/)).toBeDefined();
    expect(within(fila).getByRole("button", { name: "Invitar a colaborar" })).toBeDefined();
  });

  it("axe sin violaciones con la marca pintada", async () => {
    candidatos.mockResolvedValue([propia] as never);
    const { container } = render(<ChallengeMatching challengeId="ch-1" modo="lectura" />);
    await screen.findByTestId("cand-c-propia");
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("ChallengeMatching — #352, quien gestiona tiene la herramienta completa", () => {
  it("ve propuestos, lista corta y descartados, con sus acciones y el buscador", async () => {
    candidatos.mockResolvedValue([
      cand({ id: "c-prop", status: "propuesto" }),
      cand({ id: "c-lista", status: "en_shortlist", shortlistedAt: "2026-10-12T12:00:00.000Z" }),
      cand({ id: "c-desc", status: "descartado", discardedReason: "No calza." }),
    ] as never);
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    const lista = await screen.findByRole("list", { name: "Candidatos del desafío" });
    expect(within(lista).getAllByRole("listitem")).toHaveLength(3);
    const prop = screen.getByTestId("cand-c-prop");
    expect(within(prop).getByRole("button", { name: "Pasar a lista corta" })).toBeDefined();
    expect(within(prop).getByRole("button", { name: "Descartar" })).toBeDefined();
    expect(within(screen.getByTestId("cand-c-lista")).getByRole("button", { name: "Invitar a colaborar" })).toBeDefined();
    expect(document.getElementById("match-buscar")).not.toBeNull();
  });

  it("teclado: el Tab sigue el orden visual, de la fila al buscador", async () => {
    candidatos.mockResolvedValue([cand({ id: "c-prop", status: "propuesto" })] as never);
    const user = userEvent.setup();
    render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    await screen.findByTestId("cand-c-prop");
    const orden: string[] = [];
    for (let i = 0; i < 4; i++) {
      await user.tab();
      const el = document.activeElement as HTMLElement;
      orden.push(el.tagName === "INPUT" ? `#${el.id}` : (el.textContent ?? "").trim());
    }
    expect(orden).toEqual(["Pasar a lista corta", "Descartar", "#match-buscar", "Buscar"]);
  });

  it("axe sin violaciones", async () => {
    candidatos.mockResolvedValue([cand({ id: "c-prop", status: "propuesto" })] as never);
    const { container } = render(<ChallengeMatching challengeId="ch-1" modo="gestion" />);
    await screen.findByTestId("cand-c-prop");
    expect(await axe(container)).toHaveNoViolations();
  });
});
