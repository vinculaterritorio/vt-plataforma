import { describe, it, expect } from "vitest";
import { fechaDeCalendario } from "./fechaDeCalendario";

describe("fechaDeCalendario (#285)", () => {
  it("pinta el día tal como viene, sin correrlo por el huso", () => {
    // `new Date("2026-12-01").toLocaleDateString("es-CL")` da 30-11-2026 en
    // Chile: es exactamente el error que esto evita.
    expect(fechaDeCalendario("2026-12-01")).toBe("01-12-2026");
    expect(fechaDeCalendario("2026-01-01")).toBe("01-01-2026");
  });

  it("vacío es vacío, no «hoy» ni «Invalid Date»", () => {
    expect(fechaDeCalendario(null)).toBe("");
    expect(fechaDeCalendario(undefined)).toBe("");
    expect(fechaDeCalendario("")).toBe("");
  });

  it("tolera el instante viejo del API anterior a #285", () => {
    expect(fechaDeCalendario("2026-12-01T03:00:00.000Z")).toBe("01-12-2026");
  });
});
