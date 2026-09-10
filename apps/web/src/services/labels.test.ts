import { describe, it, expect } from "vitest";
import { auditEventLabel, needStatusLabel, visibilityLabel } from "./labels";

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

  it("mapea eventos de auditoría conocidos", () => {
    expect(auditEventLabel("SuggestionAppliedWithEdits")).toBe(
      "Sugerencia aplicada con edición",
    );
  });
});
