import { describe, expect, it } from "vitest";
import { sugerenciasBorradorInformeDesdePrompt } from "./borrador-informe-mock";

describe("arnés mock · borrador de informe", () => {
  const prompt =
    "Secciones pedidas:\n- resumen: Resumen\n- asistencia: Asistencia\n\n" +
    "Seguimientos (sin nombres):\n2026-03-01 · seguimiento: Avance del plan.";

  it("devuelve prosa por sección y nunca el literal «Secciones pedidas»", () => {
    const sugs = sugerenciasBorradorInformeDesdePrompt(prompt);
    expect(sugs).not.toBeNull();
    expect(sugs!).toHaveLength(2);
    for (const s of sugs!) {
      expect(s.text).not.toMatch(/Secciones pedidas/i);
      expect(s.text).toMatch(/seguimiento/i);
      expect(s.text.length).toBeGreaterThan(40);
    }
    expect(sugs![0]!.kind).toBe("Resumen");
    expect(sugs![1]!.kind).toBe("Asistencia");
  });

  it("no intercepta descripciones de necesidad", () => {
    expect(
      sugerenciasBorradorInformeDesdePrompt("Pérdidas post-cosecha en frambuesa."),
    ).toBeNull();
  });
});
