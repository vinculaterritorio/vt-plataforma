/**
 * Tiempo de ciclo y tiempo en estado — VT-BPM-008, por los dos lados.
 *
 * Fechas fijas y en UTC: una métrica de tiempo que cambia según la zona horaria
 * de quien la calcula no es una métrica, y este repositorio ya tiene su lección
 * sobre mezclar marcos de fecha.
 */
import { describe, it, expect } from "vitest";
import { tiemposDe } from "./tiempos";

const T = (dia: number, hora: number) => new Date(Date.UTC(2026, 8, dia, hora, 0, 0));

const transicion = (cuando: Date, from: string, to: string) => ({
  occurred_at: cuando,
  detail: { from, to },
});

const AHORA = T(20, 0);

describe("VT-BPM-008 · tiempo de ciclo", () => {
  it("va de la primera transición a la última, no desde que se creó el objeto", () => {
    const t = tiemposDe(
      [
        { occurred_at: T(1, 0), detail: { subjectId: "x" } }, // creación: no es transición
        transicion(T(10, 0), "draft", "submitted"),
        transicion(T(12, 0), "submitted", "admissible"),
      ],
      AHORA,
    );

    // Del 10 al 12 son 48 horas. Contar desde el día 1 mediría cuánto tardó
    // alguien en empezar, que es otra cosa y no es el ciclo.
    expect(t.cicloHoras).toBe(48);
  });

  it("sin transiciones no hay ciclo, y se dice null en vez de cero", () => {
    // Cero horas se lee como «fue instantáneo»; null se lee como «todavía no
    // empezó», que es la verdad.
    const t = tiemposDe([{ occurred_at: T(1, 0), detail: { subjectId: "x" } }], AHORA);
    expect(t.cicloHoras).toBeNull();
    expect(t.tramos).toEqual([]);
  });

  it("una sola transición deja el ciclo en cero, y eso sí es cierto", () => {
    const t = tiemposDe([transicion(T(10, 0), "draft", "submitted")], AHORA);
    expect(t.cicloHoras).toBe(0);
  });
});

describe("VT-BPM-008 · tiempo en estado", () => {
  it("cada tramo dura hasta la transición siguiente", () => {
    const t = tiemposDe(
      [
        transicion(T(10, 0), "draft", "submitted"),
        transicion(T(11, 0), "submitted", "admissible"),
        transicion(T(14, 0), "admissible", "published"),
      ],
      AHORA,
    );

    expect(t.tramos.map((x) => [x.estado, x.horas])).toEqual([
      ["submitted", 24],
      ["admissible", 72],
      ["published", 144], // sigue abierto: del 14 al 20
    ]);
  });

  it("el tramo actual va marcado como abierto y sin fecha de cierre", () => {
    const t = tiemposDe(
      [
        transicion(T(10, 0), "draft", "submitted"),
        transicion(T(11, 0), "submitted", "admissible"),
      ],
      AHORA,
    );

    const [primero, ultimo] = t.tramos;
    expect(primero!.abierto).toBe(false);
    expect(primero!.hasta).not.toBeNull();

    // Sin la marca, el estado actual parecería siempre el más corto y quien
    // compare tramos sacaría la conclusión contraria a la verdad.
    expect(ultimo!.abierto).toBe(true);
    expect(ultimo!.hasta).toBeNull();
  });

  it("un ida y vuelta cuenta los DOS pasos por el mismo estado", () => {
    // Es el caso que el estado anterior hizo medible: sin `from`, dos tramos
    // consecutivos en 'draft' eran indistinguibles de uno solo.
    const t = tiemposDe(
      [
        transicion(T(10, 0), "draft", "submitted"),
        transicion(T(11, 0), "submitted", "draft"),
        transicion(T(13, 0), "draft", "submitted"),
      ],
      AHORA,
    );

    expect(t.tramos.map((x) => x.estado)).toEqual(["submitted", "draft", "submitted"]);
    expect(t.tramos[1]!.horas).toBe(48);
  });

  it("lo que no es una transición no parte los tramos", () => {
    // Una clasificación ocurre DENTRO de un estado. Si contara, partiría el
    // tramo en dos trozos que no corresponden a ningún cambio de estado.
    const t = tiemposDe(
      [
        transicion(T(10, 0), "draft", "submitted"),
        { occurred_at: T(11, 0), detail: { code: "agro" } },
        transicion(T(14, 0), "submitted", "admissible"),
      ],
      AHORA,
    );

    expect(t.tramos).toHaveLength(2);
    expect(t.tramos[0]).toMatchObject({ estado: "submitted", horas: 96 });
  });

  it("una fecha ilegible no rompe el cálculo: ese evento se ignora", () => {
    const t = tiemposDe(
      [
        { occurred_at: "no es una fecha", detail: { from: "draft", to: "submitted" } },
        transicion(T(10, 0), "draft", "submitted"),
        transicion(T(12, 0), "submitted", "admissible"),
      ],
      AHORA,
    );
    expect(t.cicloHoras).toBe(48);
  });

  it("los minutos no se pierden: dos decimales de hora", () => {
    const t = tiemposDe(
      [
        { occurred_at: new Date(Date.UTC(2026, 8, 10, 10, 0)), detail: { from: "a", to: "b" } },
        { occurred_at: new Date(Date.UTC(2026, 8, 10, 10, 30)), detail: { from: "b", to: "c" } },
      ],
      AHORA,
    );
    // Media hora. Redondear a horas enteras la habría convertido en cero, y un
    // ciclo de cero horas se lee como «no pasó nada».
    expect(t.cicloHoras).toBe(0.5);
  });
});
