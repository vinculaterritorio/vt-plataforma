import { describe, expect, it } from "vitest";
import { sugerenciasBorradorInformeDesdePrompt } from "./borrador-informe-mock";

describe("arnés mock · borrador de informe", () => {
  const prompt =
    "Secciones pedidas:\n- resumen: Resumen\n- asistencia: Asistencia\n\n" +
    "Seguimientos (sin nombres):\n2026-03-01 · seguimiento: [persona] de [organización] avanzó el plan de trabajo.";

  it("devuelve prosa usable: sin «Secciones pedidas», sin corchetes, sin ISO", () => {
    const sugs = sugerenciasBorradorInformeDesdePrompt(prompt);
    expect(sugs).not.toBeNull();
    expect(sugs!).toHaveLength(2);
    for (const s of sugs!) {
      expect(s.text).not.toMatch(/Secciones pedidas/i);
      expect(s.text.includes("[") || s.text.includes("]")).toBe(false);
      expect(s.text).not.toMatch(/sin datos personales/i);
      expect(s.text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      expect(s.text).not.toMatch(/\bseguimiento\s*:/i);
      expect(s.text.length).toBeGreaterThan(40);
    }
    expect(sugs![0]!.text).toMatch(/práctica|plan de trabajo/i);
    expect(sugs![1]!.text).toMatch(/horas|actividad/i);
  });

  it("no intercepta descripciones de necesidad", () => {
    expect(
      sugerenciasBorradorInformeDesdePrompt("Pérdidas post-cosecha en frambuesa."),
    ).toBeNull();
  });
});
