/**
 * Borrador AI-06: prosa usable o error; rematerializa marcadores del tenant.
 */
import { describe, expect, it } from "vitest";
import { DomainError, ErrorCodes } from "@vt/contracts";
import {
  esBorradorUsable,
  mapearSugerenciasABorradores,
  parecePromptDeBorrador,
  rematerializarMarcadores,
} from "./informes-ia.service";

describe("informes-ia · prosa de borrador", () => {
  const secciones = [
    { code: "resumen", title: "Resumen" },
    { code: "asistencia", title: "Asistencia" },
  ];
  const nombres = {
    persona: "Camila Soto Rojas",
    // Organización de acogida (empresa), no el tenant universidad.
    organizacion: "Agrícola Las Vegas Ltda.",
  };

  it("detecta el prompt al modelo", () => {
    expect(
      parecePromptDeBorrador(
        "Secciones pedidas:\n- resumen: Resumen\n\nSeguimientos (sin nombres):\n…",
      ),
    ).toBe(true);
    expect(
      parecePromptDeBorrador(
        "En el período observado, la persona en práctica avanzó el plan de trabajo.",
      ),
    ).toBe(false);
  });

  it("esBorradorUsable rechaza corchetes, fechas ISO y «sin datos personales»", () => {
    expect(
      esBorradorUsable(
        "La persona en práctica avanzó el plan de trabajo con la organización.",
      ),
    ).toBe(true);
    expect(esBorradorUsable("Avance de [persona] en [organización].")).toBe(false);
    expect(esBorradorUsable("El 2026-12-16 hubo avance del plan.")).toBe(false);
    expect(
      esBorradorUsable("Según los seguimientos (sin datos personales), hubo avance."),
    ).toBe(false);
    expect(
      esBorradorUsable(
        "Secciones pedidas:\n- resumen: Resumen\n\nSeguimientos (sin nombres):\nx",
      ),
    ).toBe(false);
  });

  it("rematerializarMarcadores sustituye [persona] y [organización] de acogida", () => {
    const out = rematerializarMarcadores(
      "[persona] avanzó el plan con [organización] en el período.",
      nombres,
    );
    expect(out).toBe(
      "Camila Soto Rojas avanzó el plan con Agrícola Las Vegas Ltda. en el período.",
    );
    expect(out.includes("[")).toBe(false);
  });

  it("no produce doble punto cuando la org termina en Ltda. y sigue un punto", () => {
    const out = rematerializarMarcadores(
      "[persona] trabajó en el centro de [organización].",
      nombres,
    );
    expect(out).not.toMatch(/\.\./);
    expect(out).toBe(
      "Camila Soto Rojas trabajó en el centro de Agrícola Las Vegas Ltda.",
    );
  });

  it("no sustituye [organización] si no hay nombre de acogida resuelto", () => {
    const out = rematerializarMarcadores(
      "[persona] avanzó el plan con [organización].",
      { persona: "Camila Soto Rojas", organizacion: "" },
    );
    expect(out).toContain("Camila Soto Rojas");
    expect(out).toContain("[organización]");
  });

  it("falla (error) si la propuesta es el prompt o queda con marcadores desconocidos", () => {
    expect(() =>
      mapearSugerenciasABorradores(
        secciones,
        [
          {
            text: "Secciones pedidas:\n- resumen: Resumen\n\nSeguimientos (sin nombres):\nx",
          },
          { text: "texto corto" },
        ],
        "",
        nombres,
      ),
    ).toThrow(DomainError);

    try {
      mapearSugerenciasABorradores(
        secciones,
        [
          { text: "La persona [otro] avanzó el plan de trabajo con detalle suficiente." },
          { text: "Cumplió las horas previstas en el período con constancia." },
        ],
        "",
        nombres,
      );
      expect.fail("debía lanzar");
    } catch (e) {
      expect(e).toBeInstanceOf(DomainError);
      expect((e as DomainError).code).toBe(ErrorCodes.AI_PROVIDER_UNAVAILABLE);
      expect((e as Error).message).toMatch(/no se pudo generar/i);
    }
  });

  it("acepta respuesta realista del modelo con marcadores y los sustituye por nombres del tenant", () => {
    const drafts = mapearSugerenciasABorradores(
      secciones,
      [
        {
          text:
            "En el período observado, [persona] de [organización] avanzó el plan de trabajo " +
            "acordado con el equipo de acogida.",
        },
        {
          text:
            "Se consignaron las horas de asistencia del período. [persona] mantuvo continuidad " +
            "en el centro de [organización].",
        },
      ],
      "",
      nombres,
    );
    expect(drafts).toHaveLength(2);
    for (const d of drafts) {
      expect(d.draft).toContain("Camila Soto Rojas");
      expect(d.draft).toContain("Agrícola Las Vegas Ltda.");
      expect(d.draft).not.toContain("Universidad Adventista de Chile");
      expect(d.draft.includes("[") || d.draft.includes("]")).toBe(false);
      expect(d.draft).not.toMatch(/Secciones pedidas/i);
      expect(d.draft).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    }
    expect(drafts[1]!.draft).toMatch(/horas/i);
  });

  it("rechaza propuesta con secciones de texto idéntico", () => {
    expect(() =>
      mapearSugerenciasABorradores(
        [
          { code: "actividades", title: "Actividades realizadas" },
          { code: "aprendizajes", title: "Aprendizajes" },
          { code: "evaluacion", title: "Evaluación del desempeño" },
        ],
        [
          { text: "Camila Soto Rojas registró avances del plan con Agrícola Las Vegas Ltda. durante el período." },
          { text: "Camila Soto Rojas registró avances del plan con Agrícola Las Vegas Ltda. durante el período." },
          { text: "Otro texto suficientemente largo para la evaluación del desempeño en el período." },
        ],
        "",
        nombres,
      ),
    ).toThrow(DomainError);
  });

  it("conserva prosa útil del proveedor cuando ya es usable", () => {
    const drafts = mapearSugerenciasABorradores(
      secciones,
      [
        {
          text: "En el período observado, la persona en práctica avanzó el plan de trabajo con la organización de acogida.",
        },
        {
          text: "La persona en práctica mantuvo actividad regular. Las horas efectivas se consignan en este apartado.",
        },
      ],
      "",
      nombres,
    );
    for (const d of drafts) {
      expect(d.draft).not.toMatch(/Secciones pedidas/i);
      expect(d.draft.includes("[") || d.draft.includes("]")).toBe(false);
      expect(d.draft).not.toMatch(/sin datos personales/i);
      expect(d.draft).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    }
  });
});
