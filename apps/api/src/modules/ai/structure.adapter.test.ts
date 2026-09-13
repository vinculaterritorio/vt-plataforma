import { describe, it, expect } from "vitest";
import { deriveFromDocument } from "./structure.adapter";

describe("structure.adapter — derivador local (documento real)", () => {
  it("sug-1 ancla al original_text y al territorio; no inventa un cultivo", () => {
    const out = deriveFromDocument({
      title: "Trazabilidad apícola",
      original_text: "Las colmenas de Quillón pierden trazabilidad del origen floral.",
      description: "eco",
      territory: "Quillón",
    });
    expect(out[0].kind).toBe("Síntesis del problema");
    expect(out[0].text).toContain("Quillón");
    expect(out[0].text).toContain("colmenas");
    expect(out[1].text).toContain("Trazabilidad apícola");
    expect(out[2].text).not.toMatch(/adjunto/i);
  });

  it("GD-1b: con adjuntos, sug-3 pide contrastarlos (sin inventar un nombre de archivo)", () => {
    const withFiles = deriveFromDocument(
      {
        title: "Trazabilidad apícola",
        original_text: "Las colmenas de Quillón pierden trazabilidad del origen floral.",
        territory: "Quillón",
      },
      2,
    );
    expect(withFiles[2].text).toMatch(/2 adjunto/);
    expect(withFiles[2].text).not.toMatch(/\.md|\.pdf/i);
  });
});
