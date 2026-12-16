import { describe, expect, it } from "vitest";
import {
  hechosDeSeguimientos,
  sugerenciasBorradorInformeDesdePrompt,
} from "./borrador-informe-mock";

describe("arnés mock · borrador de informe", () => {
  const seccionesTres =
    "Secciones pedidas:\n" +
    "- actividades: Actividades realizadas\n" +
    "- aprendizajes: Aprendizajes\n" +
    "- evaluacion: Evaluación del desempeño\n\n";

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
    const prompt = `${seccionesTres}Seguimientos (sin nombres):\n${seguimientos}`;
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
      expect(s.text).not.toMatch(/Trabajo de \[persona\] en \[organización\]/i);
      expect(s.text).not.toMatch(/\.\./);
      expect(s.text).toMatch(/\[persona\]/);
      expect(s.text).toMatch(/\[organización\]/);
    }
  });

  it("con dos seguimientos, ninguna sección repite a otra y cada una cumple su propósito", () => {
    const dos =
      "2026-03-01 · seguimiento: Inducción en planta completada; comienza a registrar muestras de calibre con supervisión.\n" +
      "2026-03-15 · seguimiento: visita de la tutora académica: la estudiante entrega informes puntuales y propone mejoras.";
    const prompt = `${seccionesTres}Seguimientos (sin nombres):\n${dos}`;
    const hechos = hechosDeSeguimientos(dos);
    expect(hechos.length).toBe(2);
    const sugs = sugerenciasBorradorInformeDesdePrompt(prompt);
    expect(sugs).not.toBeNull();
    expect(sugs!).toHaveLength(3);
    const [actividades, aprendizajes, evaluacion] = sugs!.map((s) => s.text!);
    // Ninguna sección es igual a otra.
    expect(new Set([actividades, aprendizajes, evaluacion].map((t) => t.toLowerCase())).size).toBe(
      3,
    );
    // Evaluación no es la concatenación literal «A. Después, b».
    expect(evaluacion).not.toMatch(/^Inducción en planta completada[\s\S]*Después,\s*visita de la tutora/i);
    // Actividades narra lo hecho; Aprendizajes habla de aprender; Evaluación juzga.
    expect(actividades).toMatch(/realizó|durante el período/i);
    expect(aprendizajes).toMatch(/aprend/i);
    expect(evaluacion).toMatch(/desempeño|evalúa|cumplidor/i);
    // Sin relleno.
    for (const t of [actividades, aprendizajes, evaluacion]) {
      expect(t).not.toMatch(/Trabajo de \[persona\] en \[organización\]/i);
      expect(t).not.toMatch(/se valora según el avance/i);
      expect(t).not.toMatch(/concretó lo observado|queda sujeto a revisión humana/i);
    }
    // Ambos seguimientos alimentan alguna sección.
    expect(
      [actividades, aprendizajes, evaluacion].some((t) => /inducción|muestras de calibre/i.test(t)),
    ).toBe(true);
    expect(
      [actividades, aprendizajes, evaluacion].some((t) => /tutora|informes puntuales|mejoras/i.test(t)),
    ).toBe(true);
  });

  it("con cuatro seguimientos, se usan todos (incluido el de María González)", () => {
    const cuatro =
      "2026-03-01 · seguimiento: Inducción en planta completada; comienza a registrar muestras de calibre con supervisión.\n" +
      "2026-03-15 · seguimiento: [persona] presentó el informe parcial al equipo de [organización].\n" +
      "2026-04-01 · seguimiento: registro de muestras en laboratorio con supervisión del técnico de [organización].\n" +
      "2026-04-09 · seguimiento: [persona:2] de [organización:pedidora] avanzó el plan de trabajo con [organización].";
    const prompt = `${seccionesTres}Seguimientos (sin nombres):\n${cuatro}`;
    const hechos = hechosDeSeguimientos(cuatro);
    expect(hechos.length).toBe(4);
    const sugs = sugerenciasBorradorInformeDesdePrompt(prompt);
    expect(sugs).not.toBeNull();
    expect(sugs!).toHaveLength(3);
    const unidos = sugs!.map((s) => s.text!).join("\n");
    // Los cuatro núcleos aparecen en el conjunto de secciones.
    expect(unidos).toMatch(/inducción|muestras de calibre/i);
    expect(unidos).toMatch(/informe parcial/i);
    expect(unidos).toMatch(/laboratorio|técnico/i);
    expect(unidos).toMatch(/\[persona:2\]|avanzó el plan de trabajo/i);
    // Secciones distintas y con propósito.
    const textos = sugs!.map((s) => s.text!.trim().toLowerCase());
    expect(new Set(textos).size).toBe(3);
    expect(sugs![1]!.text).toMatch(/aprend/i);
    expect(sugs![2]!.text).toMatch(/desempeño|evalúa|cumplidor/i);
  });

  it("no intercepta descripciones de necesidad", () => {
    expect(
      sugerenciasBorradorInformeDesdePrompt("Pérdidas post-cosecha en frambuesa."),
    ).toBeNull();
  });
});
