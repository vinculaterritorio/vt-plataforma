/**
 * La urgencia y el orden de la bandeja — VT-CORE-RF-001 y VT-UX-WQ-001.
 *
 * Todo contra un «ahora» fijo, que entra como argumento. Un «atrasado» que
 * cambia según la hora del día no es un dato, es un susto, y ya hay una lección
 * de este repositorio sobre lo que cuesta mezclar marcos de fecha.
 *
 * Y «hoy» es el día de CHILE (N-3 de #343, 13-10-2026). Hasta entonces estas
 * pruebas daban por bueno que fuese el día UTC —su caso de «la hora del día no
 * cambia el veredicto» recorría un día UTC de punta a punta—, y eso era el
 * defecto: de 21:00 a medianoche de Chile el día UTC ya es el siguiente.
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

  it("la hora del día no cambia el veredicto, de punta a punta de un día de CHILE", () => {
    // El 20-10-2026 de Chile (UTC-3) va de las 03:00Z del 20 a las 03:00Z del 21.
    // Hasta el 13-10-2026 este caso recorría el día UTC, y por eso no veía que a
    // las 23:59 de Chile —ya 21 en UTC— el plazo de mañana salía «atrasado».
    const alba = new Date("2026-10-20T03:01:00Z"); // 00:01 del 20 en Chile
    const noche = new Date("2026-10-21T02:59:00Z"); // 23:59 del 20 en Chile
    for (const ahora of [alba, noche]) {
      expect(urgenciaDe(diasHastaElPlazo("2026-10-20", ahora)), ahora.toISOString()).toBe("atrasado");
      expect(urgenciaDe(diasHastaElPlazo("2026-10-21", ahora)), ahora.toISOString()).toBe("por_vencer");
    }
  });

  it("sin plazo no es urgente, y tampoco se cuela como atrasado", () => {
    for (const vacio of [null, undefined, "", "no es fecha"]) {
      expect(diasHastaElPlazo(vacio, AHORA), String(vacio)).toBeNull();
      expect(urgenciaDe(null)).toBe("sin_plazo");
    }
  });
});

/*
 * N-3 de #343 (13-10-2026). El plazo de un pendiente es un DÍA DE CALENDARIO de
 * Chile: lo escribe una persona («vence el 20»), o lo calcula la base en esa
 * zona. «Hoy» se contaba en UTC. De 21:00 a medianoche de Chile en verano, y de
 * 20:00 a medianoche en invierno, el día UTC ya es el siguiente: un plazo de
 * MAÑANA salía «atrasado» y sumaba en «N atrasados», en todos los tipos de
 * pendiente —la urgencia se calcula en un solo sitio, con esta función—.
 *
 * Los instantes van escritos en UTC y con su hora de Chile al lado. Ninguna
 * prueba depende del huso de la máquina: «hoy» sale de la zona del negocio
 * (`common/fecha.ts`), no del proceso.
 */
describe("N-3 · «hoy» es el día de Chile, no el de UTC", () => {
  it("a las 21:30 de Chile, al plazo de MAÑANA le falta un día: no está atrasado", () => {
    // 00:30Z del 20 son las 21:30 del 19 en Chile. El plazo es el 20.
    const ahora = new Date("2026-10-20T00:30:00Z");
    expect(diasHastaElPlazo("2026-10-20", ahora)).toBe(1);
    expect(urgenciaDe(diasHastaElPlazo("2026-10-20", ahora))).toBe("por_vencer");
  });

  it("en verano (UTC-3): a las 23:30 del 14, el plazo del 15 es mañana", () => {
    const ahora = new Date("2026-01-15T02:30:00Z"); // 23:30 del 14 en Chile
    expect(diasHastaElPlazo("2026-01-15", ahora)).toBe(1);
    expect(urgenciaDe(diasHastaElPlazo("2026-01-15", ahora))).toBe("por_vencer");
  });

  it("en invierno (UTC-4): la franja empieza una hora antes y dura una más", () => {
    // 00:30Z del 15 son las 20:30 del 14 en Chile: en verano a esa hora UTC
    // todavía no habría empezado la franja; en invierno ya.
    expect(diasHastaElPlazo("2026-06-15", new Date("2026-06-15T00:30:00Z"))).toBe(1);
    // 03:30Z del 15 son las 23:30 del 14. Con un desfase fijo de tres horas
    // escrito a mano serían las 00:30 del 15, y el plazo ya sería hoy.
    const ahora = new Date("2026-06-15T03:30:00Z");
    expect(diasHastaElPlazo("2026-06-15", ahora)).toBe(1);
    expect(urgenciaDe(diasHastaElPlazo("2026-06-15", ahora))).toBe("por_vencer");
  });

  it("el lado que debe seguir igual: pasada la medianoche de CHILE, el plazo sí es hoy", () => {
    // Sin esto, «nunca es hoy» pasaría las tres anteriores.
    expect(diasHastaElPlazo("2026-01-15", new Date("2026-01-15T03:30:00Z"))).toBe(0); // 00:30 del 15, verano
    expect(diasHastaElPlazo("2026-06-15", new Date("2026-06-15T04:30:00Z"))).toBe(0); // 00:30 del 15, invierno
    expect(urgenciaDe(0)).toBe("atrasado");
    // Y el que venció AYER sigue atrasado esa misma noche de las 21:30.
    const noche = new Date("2026-10-20T00:30:00Z"); // 21:30 del 19 en Chile
    expect(diasHastaElPlazo("2026-10-18", noche)).toBe(-1);
    expect(diasHastaElPlazo("2026-10-19", noche)).toBe(0);
  });

  it("a mediodía no cambia nada: es el mismo día en Chile y en UTC", () => {
    const mediodia = new Date("2026-10-19T15:00:00Z"); // 12:00 del 19 en Chile
    expect(diasHastaElPlazo("2026-10-19", mediodia)).toBe(0);
    expect(diasHastaElPlazo("2026-10-20", mediodia)).toBe(1);
    expect(diasHastaElPlazo("2026-11-02", mediodia)).toBe(DIAS_DE_AVISO);
  });

  it("un reloj que no es una fecha no revienta la bandeja: sin urgencia", () => {
    // `Intl` lanza RangeError con una fecha inválida. La bandeja compone cinco
    // módulos: que un reloj roto la tumbe entera sería peor que no dar urgencia.
    expect(diasHastaElPlazo("2026-10-20", new Date(Number.NaN))).toBeNull();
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
