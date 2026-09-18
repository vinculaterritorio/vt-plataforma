/**
 * El PKCE en vuelo no puede crecer sin límite.
 *
 * ──────────────────────────────────────────────────────────── QUÉ SE ESCAPABA
 *
 * `pkceInFlight` es un `Map` del proceso: `GET /api/v1/auth/login` —ruta
 * PÚBLICA, sin sesión— mete una entrada con su `codeVerifier`, y sólo se borra
 * si vuelve el callback. Nada purgaba lo caducado. Cada ingreso abandonado —la
 * persona cierra la pestaña, el proveedor no vuelve, un rastreador toca la
 * ruta— dejaba un secreto en memoria PARA SIEMPRE.
 *
 * A escala de una demo no se nota. A escala nacional son dos cosas a la vez: una
 * fuga de memoria proporcional a los ingresos que no terminan, y una superficie
 * que cualquiera puede empujar sin autenticarse, porque para crecer el mapa sólo
 * hace falta pedir la ruta de login muchas veces.
 *
 * El arreglo tiene dos mitades y las dos se prueban aquí: se purga lo caducado
 * en cada escritura, y hay un TOPE que no se puede pasar ni aunque todo lo
 * guardado siga vigente. Lo segundo importa porque lo primero no basta: diez mil
 * logins en el mismo minuto están todos vivos.
 */
import { describe, it, expect, beforeEach } from "vitest";
import {
  recordarPkce,
  tomarPkce,
  olvidarPkce,
  vaciarPkceEnVuelo,
  cuantosPkceEnVuelo,
  TOPE_PKCE_EN_VUELO,
} from "./auth.controller";

const T0 = 1_700_000_000_000;
const DIEZ_MIN = 10 * 60 * 1000;

const guardar = (state: string, ahora = T0) =>
  recordarPkce(state, { state, codeVerifier: "v-" + state, expiresAt: ahora + DIEZ_MIN }, ahora);

beforeEach(() => vaciarPkceEnVuelo());

describe("PKCE en vuelo · lo caducado se purga", () => {
  it("guardar purga lo que ya venció, sin tocar lo vigente", () => {
    guardar("viejo", T0);
    guardar("tambien-viejo", T0);
    expect(cuantosPkceEnVuelo()).toBe(2);

    // Once minutos después: los dos primeros están muertos.
    guardar("nuevo", T0 + 11 * 60 * 1000);

    expect(cuantosPkceEnVuelo()).toBe(1);
    expect(tomarPkce("nuevo")).not.toBeNull();
    expect(tomarPkce("viejo")).toBeNull();
  });

  it("lo vigente NO se purga por el paso de otro login", () => {
    guardar("a", T0);
    guardar("b", T0 + 60_000); // un minuto después, el primero sigue vivo
    expect(cuantosPkceEnVuelo()).toBe(2);
  });
});

describe("PKCE en vuelo · el tope", () => {
  it("no pasa del tope aunque TODO lo guardado esté vigente", () => {
    // Todos en el mismo instante: la purga no tiene nada que tirar, y aun así el
    // mapa no puede crecer. Esta es la mitad que cierra el empujón desde fuera.
    for (let i = 0; i < TOPE_PKCE_EN_VUELO + 50; i++) guardar("s" + i, T0);
    expect(cuantosPkceEnVuelo()).toBeLessThanOrEqual(TOPE_PKCE_EN_VUELO);
  });

  it("al desalojar se va lo que muere ANTES, no lo que acaba de entrar", () => {
    // El que caduca primero es el que menos vida útil le queda a quien lo espera.
    recordarPkce("elMasCercano", { state: "elMasCercano", codeVerifier: "v", expiresAt: T0 + 1000 }, T0);
    for (let i = 0; i < TOPE_PKCE_EN_VUELO; i++) {
      recordarPkce("s" + i, { state: "s" + i, codeVerifier: "v", expiresAt: T0 + DIEZ_MIN }, T0);
    }
    expect(tomarPkce("elMasCercano")).toBeNull();
    expect(tomarPkce("s" + (TOPE_PKCE_EN_VUELO - 1))).not.toBeNull();
  });
});

describe("PKCE en vuelo · lo que el callback necesita sigue igual", () => {
  it("tomar devuelve la entrada UNA vez: un callback repetido no la reusa", () => {
    guardar("uno");
    expect(tomarPkce("uno")?.codeVerifier).toBe("v-uno");
    expect(tomarPkce("uno")).toBeNull();
  });

  it("tomar devuelve lo CADUCADO también: quien decide es el callback", () => {
    // No se silencia: si `tomar` se tragara lo vencido, el callback caería a la
    // cookie de contingencia y le daría diez minutos nuevos a un state muerto.
    recordarPkce("vencido", { state: "vencido", codeVerifier: "v", expiresAt: T0 - 1 }, T0 - 2);
    const dato = tomarPkce("vencido");
    expect(dato).not.toBeNull();
    expect(dato!.expiresAt).toBeLessThan(T0);
  });

  it("olvidar borra sin devolver nada, y no falla si no estaba", () => {
    guardar("dos");
    olvidarPkce("dos");
    expect(tomarPkce("dos")).toBeNull();
    expect(() => olvidarPkce("no-existe")).not.toThrow();
  });
});
