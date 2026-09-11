/**
 * La frescura, por los dos lados — VT-INT-FUND-002 y VT-AI-GOV-003.
 *
 * Todas las fechas de esta suite se construyen en UTC y se compara contra un
 * «ahora» fijo. Es deliberado: mezclar aritmética local con formato UTC ya rompió
 * una prueba de este repositorio dentro de una franja horaria concreta —pasaba
 * toda la mañana y fallaba de noche—, y una prueba de fechas que sólo falla a
 * veces es peor que no tenerla.
 */
import { describe, it, expect, afterEach } from "vitest";
import { frescuraDe, diasHastaReverificar } from "./frescura";

const AHORA = new Date(Date.UTC(2026, 8, 6, 12, 0, 0)); // 06-09-2026
const haceDias = (n: number) =>
  new Date(Date.UTC(2026, 8, 6 - n, 12, 0, 0));

describe("VT-INT-FUND-002 · frescura de lo verificado", () => {
  afterEach(() => {
    delete process.env.VT_DIAS_HASTA_REVERIFICAR;
  });

  it("EL LADO QUE DEBE PASAR: lo comprobado hace poco está fresco", () => {
    expect(frescuraDe(haceDias(0), AHORA)).toEqual({
      diasDesdeVerificacion: 0,
      pendienteDeVerificacion: false,
    });
    expect(frescuraDe(haceDias(30), AHORA).pendienteDeVerificacion).toBe(false);
  });

  it("pasado el umbral queda pendiente de verificación", () => {
    expect(frescuraDe(haceDias(120), AHORA)).toEqual({
      diasDesdeVerificacion: 120,
      pendienteDeVerificacion: true,
    });
  });

  it("el día exacto del umbral ya cuenta: el borde no se regala", () => {
    const umbral = diasHastaReverificar();
    expect(frescuraDe(haceDias(umbral - 1), AHORA).pendienteDeVerificacion).toBe(false);
    expect(frescuraDe(haceDias(umbral), AHORA).pendienteDeVerificacion).toBe(true);
  });

  it("sin fecha de verificación, PENDIENTE: no es lo cómodo, es lo correcto", () => {
    // Un dato del que no consta cuándo se comprobó no está fresco: está sin
    // comprobar. Suponer lo contrario es la suposición que este requisito existe
    // para impedir.
    for (const vacio of [null, undefined, "", "no es una fecha"]) {
      expect(frescuraDe(vacio, AHORA), String(vacio)).toEqual({
        diasDesdeVerificacion: null,
        pendienteDeVerificacion: true,
      });
    }
  });

  it("una verificación futura sale en negativo y no se disfraza de cero", () => {
    const manana = new Date(Date.UTC(2026, 8, 7, 12, 0, 0));
    // Es un dato malo del catálogo, y quien lo lea tiene que poder verlo.
    expect(frescuraDe(manana, AHORA).diasDesdeVerificacion).toBe(-1);
    expect(frescuraDe(manana, AHORA).pendienteDeVerificacion).toBe(false);
  });

  it("el umbral se configura, y el control se mide con el que se configuró", () => {
    process.env.VT_DIAS_HASTA_REVERIFICAR = "10";
    expect(frescuraDe(haceDias(9), AHORA).pendienteDeVerificacion).toBe(false);
    expect(frescuraDe(haceDias(11), AHORA).pendienteDeVerificacion).toBe(true);
  });

  it("un umbral con basura dentro no apaga el control: se usa el de por defecto", () => {
    // Una variable mal escrita en un despliegue no puede convertir el control en
    // «nunca pendiente», que es lo que pasaría con Number("") === 0.
    for (const basura of ["", "cero", "-5", "0"]) {
      process.env.VT_DIAS_HASTA_REVERIFICAR = basura;
      expect(diasHastaReverificar(), basura).toBe(90);
    }
  });

  it("cuenta días cumplidos, no horas: la hora del día no cambia el veredicto", () => {
    const alba = new Date(Date.UTC(2026, 8, 6, 0, 1, 0));
    const noche = new Date(Date.UTC(2026, 8, 6, 23, 59, 0));
    expect(frescuraDe(haceDias(89), alba).pendienteDeVerificacion).toBe(false);
    expect(frescuraDe(haceDias(89), noche).pendienteDeVerificacion).toBe(false);
    expect(frescuraDe(haceDias(90), alba).pendienteDeVerificacion).toBe(true);
    expect(frescuraDe(haceDias(90), noche).pendienteDeVerificacion).toBe(true);
  });
});
