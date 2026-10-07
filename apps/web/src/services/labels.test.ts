import { describe, it, expect } from "vitest";
import {
  auditEventLabel,
  conPunto,
  lecturaDeQuienRevisa,
  needStatusLabel,
  quienVeElDesafio,
  quienVeLaNecesidad,
  visibilityLabel,
} from "./labels";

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

    it("publicado nombra su visibilidad, como antes", () => {
      expect(quienVeElDesafio({ status: "published", visibility: "ecosystem" })).toBe("Ecosistema");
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
