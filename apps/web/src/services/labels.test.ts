import { organizationKindLabel } from './labels';
import { describe, it, expect } from "vitest";
import {
  auditEventLabel,
  conPunto,
  lecturaDeQuienRevisa,
  needStatusLabel,
  quienVeElDesafio,
  quienVeElDesafioAjeno,
  quienVeLaNecesidad,
  receivedInvitationStatusLabel,
  visibilityLabel,
} from "./labels";

/*
 * H-04 de ui-ux (#343). El estado de una invitación RECIBIDA se pinta en una
 * insignia junto al botón de responder. Las demás etiquetas de este fichero
 * devuelven el valor crudo cuando no lo conocen; ésta no puede.
 */
describe("estado de una invitación recibida", () => {
  it("las dos que el contrato entrega se dicen como lo que hay que hacer con ellas", () => {
    expect(receivedInvitationStatusLabel("enviada")).toBe("Por responder");
    expect(receivedInvitationStatusLabel("aceptada")).toBe("Aceptada");
  });

  it("las dos que no entrega también tienen nombre, por si un día llegan", () => {
    expect(receivedInvitationStatusLabel("rechazada")).toBe("Rechazada");
    expect(receivedInvitationStatusLabel("expirada")).toBe("Vencida");
  });

  it("un estado que no conoce NO se pinta con su código: se dice que no se reconoce", () => {
    for (const crudo of ["retirada", "RETIRED", "withdrawn", "en_revision", "", "42"]) {
      expect(receivedInvitationStatusLabel(crudo), crudo).toBe("Estado no reconocido");
    }
  });

  it("ni cae en una propiedad heredada del objeto: «constructor» no es un estado", () => {
    // El mapa es un objeto: sin cuidado, `mapa["constructor"]` es una función.
    for (const heredada of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      expect(receivedInvitationStatusLabel(heredada), heredada).toBe("Estado no reconocido");
    }
  });
});

describe("etiquetas de producto", () => {
  it("traduce estados de need sin inventar ids", () => {
    expect(needStatusLabel("draft")).toBe("Borrador");
    expect(needStatusLabel("converted")).toBe("Convertida");
    expect(needStatusLabel("desconocido")).toBe("desconocido");
  });

  it("enuncia quién ve un borrador privado y no menciona ST", () => {
    expect(visibilityLabel("private")).toMatch(/solo tu organización/i);
    expect(visibilityLabel("private")).not.toMatch(/Secretaría Técnica/);
  });

  /*
   * Desde que enviar a revisión comparte el desafío con la Secretaría Técnica,
   * «solo tu organización» sólo es verdad de un borrador. Quien revisa lee todo
   * desafío que ya no es borrador —enviado, admisible, publicado o cerrado— y
   * la necesidad de la que nació.
   */
  describe("quién ve un desafío propio", () => {
    const privado = (status: string) => quienVeElDesafio({ status, visibility: "private" });

    it("un borrador es sólo de la organización", () => {
      expect(privado("draft")).toBe("Privada · solo tu organización");
    });

    it("enviado: también lo lee la Secretaría Técnica, que lo está revisando", () => {
      expect(privado("submitted")).toBe(
        "Tu organización y la Secretaría Técnica, que revisa su admisibilidad",
      );
    });

    it("ya revisado o cerrado: lo sigue leyendo, sin poder cambiarlo", () => {
      for (const estado of ["admissible", "closed"]) {
        expect(privado(estado), estado).toBe(
          "Tu organización y la Secretaría Técnica, que lo lee sin poder cambiarlo",
        );
        expect(privado(estado), estado).not.toMatch(/solo tu organización/i);
      }
    });

    it("sin `visibleTo` (un API anterior a la 0089) un publicado nombra el valor guardado, como antes", () => {
      expect(quienVeElDesafio({ status: "published", visibility: "ecosystem" })).toBe("Ecosistema");
    });
  });

  /*
   * 0089 (#343). El criterio de la issue: la pantalla deja de decir
   * «Visibilidad: Ecosistema» y dice quién puede verlo. Enviar a matching pone
   * `visibility = 'ecosystem'` y ninguna política consulta esa columna; quién
   * lo lee lo calcula el servidor y viaja en `visibleTo`.
   */
  describe("quién ve un desafío propio, cuando lo dice el servidor (visibleTo)", () => {
    const publicado = (visibleTo: {
      owner: true;
      admissibilityReviewer: boolean;
      invitedOrganizations: number | null;
    }) => quienVeElDesafio({ status: "published", visibility: "ecosystem", visibleTo });

    it("publicado y sin invitadas: su organización y la Secretaría Técnica, no «Ecosistema»", () => {
      const texto = publicado({ owner: true, admissibilityReviewer: true, invitedOrganizations: 0 });
      expect(texto).toBe("Tu organización y la Secretaría Técnica, que lo lee sin poder cambiarlo");
      expect(texto).not.toMatch(/ecosistema/i);
    });

    it("con una invitada lo dice en singular, y con varias en plural", () => {
      expect(publicado({ owner: true, admissibilityReviewer: true, invitedOrganizations: 1 })).toBe(
        "Tu organización, la Secretaría Técnica y 1 organización invitada a colaborar, que lo leen sin poder cambiarlo",
      );
      expect(publicado({ owner: true, admissibilityReviewer: true, invitedOrganizations: 3 })).toBe(
        "Tu organización, la Secretaría Técnica y 3 organizaciones invitadas a colaborar, que lo leen sin poder cambiarlo",
      );
    });

    it("invitadas sin quien revise: el verbo concuerda con cuántas son", () => {
      expect(publicado({ owner: true, admissibilityReviewer: false, invitedOrganizations: 1 })).toBe(
        "Tu organización y 1 organización invitada a colaborar, que lo lee sin poder cambiarlo",
      );
      expect(publicado({ owner: true, admissibilityReviewer: false, invitedOrganizations: 2 })).toBe(
        "Tu organización y 2 organizaciones invitadas a colaborar, que lo leen sin poder cambiarlo",
      );
    });

    it("si sólo lo lee su organización lo dice así, diga lo que diga la etiqueta guardada", () => {
      expect(publicado({ owner: true, admissibilityReviewer: false, invitedOrganizations: 0 })).toBe(
        "Privada · solo tu organización",
      );
    });

    it("`null` no es un número: a la dueña no se le afirma ninguna invitada", () => {
      // `null` es «no se informa» y sólo llega a quien lee desde fuera. Si un
      // día le llegara a la dueña, no se inventa una cifra.
      expect(publicado({ owner: true, admissibilityReviewer: true, invitedOrganizations: null })).toBe(
        "Tu organización y la Secretaría Técnica, que lo lee sin poder cambiarlo",
      );
    });

    it("enviado a revisión: manda `visibleTo`, y dice que la Secretaría Técnica lo está revisando", () => {
      expect(
        quienVeElDesafio({
          status: "submitted",
          visibility: "private",
          visibleTo: { owner: true, admissibilityReviewer: true, invitedOrganizations: 0 },
        }),
      ).toBe("Tu organización y la Secretaría Técnica, que revisa su admisibilidad");
    });

    it("un borrador sigue siendo sólo de su organización, también con `visibleTo`", () => {
      expect(
        quienVeElDesafio({
          status: "draft",
          visibility: "private",
          visibleTo: { owner: true, admissibilityReviewer: false, invitedOrganizations: 0 },
        }),
      ).toBe("Privada · solo tu organización");
    });
  });

  describe("quién ve un desafío de OTRA organización que ésta revisa", () => {
    const ajeno = { owner: true as const, admissibilityReviewer: true, invitedOrganizations: null };

    it("enviado a su revisión: su organización y quien revisa, sin cifra de invitadas", () => {
      const texto = quienVeElDesafioAjeno({ status: "submitted", visibility: "private", visibleTo: ajeno });
      expect(texto).toBe("Su organización y quien revisa su admisibilidad");
      expect(texto).not.toMatch(/\d/);
    });

    it("publicado: nombra la regla —las que su dueña invite— y no afirma cuántas, que no se le informa", () => {
      const texto = quienVeElDesafioAjeno({ status: "published", visibility: "ecosystem", visibleTo: ajeno });
      expect(texto).toBe(
        "Su organización, quien revisa su admisibilidad y las organizaciones que invite a colaborar",
      );
      expect(texto).not.toMatch(/ecosistema|\d/i);
    });

    it("cerrado: las invitadas dejan de leerlo, y no se las nombra", () => {
      expect(quienVeElDesafioAjeno({ status: "closed", visibility: "ecosystem", visibleTo: ajeno })).toBe(
        "Su organización y quien revisa su admisibilidad",
      );
    });

    it("sin `visibleTo` (un API anterior a la 0089): lo de antes", () => {
      expect(quienVeElDesafioAjeno({ status: "submitted", visibility: "private" })).toBe(
        "Su organización y quien revisa su admisibilidad",
      );
      expect(quienVeElDesafioAjeno({ status: "published", visibility: "ecosystem" })).toBe("Ecosistema");
    });
  });

  /*
   * M04. Los eventos de matching llevan el desafío como sujeto y salen en su
   * historial. Ninguno tenía etiqueta, y el de la respuesta a una invitación
   * llegó a ese historial con la 0089 (#343). Misma guarda que la de proyectos
   * (`labels-projects.test.ts`): no es una lista escrita a mano —ésa se queda
   * vieja el día que alguien añade un evento—, se leen los `eventType` del
   * servicio del API.
   */
  describe("etiquetas de eventos de matching", () => {
    it("traduce TODOS los eventos que el API emite desde match.service.ts", async () => {
      // Desde process.cwd(): vitest corre con apps/web como directorio de
      // trabajo, y bajo jsdom la url del módulo no es de esquema file.
      const { readFileSync } = await import("node:fs");
      const { resolve } = await import("node:path");
      const fuente = readFileSync(
        resolve(process.cwd(), "../api/src/modules/matching/match.service.ts"),
        "utf8",
      );
      const emitidos = [...new Set([...fuente.matchAll(/eventType:\s*"([A-Za-z]+)"/g)].map((m) => m[1]!))];

      // Cinco el 13-10-2026. Si el fichero se mueve o deja de emitir, falla en
      // vez de pasar sin haber leído nada.
      expect(emitidos.length, "no se leyó ningún evento: revisa la ruta").toBeGreaterThanOrEqual(5);
      expect(emitidos).toContain("CollaborationInvitationAnswered");
      for (const evento of emitidos) {
        expect(auditEventLabel(evento), evento).not.toBe(evento);
        // Ni el identificador ni nada que lo parezca: una etiqueta es una frase.
        expect(auditEventLabel(evento), evento).toMatch(/\s/);
      }
    });

    it("proponer y pasar a la lista corta no se llaman igual: son dos actos (RF-004)", () => {
      expect(auditEventLabel("MatchCandidateProposed")).not.toBe(
        auditEventLabel("MatchCandidateShortlisted"),
      );
    });

    it("la invitación a colaborar no se confunde con la invitación a una membresía", () => {
      expect(auditEventLabel("CollaborationInvitationSent")).toBe("Invitación a colaborar enviada");
      expect(auditEventLabel("CollaborationInvitationSent")).not.toBe(auditEventLabel("MembershipInvited"));
      expect(auditEventLabel("CollaborationInvitationAnswered")).toBe("Invitación a colaborar respondida");
    });
  });

  describe("quién ve una necesidad propia", () => {
    const need = { id: "n-1", status: "converted" };
    const hijo = (status: string) => ({ needId: "n-1", status });

    it("sin convertir no tiene desafío: sólo la organización, sin preguntar nada", () => {
      expect(lecturaDeQuienRevisa({ id: "n-1", status: "draft" }, null, false)).toBe("no");
      expect(lecturaDeQuienRevisa({ id: "n-1", status: "structured" }, null, false)).toBe("no");
    });

    it("convertida con su desafío en borrador: sólo la organización", () => {
      expect(lecturaDeQuienRevisa(need, [hijo("draft")], true)).toBe("no");
    });

    it("convertida con su desafío enviado, admisible, publicado o cerrado: la lee quien revisa", () => {
      for (const estado of ["submitted", "admissible", "published", "closed"]) {
        expect(lecturaDeQuienRevisa(need, [hijo(estado)], true), estado).toBe("si");
      }
    });

    it("el desafío de OTRA necesidad no cuenta", () => {
      expect(lecturaDeQuienRevisa(need, [{ needId: "n-2", status: "submitted" }], true)).toBe("no");
    });

    it("si no se pudo leer la lista de desafíos, o vino cortada, no se afirma ni lo uno ni lo otro", () => {
      expect(lecturaDeQuienRevisa(need, null, false)).toBe("sin-saber");
      expect(lecturaDeQuienRevisa(need, [], false)).toBe("sin-saber");
      expect(lecturaDeQuienRevisa(need, [hijo("draft")], false)).toBe("sin-saber");
      // Encontrado y enviado es una respuesta aunque la lista venga cortada.
      expect(lecturaDeQuienRevisa(need, [hijo("submitted")], false)).toBe("si");
    });

    it("cada respuesta tiene su texto, y el de la duda no promete privacidad", () => {
      const ver = (l: "si" | "no" | "sin-saber") => quienVeLaNecesidad({ visibility: "private" }, l);
      expect(ver("no")).toBe("Privada · solo tu organización");
      expect(ver("si")).toBe("Tu organización y la Secretaría Técnica, que la lee sin poder cambiarla");
      expect(ver("sin-saber")).toBe(
        "Tu organización; también la Secretaría Técnica si su desafío ya no está en borrador",
      );
      expect(ver("sin-saber")).not.toMatch(/solo tu organización/i);
    });

    /*
     * Decisión del dueño del 02-10-2026: la necesidad CONVERTIDA de una empresa
     * la leen además las universidades. La pantalla no sabe el tipo de la
     * organización activa, así que la condición va escrita.
     */
    it("CONVERTIDA nunca es «solo tu organización»: nombra a las universidades en las tres respuestas", () => {
      const ver = (l: "si" | "no" | "sin-saber") =>
        quienVeLaNecesidad({ visibility: "private", status: "converted" }, l);
      expect(ver("no")).toBe(
        "Tu organización y, si es una empresa, las universidades, que la leen sin poder cambiarla",
      );
      expect(ver("si")).toBe(
        "Tu organización, la Secretaría Técnica y, si es una empresa, las universidades, que la leen sin poder cambiarla",
      );
      expect(ver("sin-saber")).toBe(
        "Tu organización y, si es una empresa, las universidades; también la Secretaría Técnica si su desafío ya no está en borrador",
      );
      for (const l of ["si", "no", "sin-saber"] as const) {
        expect(ver(l), l).not.toMatch(/solo tu organización/i);
        expect(ver(l), l).toMatch(/universidades/);
      }
      // Con el desafío en borrador la Secretaría Técnica no la lee: no se la nombra.
      expect(ver("no")).not.toMatch(/Secretaría Técnica/);
    });

    it("en borrador, estructurada o archivada las universidades no la leen: no se las nombra", () => {
      for (const status of ["draft", "structured", "archived"]) {
        for (const l of ["si", "no", "sin-saber"] as const) {
          expect(quienVeLaNecesidad({ visibility: "private", status }, l), `${status}/${l}`).not.toMatch(
            /universidades/,
          );
        }
      }
      expect(quienVeLaNecesidad({ visibility: "private", status: "draft" }, "no")).toBe(
        "Privada · solo tu organización",
      );
    });
  });

  it("mapea eventos de auditoría conocidos", () => {
    expect(auditEventLabel("SuggestionAppliedWithEdits")).toBe(
      "Sugerencia aplicada con edición",
    );
  });

  it("traduce TODOS los eventos de sugerencias que el API deja en el historial de una necesidad (#283)", async () => {
    // Igual que en proyectos: no es una lista escrita a mano. Se leen del
    // repositorio de sugerencias del API el evento de emisión y los de
    // disposición, y se exige etiqueta para cada uno. `SuggestionEmitted` nació
    // en #283 y sale en el historial de la necesidad: sin etiqueta la pantalla
    // enseñaría el código en crudo. Desde process.cwd(), como allí: vitest corre
    // con apps/web como directorio de trabajo.
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const fuente = readFileSync(
      resolve(process.cwd(), "../api/src/modules/ai/sugerencias.repo.ts"),
      "utf8",
    );
    const eventos = [...fuente.matchAll(/"(Suggestion[A-Za-z]+)"/g)].map((m) => m[1]!);

    expect(new Set(eventos), "no se leyeron los cuatro: revisa la ruta").toEqual(
      new Set([
        "SuggestionEmitted",
        "SuggestionApplied",
        "SuggestionAppliedWithEdits",
        "SuggestionDiscarded",
      ]),
    );
    for (const evento of new Set(eventos)) {
      expect(auditEventLabel(evento), evento).not.toBe(evento);
    }
    expect(auditEventLabel("SuggestionEmitted")).toBe("El asistente propuso sugerencias");
  });

  describe("conPunto · evita doble punto en nombres que terminan en punto", () => {
    it("no agrega punto a nombres que ya terminan en punto", () => {
      expect(conPunto("Agrícola Las Vegas Ltda.")).toBe("Agrícola Las Vegas Ltda.");
      expect(conPunto("Empresa S.A.")).toBe("Empresa S.A.");
    });

    it("agrega punto a nombres que no terminan en punto", () => {
      expect(conPunto("Universidad de Concepción")).toBe("Universidad de Concepción.");
      expect(conPunto("UdeC")).toBe("UdeC.");
    });
  });
});

describe('organizationKindLabel · territorial (#469)', () => {
  it('nombra la organización territorial, no la palabra cruda del catálogo', () => {
    expect(organizationKindLabel('territorial')).toBe('Organización territorial');
    expect(organizationKindLabel('territorial')).not.toBe('territorial');
  });
});
