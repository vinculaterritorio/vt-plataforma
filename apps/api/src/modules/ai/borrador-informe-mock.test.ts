import { describe, expect, it } from "vitest";
import { sugerenciasBorradorInformeDesdePrompt } from "./borrador-informe-mock";

describe("arnés mock · borrador de informe", () => {
  const seguimientos =
    "2026-03-01 · seguimiento: [persona] de [organización] avanzó el plan de muestreo en laboratorio.\n" +
    "2026-03-15 · seguimiento: [persona] presentó el informe parcial al equipo de [organización].";

  it("devuelve prosa distinta por sección, anclada a los seguimientos", () => {
    const prompt =
      "Secciones pedidas:\n- resumen: Resumen\n- asistencia: Asistencia\n\n" +
      `Seguimientos (sin nombres):\n${seguimientos}`;
    const sugs = sugerenciasBorradorInformeDesdePrompt(prompt);
    expect(sugs).not.toBeNull();
    expect(sugs!).toHaveLength(2);
    for (const s of sugs!) {
      expect(s.text).not.toMatch(/Secciones pedidas/i);
      expect(s.text).not.toMatch(/sin datos personales/i);
      expect(s.text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      expect(s.text).not.toMatch(/\bseguimiento\s*:/i);
      expect(s.text.length).toBeGreaterThan(40);
    }
    expect(sugs![0]!.text).toMatch(/muestreo|plan/i);
    expect(sugs![1]!.text).toMatch(/horas/i);
    expect(sugs![1]!.text).not.toBe(sugs![0]!.text);
  });

  it("con tres o más secciones, ninguna repite el mismo texto", () => {
    const prompt =
      "Secciones pedidas:\n" +
      "- actividades: Actividades realizadas\n" +
      "- aprendizajes: Aprendizajes\n" +
      "- evaluacion: Evaluación del desempeño\n\n" +
      `Seguimientos (sin nombres):\n${seguimientos}`;
    const sugs = sugerenciasBorradorInformeDesdePrompt(prompt);
    expect(sugs).not.toBeNull();
    expect(sugs!).toHaveLength(3);
    const textos = sugs!.map((s) => s.text!.trim().toLowerCase());
    expect(new Set(textos).size).toBe(3);
    expect(sugs![0]!.text).toMatch(/Actividades|muestreo|laboratorio/i);
    expect(sugs![1]!.text).toMatch(/Aprendizajes|informe parcial|aprend/i);
    expect(sugs![2]!.text).toMatch(/Evaluación|desempeño/i);
    for (const s of sugs!) {
      expect(s.text).toMatch(/\[persona\]/);
      expect(s.text).toMatch(/\[organización\]/);
    }
  });

  it("no intercepta descripciones de necesidad", () => {
    expect(
      sugerenciasBorradorInformeDesdePrompt("Pérdidas post-cosecha en frambuesa."),
    ).toBeNull();
  });
});
