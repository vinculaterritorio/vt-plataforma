import { describe, expect, it } from "vitest";
import {
  hechosDeSeguimientos,
  sugerenciasBorradorInformeDesdePrompt,
} from "./borrador-informe-mock";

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
      expect(s.text).not.toMatch(/concretó lo observado|queda sujeto a revisión humana/i);
      expect(s.text).not.toMatch(/En Resumen,|Respecto a Asistencia/i);
      expect(s.text).not.toMatch(/\.\./);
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
    for (const s of sugs!) {
      expect(s.text).not.toMatch(/^En Actividades realizadas/i);
      expect(s.text).not.toMatch(/^Respecto a Aprendizajes/i);
      expect(s.text).not.toMatch(/^En Evaluación del desempeño/i);
      expect(s.text).not.toMatch(/concretó lo observado|queda sujeto a revisión humana/i);
      expect(s.text).not.toMatch(/\.\./);
      expect(s.text).toMatch(/\[persona\]/);
      expect(s.text).toMatch(/\[organización\]/);
    }
  });

  it("con dos seguimientos, ninguna frase de seguimiento aparece en todas las secciones", () => {
    const dos =
      "2026-03-01 · seguimiento: Inducción en planta completada; comienza a registrar muestras de calibre con supervisión.\n" +
      "2026-03-15 · seguimiento: [persona] presentó el informe parcial al equipo de [organización].";
    const prompt =
      "Secciones pedidas:\n" +
      "- actividades: Actividades realizadas\n" +
      "- aprendizajes: Aprendizajes\n" +
      "- evaluacion: Evaluación del desempeño\n\n" +
      `Seguimientos (sin nombres):\n${dos}`;
    const hechos = hechosDeSeguimientos(dos);
    expect(hechos.length).toBe(2);
    const sugs = sugerenciasBorradorInformeDesdePrompt(prompt);
    expect(sugs).not.toBeNull();
    expect(sugs!).toHaveLength(3);
    for (const hecho of hechos) {
      const nucleo = hecho
        .replace(/\[persona\]/gi, "")
        .replace(/\[organizaci[oó]n\]/gi, "")
        .replace(/\.+$/, "")
        .trim()
        .toLowerCase();
      // Toma un fragmento estable del seguimiento (≥20 chars) para detectar eco.
      const fragmento = nucleo.slice(0, Math.min(40, nucleo.length));
      if (fragmento.length < 12) continue;
      const enTodas = sugs!.every((s) =>
        s.text!.toLowerCase().includes(fragmento),
      );
      expect(
        enTodas,
        `el seguimiento «${fragmento}…» no debe aparecer en las ${sugs!.length} secciones`,
      ).toBe(false);
    }
    // El segundo seguimiento debe alimentar al menos una sección.
    expect(
      sugs!.some((s) => /informe parcial/i.test(s.text!)),
    ).toBe(true);
    // Sin relleno «Trabajo de X en Y» ni valoración genérica.
    for (const s of sugs!) {
      expect(s.text).not.toMatch(/Trabajo de \[persona\] en \[organización\]/i);
      expect(s.text).not.toMatch(/se valora según el avance/i);
    }
    // Evaluación usa seguimientos.
    expect(sugs![2]!.text).toMatch(/inducción|informe parcial/i);
  });

  it("no intercepta descripciones de necesidad", () => {
    expect(
      sugerenciasBorradorInformeDesdePrompt("Pérdidas post-cosecha en frambuesa."),
    ).toBeNull();
  });
});
