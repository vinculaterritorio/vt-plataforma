/**
 * La ruta de vuelta sobrevive a un reinicio de la API.
 *
 * ───────────────────────────────────────────────────────── QUÉ SE PERDÍA
 *
 * `pkceInFlight` es un `Map` en memoria del proceso. En desarrollo local la API
 * se reinicia con cada recarga en caliente, y eso ocurre justo mientras la
 * persona está en la pantalla de Google — el tramo del flujo en el que más
 * tiempo pasa fuera de nuestro proceso.
 *
 * Al volver, el `state` y el `codeVerifier` se recuperaban de la cookie de
 * contingencia (por eso el ingreso SÍ funcionaba), pero el destino no estaba en
 * esa cookie: se caía al `/mi-trabajo` por defecto. El síntoma que se reporta
 * como «el sistema no respeta redirect_to» no es que el parámetro no llegue, es
 * que se evapora con el proceso.
 *
 * Estas pruebas van contra las funciones de serialización, no contra el
 * controlador entero: lo que se perdía era exactamente el viaje de ida y vuelta
 * por la cookie, y ahí es donde hay que fijarlo para que no se vuelva a soltar.
 */
import { describe, it, expect } from "vitest";
import { serializePkceCookie, parsePkceCookie } from "./auth.controller";

const STATE = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const VERIFIER = "dBjftJeZ4CVPmB92K27uhbUJU1p1r_wW1gFWFOEjXk";

/** Lo que llegaría en la cabecera Cookie del navegador. */
function comoCabecera(valor: string): string {
  return `otra=x; vt_login=${encodeURIComponent(valor)}; mas=y`;
}

describe("la ruta de vuelta viaja en la cookie de contingencia", () => {
  it("un destino escrito se recupera intacto tras el reinicio", () => {
    const cookie = serializePkceCookie(STATE, VERIFIER, "/mi-trabajo");
    const leido = parsePkceCookie(comoCabecera(cookie));
    expect(leido).toEqual({ state: STATE, codeVerifier: VERIFIER, redirectTo: "/mi-trabajo" });
  });

  it("sobrevive una ruta con query, que es el caso real del middleware", () => {
    // El middleware escribe `${pathname}${search}`, no solo el pathname.
    const destino = "/needs?status=draft&q=r%C3%ADo";
    const leido = parsePkceCookie(comoCabecera(serializePkceCookie(STATE, VERIFIER, destino)));
    expect(leido?.redirectTo).toBe(destino);
  });

  it("sin destino, la cookie sigue teniendo el formato de antes", () => {
    // Compatibilidad: una cookie emitida por la versión anterior tiene que
    // seguir sirviendo para recuperar el intento en curso.
    expect(serializePkceCookie(STATE, VERIFIER)).toBe(`${STATE}.${VERIFIER}`);
    expect(parsePkceCookie(comoCabecera(`${STATE}.${VERIFIER}`))).toEqual({
      state: STATE,
      codeVerifier: VERIFIER,
    });
  });
});

describe("lo que vuelve del navegador se valida otra vez", () => {
  /*
   * Que la cookie la hayamos escrito nosotros no la vuelve confiable: viaja por
   * el navegador. Un destino manipulado NO puede convertirse en una redirección
   * abierta, y tampoco puede tumbar el ingreso.
   */
  const manipulados = [
    ["otro dominio", "//evil.example/x"],
    ["esquema absoluto", "https://evil.example"],
    ["ruta relativa", "mi-trabajo"],
    ["barra invertida", "/mi\trabajo"],
    ["salto de línea en cabecera", "/mi\ntrabajo"],
    ["retorno de carro", "/mi\rtrabajo"],
  ] as const;

  for (const [nombre, destino] of manipulados) {
    it(`descarta el destino (${nombre}) pero conserva el intento`, () => {
      const cookie = `${STATE}.${VERIFIER}.${Buffer.from(destino, "utf8").toString("base64url")}`;
      const leido = parsePkceCookie(comoCabecera(cookie));
      // El ingreso sigue en pie: perder la vuelta es un incordio, rechazar el
      // login entero por una cookie tocada sería una regresión.
      expect(leido?.state).toBe(STATE);
      expect(leido?.codeVerifier).toBe(VERIFIER);
      expect(leido?.redirectTo).toBeUndefined();
    });
  }

  it("un tercer segmento que no es base64url no rompe nada", () => {
    const leido = parsePkceCookie(comoCabecera(`${STATE}.${VERIFIER}.@@@no-es-base64@@@`));
    expect(leido?.state).toBe(STATE);
    expect(leido?.redirectTo).toBeUndefined();
  });

  it("sin cookie, no hay intento que recuperar", () => {
    expect(parsePkceCookie(undefined)).toBeNull();
    expect(parsePkceCookie("otra=x; mas=y")).toBeNull();
  });
});
