/**
 * La política del alcance territorial — decisión 4 de ADR-075.
 *
 * Las dos ramas se prueban. Con sólo la del default, cambiar la política sería
 * confiar en que la otra funciona porque está escrita.
 */
import { describe, it, expect } from "vitest";
import {
  ALCANCE_POR_DEFECTO,
  alcanceDeLaFila,
  alcanceVigente,
  realzaCoberturaEnLaRed,
} from "./alcance";

describe("alcanceVigente", () => {
  it("sin variable, el default es domicilio Y cobertura", () => {
    expect(alcanceVigente({})).toBe("domicilio_y_cobertura");
    expect(ALCANCE_POR_DEFECTO).toBe("domicilio_y_cobertura");
  });

  it("la variable vacía es como no ponerla", () => {
    expect(alcanceVigente({ VT_ALCANCE_TERRITORIAL: "   " })).toBe("domicilio_y_cobertura");
  });

  it("LA OTRA RAMA existe y se puede elegir", () => {
    expect(alcanceVigente({ VT_ALCANCE_TERRITORIAL: "solo_domicilio" })).toBe("solo_domicilio");
  });

  /*
   * EL LADO QUE DEBE FALLAR.
   *
   * Un `?? ALCANCE_POR_DEFECTO` pasaría las tres de arriba y convertiría una
   * errata de despliegue en un cambio de comportamiento silencioso: escribir
   * `domicilio` en vez de `solo_domicilio` ampliaría el filtro sin que nadie lo
   * pidiera, y nadie lo vería hasta que alguien contara resultados.
   */
  it("un valor desconocido LANZA, no cae al default", () => {
    expect(() => alcanceVigente({ VT_ALCANCE_TERRITORIAL: "domicilio" })).toThrow(
      /no es un valor conocido/,
    );
  });
});

describe("alcanceDeLaFila", () => {
  it("distingue las tres procedencias", () => {
    expect(alcanceDeLaFila(true, false)).toBe("domicilio");
    expect(alcanceDeLaFila(false, true)).toBe("cobertura");
    expect(alcanceDeLaFila(true, true)).toBe("ambas");
  });
});

describe("realzaCoberturaEnLaRed · decisión 3, y su default es el CONTRARIO", () => {
  it("por defecto el mapa NO realza por cobertura", () => {
    expect(realzaCoberturaEnLaRed({})).toBe(false);
    expect(realzaCoberturaEnLaRed({ VT_RED_REALZA_COBERTURA: "no" })).toBe(false);
  });

  it("LA OTRA RAMA existe y se puede encender", () => {
    expect(realzaCoberturaEnLaRed({ VT_RED_REALZA_COBERTURA: "si" })).toBe(true);
  });

  /*
   * Lo mismo que arriba y por lo mismo: `VT_RED_REALZA_COBERTURA=true` o `=1`
   * son erratas plausibles, y un `=== "si"` mudo las trataría como «no» sin que
   * nadie se enterara de que la política no se encendió.
   */
  it("un valor desconocido LANZA, no se interpreta como «no»", () => {
    expect(() => realzaCoberturaEnLaRed({ VT_RED_REALZA_COBERTURA: "true" })).toThrow(
      /no es un valor conocido/,
    );
  });
});
