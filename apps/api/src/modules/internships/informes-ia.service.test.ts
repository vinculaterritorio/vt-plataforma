/**
 * Borrador AI-06: la propuesta nunca es el prompt («Secciones pedidas»).
 */
import { describe, expect, it } from "vitest";
import {
  mapearSugerenciasABorradores,
  parecePromptDeBorrador,
  prosaBorradorDeSeccion,
} from "./informes-ia.service";

describe("informes-ia · prosa de borrador", () => {
  const secciones = [
    { code: "resumen", title: "Resumen" },
    { code: "asistencia", title: "Asistencia" },
  ];
  const seguimientos = "2026-03-01 · seguimiento: Avance del plan de trabajo.";

  it("detecta el prompt al modelo", () => {
    expect(
      parecePromptDeBorrador(
        "Secciones pedidas:\n- resumen: Resumen\n\nSeguimientos (sin nombres):\n…",
      ),
    ).toBe(true);
    expect(parecePromptDeBorrador("Borrador propuesto para «Resumen».")).toBe(false);
  });

  it("falla si la propuesta contiene «Secciones pedidas»", () => {
    const drafts = mapearSugerenciasABorradores(
      secciones,
      [
        {
          text: "Secciones pedidas:\n- resumen: Resumen\n- asistencia: Asistencia\n\nSeguimientos (sin nombres):\nx",
        },
        { text: "Secciones pedidas: - asistencia: Asistencia" },
      ],
      seguimientos,
    );
    for (const d of drafts) {
      expect(d.draft, d.code).not.toMatch(/Secciones pedidas/i);
      expect(d.draft).toMatch(/seguimiento/i);
      expect(d.draft.length).toBeGreaterThan(40);
    }
    expect(drafts[0]!.draft).toMatch(/Resumen|Síntesis/i);
    expect(drafts[1]!.draft).toMatch(/horas efectivas|Asistencia/i);
  });

  it("conserva prosa útil del proveedor cuando no es el prompt", () => {
    const drafts = mapearSugerenciasABorradores(
      secciones,
      [{ text: "La persona en práctica avanzó el plan." }, { text: "Cumplió 40 horas." }],
      seguimientos,
    );
    expect(drafts[0]!.draft).toBe("La persona en práctica avanzó el plan.");
    expect(drafts[1]!.draft).toBe("Cumplió 40 horas.");
  });

  it("prosaBorradorDeSección no incluye códigos de sección del prompt", () => {
    const texto = prosaBorradorDeSeccion(secciones[0]!, seguimientos);
    expect(texto).not.toMatch(/Secciones pedidas/i);
    expect(texto).not.toMatch(/\bresumen:\s/i);
    expect(texto).toMatch(/Resumen/);
  });
});
