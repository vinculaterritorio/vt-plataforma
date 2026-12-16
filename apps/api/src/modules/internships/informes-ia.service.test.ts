/**
 * Borrador AI-06: prosa usable o error; nunca relleno con corchetes/ISO/instrucciones.
 */
import { describe, expect, it } from "vitest";
import { DomainError, ErrorCodes } from "@vt/contracts";
import {
  esBorradorUsable,
  mapearSugerenciasABorradores,
  parecePromptDeBorrador,
} from "./informes-ia.service";

describe("informes-ia · prosa de borrador", () => {
  const secciones = [
    { code: "resumen", title: "Resumen" },
    { code: "asistencia", title: "Asistencia" },
  ];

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
    expect(esBorradorUsable("La persona en práctica avanzó el plan de trabajo con la organización.")).toBe(
      true,
    );
    expect(esBorradorUsable("Avance de [persona] en [organización].")).toBe(false);
    expect(esBorradorUsable("El 2026-12-16 hubo avance del plan.")).toBe(false);
    expect(esBorradorUsable("Según los seguimientos (sin datos personales), hubo avance.")).toBe(
      false,
    );
    expect(
      esBorradorUsable(
        "Secciones pedidas:\n- resumen: Resumen\n\nSeguimientos (sin nombres):\nx",
      ),
    ).toBe(false);
  });

  it("falla (error) si la propuesta es el prompt o tiene marcadores internos", () => {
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
      ),
    ).toThrow(DomainError);

    try {
      mapearSugerenciasABorradores(
        secciones,
        [
          { text: "La persona [organización] avanzó el plan de trabajo con detalle suficiente." },
          { text: "Cumplió las horas previstas en el período con constancia." },
        ],
        "",
      );
      expect.fail("debía lanzar");
    } catch (e) {
      expect(e).toBeInstanceOf(DomainError);
      expect((e as DomainError).code).toBe(ErrorCodes.AI_PROVIDER_UNAVAILABLE);
      expect((e as Error).message).toMatch(/no se pudo generar/i);
    }
  });

  it("conserva prosa útil del proveedor cuando es usable", () => {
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
    );
    for (const d of drafts) {
      expect(d.draft).not.toMatch(/Secciones pedidas/i);
      expect(d.draft.includes("[") || d.draft.includes("]")).toBe(false);
      expect(d.draft).not.toMatch(/sin datos personales/i);
      expect(d.draft).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    }
  });
});
