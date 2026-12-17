import { describe, expect, it } from "vitest";
import {
  esHechoDeTercero,
  hechosDeSeguimientos,
  repartirHechos,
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
    expect(new Set([actividades, aprendizajes, evaluacion].map((t) => t.toLowerCase())).size).toBe(
      3,
    );
    expect(evaluacion).not.toMatch(/^Inducción en planta completada[\s\S]*Después,\s*visita de la tutora/i);
    expect(actividades).toMatch(/inducción|calibre|período/i);
    expect(aprendizajes).toMatch(/aprend/i);
    expect(evaluacion).toMatch(/desempeño/i);
    expect(evaluacion).not.toMatch(/cumplidor y sostenido/i);
    for (const t of [actividades, aprendizajes, evaluacion]) {
      expect(t).not.toMatch(/Trabajo de \[persona\] en \[organización\]/i);
      expect(t).not.toMatch(/se valora según el avance/i);
      expect(t).not.toMatch(/concretó lo observado|queda sujeto a revisión humana/i);
      expect(t).not.toMatch(/\.\./);
    }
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
    expect(unidos).toMatch(/inducción|muestras de calibre|calibre/i);
    expect(unidos).toMatch(/informe parcial|informes|informe/i);
    expect(unidos).toMatch(/laboratorio|técnico|muestras/i);
    // La visita de [persona:2] (María) debe aparecer con el marcador, no omitirse.
    expect(unidos).toMatch(/\[persona:2\]/);
    expect(unidos).not.toMatch(/aprendió a partir de la universidad revisó/i);
    expect(unidos).not.toMatch(/se sostuvo con responsabilidad|apertura al feedback|con constancia en lo acordado/i);
    const textos = sugs!.map((s) => s.text!.trim().toLowerCase());
    expect(new Set(textos).size).toBe(3);
    expect(sugs![1]!.text).toMatch(/aprend/i);
    expect(sugs![1]!.text).toMatch(/\[persona:2\]/);
    expect(sugs![2]!.text).toMatch(/desempeño/i);
    expect(sugs![2]!.text).not.toMatch(/cumplidor y sostenido/i);
  });

  it("no atribuye a la estudiante un hecho de otra persona (María González / persona:2)", () => {
    const prompt =
      `${seccionesTres}Seguimientos (sin nombres):\n` +
      "2026-03-01 · seguimiento: Inducción en planta completada; comienza a registrar muestras de calibre con supervisión.\n" +
      "2026-04-09 · seguimiento: [persona:2] de [organización:pedidora] avanzó el plan de trabajo con [organización].";
    const sugs = sugerenciasBorradorInformeDesdePrompt(prompt);
    expect(sugs).not.toBeNull();
    const actividades = sugs!.find((s) => /activ/i.test(s.kind))!.text!;
    // No: «[persona] realizó lo siguiente: [persona:2]…»
    expect(actividades).not.toMatch(
      /\[persona\]\s+realizó lo siguiente:\s*\[persona:2\]/i,
    );
    expect(actividades).not.toMatch(
      /realizó lo siguiente:\s*.*avanzó el plan de trabajo/i,
    );
    expect(esHechoDeTercero("[persona:2] de [organización:pedidora] avanzó el plan")).toBe(
      true,
    );
    const reparto = repartirHechos(hechosDeSeguimientos(prompt.split("Seguimientos (sin nombres):\n")[1]!));
    expect(reparto.actividades.some((h) => /\[persona:2\]/.test(h))).toBe(false);
  });

  it("Aprendizajes dice qué se aprendió, sin eco literal ni dos puntos seguidos del seguimiento", () => {
    const prompt =
      `${seccionesTres}Seguimientos (sin nombres):\n` +
      "2026-03-01 · seguimiento: Inducción en planta completada; comienza a registrar muestras de calibre con supervisión.\n" +
      "2026-03-15 · seguimiento: visita de la tutora académica: la estudiante entrega informes puntuales y propone mejoras.";
    const sugs = sugerenciasBorradorInformeDesdePrompt(prompt);
    const aprendizajes = sugs!.find((s) => /aprend/i.test(s.kind))!.text!;
    expect(aprendizajes).toMatch(/aprend/i);
    expect(aprendizajes).not.toMatch(/lo registrado en el período:/i);
    expect(aprendizajes).not.toMatch(/aprendió a aplicar[\s\S]*lo registrado/i);
    expect(aprendizajes).not.toMatch(/visita de la tutora académica:/i);
    expect(aprendizajes).not.toMatch(/:\s*:/);
    expect(aprendizajes).not.toMatch(/\.\./);
    // Reformulación con sustancia (entregar / proponer / informes / mejoras).
    expect(aprendizajes).toMatch(/entregar|proponer|informes|mejoras/i);
  });

  it("Evaluación no inventa «cumplidor y sostenido» ni vuelca todos los seguimientos", () => {
    const tres =
      "2026-03-01 · seguimiento: Inducción en planta completada; comienza a registrar muestras de calibre con supervisión.\n" +
      "2026-03-15 · seguimiento: [persona] presentó el informe parcial al equipo de [organización].\n" +
      "2026-04-01 · seguimiento: visita de la tutora académica: la estudiante entrega informes puntuales y propone mejoras.";
    const prompt = `${seccionesTres}Seguimientos (sin nombres):\n${tres}`;
    const sugs = sugerenciasBorradorInformeDesdePrompt(prompt);
    const evaluacion = sugs!.find((s) => /evalu/i.test(s.kind))!.text!;
    expect(evaluacion).toMatch(/desempeño/i);
    expect(evaluacion).not.toMatch(/cumplidor y sostenido/i);
    expect(evaluacion).not.toMatch(/Inducción en planta completada/i);
    expect(evaluacion).not.toMatch(/presentó el informe parcial[\s\S]*visita de la tutora/i);
  });

  it("con 3 seguimientos (Fernanda), «visita de la tutora» no aparece en Actividades y Aprendizajes a la vez", () => {
    const tres =
      "2026-03-01 · seguimiento: Inducción en planta completada; comienza a registrar muestras de calibre con supervisión.\n" +
      "2026-03-15 · seguimiento: [persona] presentó el informe parcial al equipo de [organización].\n" +
      "2026-04-01 · seguimiento: visita de la tutora académica: la estudiante entrega informes puntuales y propone mejoras.";
    const prompt = `${seccionesTres}Seguimientos (sin nombres):\n${tres}`;
    const sugs = sugerenciasBorradorInformeDesdePrompt(prompt);
    const actividades = sugs!.find((s) => /activ/i.test(s.kind))!.text!;
    const aprendizajes = sugs!.find((s) => /aprend/i.test(s.kind))!.text!;
    const enAct = /visita de la tutora/i.test(actividades);
    const enApr = /visita de la tutora/i.test(aprendizajes);
    expect(enAct && enApr).toBe(false);
    // La visita es de tercero: no va en Actividades como acto de [persona].
    expect(actividades).not.toMatch(/visita de la tutora/i);
  });

  it("no intercepta descripciones de necesidad", () => {
    expect(
      sugerenciasBorradorInformeDesdePrompt("Pérdidas post-cosecha en frambuesa."),
    ).toBeNull();
  });

  /*
   * Textos reales medidos en asignaciones (suelos / inventario / calidad):
   * frases sin verbo, gramática rota, nombre de tercero borrado y evaluación
   * que atribuía a la estudiante el acto de María González.
   */
  it("Actividades: inducción/bodega sale con verbo (no «Fernanda Lagos inducción…»)", () => {
    const prompt =
      `${seccionesTres}Seguimientos (sin nombres):\n` +
      "2026-03-01 · seguimiento: Inducción en bodega completada; comienza a registrar entradas y salidas de stock con supervisión.\n" +
      "2026-03-15 · seguimiento: visita de la tutora académica: la estudiante entrega informes puntuales y propone mejoras.";
    const sugs = sugerenciasBorradorInformeDesdePrompt(prompt);
    const actividades = sugs!.find((s) => /activ/i.test(s.kind))!.text!;
    expect(actividades).toMatch(/\[persona\]\s+complet/i);
    expect(actividades).not.toMatch(/\[persona\]\s+inducción/i);
    expect(actividades).toMatch(/bodega|stock|entradas/i);
  });

  it("Aprendizajes: conserva [persona:2] y no dice «aprendió a de …» ni «aprendió a la universidad revisó»", () => {
    const prompt =
      `${seccionesTres}Seguimientos (sin nombres):\n` +
      "2026-03-01 · seguimiento: Inducción en planta completada; comienza a registrar muestras de calibre con supervisión.\n" +
      "2026-04-09 · seguimiento: [persona:2] de [organización:pedidora] avanzó el plan de trabajo con [organización].";
    const sugs = sugerenciasBorradorInformeDesdePrompt(prompt);
    const aprendizajes = sugs!.find((s) => /aprend/i.test(s.kind))!.text!;
    expect(aprendizajes).toMatch(/\[persona:2\]/);
    expect(aprendizajes).not.toMatch(/aprendió a de\b/i);
    expect(aprendizajes).not.toMatch(/aprendió a la universidad revisó/i);
    expect(aprendizajes).not.toMatch(/aprendió a partir de \[persona:2\][^.]*avanzó/i);
    expect(aprendizajes).toMatch(/aprendió a partir de lo observado por \[persona:2\]/i);
  });

  it("Aprendizajes: «buen desempeño, se recomienda…» no vira a «aprendió a buen desempeño»", () => {
    const prompt =
      `${seccionesTres}Seguimientos (sin nombres):\n` +
      "2026-03-01 · seguimiento: Inducción en bodega completada; comienza a registrar entradas y salidas de stock con supervisión.\n" +
      "2026-04-01 · seguimiento: visita de la tutora académica: buen desempeño, se recomienda reforzar el registro de incidencias.";
    const sugs = sugerenciasBorradorInformeDesdePrompt(prompt);
    const aprendizajes = sugs!.find((s) => /aprend/i.test(s.kind))!.text!;
    expect(aprendizajes).not.toMatch(/aprendió a buen desempeño/i);
    expect(aprendizajes).toMatch(/consolidó aprendizajes|a partir de lo observado/i);
  });

  it("Evaluación: no atribuye «elaboración de informes» por un hecho de [persona:2] que revisó el informe", () => {
    const prompt =
      `${seccionesTres}Seguimientos (sin nombres):\n` +
      "2026-03-01 · seguimiento: Inducción en planta completada; comienza a registrar muestras de calibre con supervisión.\n" +
      "2026-03-15 · seguimiento: registro de muestras en laboratorio con supervisión del técnico de [organización].\n" +
      "2026-04-09 · seguimiento: [persona:2] de [organización:pedidora] revisó el informe parcial de [persona].";
    const sugs = sugerenciasBorradorInformeDesdePrompt(prompt);
    const evaluacion = sugs!.find((s) => /evalu/i.test(s.kind))!.text!;
    expect(evaluacion).not.toMatch(/muestra elaboración de informes/i);
    expect(evaluacion).not.toMatch(/se sostuvo con responsabilidad|apertura al feedback|con constancia en lo acordado/i);
    expect(evaluacion).toMatch(/desempeño|documentó|aplicación práctica|observaciones de otros actores/i);
  });

  it("Aprendizajes: no dice «aprendió a partir de la universidad revisó…»", () => {
    const prompt =
      `${seccionesTres}Seguimientos (sin nombres):\n` +
      "2026-03-01 · seguimiento: Inducción en planta completada; comienza a registrar muestras de calibre con supervisión.\n" +
      "2026-04-09 · seguimiento: la universidad revisó el avance con la empresa.";
    const sugs = sugerenciasBorradorInformeDesdePrompt(prompt);
    const aprendizajes = sugs!.find((s) => /aprend/i.test(s.kind))!.text!;
    expect(aprendizajes).not.toMatch(/aprendió a partir de la universidad revisó/i);
    expect(aprendizajes).toMatch(/aprendió a partir de lo observado/i);
  });
});
