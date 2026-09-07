/**
 * La urgencia y el orden de la bandeja — VT-CORE-RF-001 y VT-UX-WQ-001.
 *
 * Todo contra un «ahora» fijo y en UTC. Un «atrasado» que cambia según la hora
 * del día no es un dato, es un susto, y ya hay una lección de este repositorio
 * sobre lo que cuesta mezclar marcos de fecha.
 */
import { describe, it, expect } from "vitest";
import {
  diasHastaElPlazo,
  urgenciaDe,
  ordenarPendientes,
  DIAS_DE_AVISO,
  type Pendiente,
} from "./pendiente";

const AHORA = new Date(Date.UTC(2026, 8, 6, 15, 0, 0)); // 06-09-2026
const enDias = (n: number) => {
  const d = new Date(Date.UTC(2026, 8, 6 + n));
  return d.toISOString().slice(0, 10);
};

const item = (over: Partial<Pendiente>): Pendiente => ({
  tipo: "project",
  id: "x",
  titulo: "algo",
  estado: "ejecucion",
  siguienteAccion: "hacer algo",
  plazo: null,
  urgencia: "sin_plazo",
  ...over,
});

describe("VT-CORE-RF-001 · cuándo algo está atrasado", () => {
  it("un plazo pasado está atrasado", () => {
    expect(urgenciaDe(diasHastaElPlazo(enDias(-1), AHORA))).toBe("atrasado");
    expect(urgenciaDe(diasHastaElPlazo(enDias(-40), AHORA))).toBe("atrasado");
  });

  it("HOY cuenta como atrasado, y es una decisión", () => {
    // Un plazo que vence hoy ya no da margen para nada; llamarlo «por vencer» lo
    // escondería entre los que sí lo dan.
    expect(urgenciaDe(diasHastaElPlazo(enDias(0), AHORA))).toBe("atrasado");
  });

  it("dentro del aviso, «por vencer»; más allá, no urge", () => {
    expect(urgenciaDe(diasHastaElPlazo(enDias(1), AHORA))).toBe("por_vencer");
    expect(urgenciaDe(diasHastaElPlazo(enDias(DIAS_DE_AVISO), AHORA))).toBe("por_vencer");
    expect(urgenciaDe(diasHastaElPlazo(enDias(DIAS_DE_AVISO + 1), AHORA))).toBe("sin_plazo");
  });

  it("la hora del día no cambia el veredicto", () => {
    const alba = new Date(Date.UTC(2026, 8, 6, 0, 1));
    const noche = new Date(Date.UTC(2026, 8, 6, 23, 59));
    for (const ahora of [alba, noche]) {
      expect(urgenciaDe(diasHastaElPlazo(enDias(0), ahora)), ahora.toISOString()).toBe("atrasado");
      expect(urgenciaDe(diasHastaElPlazo(enDias(1), ahora)), ahora.toISOString()).toBe("por_vencer");
    }
  });

  it("sin plazo no es urgente, y tampoco se cuela como atrasado", () => {
    for (const vacio of [null, undefined, "", "no es fecha"]) {
      expect(diasHastaElPlazo(vacio, AHORA), String(vacio)).toBeNull();
      expect(urgenciaDe(null)).toBe("sin_plazo");
    }
  });
});

describe("VT-UX-WQ-001 · el orden de la bandeja", () => {
  it("primero lo atrasado, luego lo que vence, y lo sin fecha al final", () => {
    const lista = ordenarPendientes([
      item({ id: "sin-fecha", urgencia: "sin_plazo", plazo: null }),
      item({ id: "vence", urgencia: "por_vencer", plazo: enDias(3) }),
      item({ id: "atrasado", urgencia: "atrasado", plazo: enDias(-2) }),
    ]);
    expect(lista.map((i) => i.id)).toEqual(["atrasado", "vence", "sin-fecha"]);
  });

  it("dentro del mismo grupo, lo más viejo arriba", () => {
    const lista = ordenarPendientes([
      item({ id: "ayer", urgencia: "atrasado", plazo: enDias(-1) }),
      item({ id: "hace-un-mes", urgencia: "atrasado", plazo: enDias(-30) }),
    ]);
    expect(lista.map((i) => i.id)).toEqual(["hace-un-mes", "ayer"]);
  });

  it("un pendiente lejano NO se mezcla con los que no tienen fecha", () => {
    // Los dos son 'sin_plazo' por urgencia, pero lo que tiene fecha manda sobre
    // lo que no: si se mezclaran, un desafío por revisar taparía un proyecto que
    // vence en tres semanas.
    const lista = ordenarPendientes([
      item({ id: "sin-fecha", urgencia: "sin_plazo", plazo: null, titulo: "aaa" }),
      item({ id: "lejano", urgencia: "sin_plazo", plazo: enDias(60), titulo: "zzz" }),
    ]);
    expect(lista.map((i) => i.id)).toEqual(["lejano", "sin-fecha"]);
  });

  it("no muta la lista que recibe", () => {
    const original = [
      item({ id: "b", urgencia: "sin_plazo" }),
      item({ id: "a", urgencia: "atrasado", plazo: enDias(-1) }),
    ];
    ordenarPendientes(original);
    expect(original.map((i) => i.id)).toEqual(["b", "a"]);
  });
});
