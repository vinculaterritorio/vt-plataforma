/**
 * Los reintentos del acceso, probados POR LOS DOS LADOS.
 *
 * El reloj se INYECTA: ninguna de estas pruebas espera de verdad. Una suite que
 * duerme 550 ms por caso enseña a no correrla, y además mediría el `setTimeout`
 * de Node en vez de la política.
 *
 * El caso central de este archivo es el que da nombre al requisito: que una
 * llamada NO idempotente no se repita cuando el proveedor SÍ contestó. Si eso
 * se rompe, el código de autorización se quema en el primer intento y el
 * segundo devuelve `invalid_grant`, tapando el error real con otro peor de
 * entender.
 */
import { describe, it, expect } from "vitest";
import {
  conReintentosIdempotente,
  conReintentosSoloSinRespuesta,
  mereceOtroIntento,
  SinMasIntentos,
  ESPERAS_MS,
  REINTENTOS,
} from "@vt/auth";

/** Un reloj que no duerme y apunta lo que le pidieron esperar. */
function relojDeMentira() {
  const esperas: number[] = [];
  return { esperas, espera: async (ms: number) => void esperas.push(ms) };
}

/** Un llamador guionado: cada entrada es un estado HTTP o un error a lanzar. */
function guion(...pasos: (number | Error)[]) {
  const llamadas: number[] = [];
  let i = 0;
  return {
    llamadas,
    llamar: async () => {
      const paso = pasos[Math.min(i, pasos.length - 1)]!;
      llamadas.push(++i);
      if (paso instanceof Error) throw paso;
      return { status: paso };
    },
  };
}

const RED_CAIDA = () => new Error("fetch failed: ECONNREFUSED");

describe("qué merece otro intento", () => {
  it("5xx y 429 sí; el resto de 4xx no", () => {
    // 5xx es del proveedor y suele pasarse solo. 429 es «vas muy rápido» y
    // esperar es lo que pide. Un 400 o un 401 es culpa de la petición:
    // repetirla da lo mismo y retrasa el error real.
    expect([500, 502, 503, 599, 429].map(mereceOtroIntento)).toEqual([
      true, true, true, true, true,
    ]);
    expect([200, 204, 400, 401, 403, 404, 422].map(mereceOtroIntento)).toEqual([
      false, false, false, false, false, false, false,
    ]);
  });
});

describe("llamada idempotente (descubrimiento, JWKS)", () => {
  it("a la primera: una llamada y cero esperas", async () => {
    const g = guion(200);
    const r = relojDeMentira();
    const res = await conReintentosIdempotente("x", g.llamar, { espera: r.espera });
    expect(res.status).toBe(200);
    expect(g.llamadas).toHaveLength(1);
    expect(r.esperas).toEqual([]);
  });

  it("un hipo de red y luego bien: se reintenta", async () => {
    // Es el caso que este módulo existe para ganar: doscientos milisegundos de
    // red que hoy dejaban a una persona fuera.
    const g = guion(RED_CAIDA(), 200);
    const r = relojDeMentira();
    const res = await conReintentosIdempotente("x", g.llamar, { espera: r.espera });
    expect(res.status).toBe(200);
    expect(g.llamadas).toHaveLength(2);
    expect(r.esperas).toEqual([ESPERAS_MS[0]]);
  });

  it("un 500 y luego bien: también se reintenta", async () => {
    const g = guion(500, 200);
    const r = relojDeMentira();
    const res = await conReintentosIdempotente("x", g.llamar, { espera: r.espera });
    expect(res.status).toBe(200);
    expect(g.llamadas).toHaveLength(2);
  });

  it("un 404 NO se reintenta: repetirlo da lo mismo", async () => {
    const g = guion(404, 200);
    const r = relojDeMentira();
    const res = await conReintentosIdempotente("x", g.llamar, { espera: r.espera });
    expect(res.status).toBe(404);
    expect(g.llamadas, "reintentó un 404").toHaveLength(1);
  });

  it("si el proveedor siempre da 500, se DEVUELVE su respuesta, no un error nuestro", async () => {
    // Quien llama ya sabe interpretar el estado del proveedor. Inventar aquí un
    // error propio le quitaría el dato que necesita para explicar qué pasó.
    const g = guion(503);
    const r = relojDeMentira();
    const res = await conReintentosIdempotente("x", g.llamar, { espera: r.espera });
    expect(res.status).toBe(503);
    expect(g.llamadas).toHaveLength(REINTENTOS + 1);
    expect(r.esperas).toEqual([...ESPERAS_MS]);
  });

  it("si la red nunca responde, lanza y conserva la causa", async () => {
    const g = guion(RED_CAIDA());
    const r = relojDeMentira();
    await expect(
      conReintentosIdempotente("descubrimiento OIDC", g.llamar, { espera: r.espera }),
    ).rejects.toBeInstanceOf(SinMasIntentos);
    expect(g.llamadas).toHaveLength(REINTENTOS + 1);
  });

  it("el error dice QUÉ se intentaba y cuántas veces", async () => {
    // Un «fetch failed» suelto en el registro no dice si cayó el descubrimiento,
    // el canje o las claves, y son tres problemas distintos.
    const g = guion(RED_CAIDA());
    try {
      await conReintentosIdempotente("JWKS del proveedor", g.llamar, {
        espera: relojDeMentira().espera,
      });
      expect.unreachable("debía lanzar");
    } catch (error) {
      const e = error as SinMasIntentos;
      expect(e.message).toContain("JWKS del proveedor");
      expect(e.message).toContain(String(REINTENTOS + 1));
      expect((e as Error & { cause?: Error }).cause?.message).toContain("ECONNREFUSED");
    }
  });
});

describe("llamada NO idempotente (el canje del código)", () => {
  it("un 500 del proveedor NO se repite: el código ya pudo quemarse", async () => {
    /*
     * ÉSTE es el caso que separa «reintentar» de «reintentar de forma
     * idempotente», y el que rompería usar una sola política para las tres
     * llamadas.
     *
     * El código de autorización vale UNA vez. Si el proveedor contestó --lo que
     * sea-- la petición llegó, y repetirla devolvería `invalid_grant`: un error
     * distinto del real, y mucho peor de diagnosticar.
     */
    const g = guion(500, 200);
    const r = relojDeMentira();
    const res = await conReintentosSoloSinRespuesta("canje", g.llamar, { espera: r.espera });
    expect(res.status, "devolvió el segundo intento: repitió un POST no idempotente").toBe(500);
    expect(g.llamadas, "repitió el canje habiendo respuesta").toHaveLength(1);
    expect(r.esperas).toEqual([]);
  });

  it("un 429 tampoco: aquí la regla es «hubo respuesta», no «qué respuesta»", async () => {
    const g = guion(429, 200);
    const res = await conReintentosSoloSinRespuesta("canje", g.llamar, {
      espera: relojDeMentira().espera,
    });
    expect(res.status).toBe(429);
    expect(g.llamadas).toHaveLength(1);
  });

  it("sin respuesta SÍ se repite: el proveedor no llegó a ver nada", async () => {
    const g = guion(RED_CAIDA(), 200);
    const r = relojDeMentira();
    const res = await conReintentosSoloSinRespuesta("canje", g.llamar, { espera: r.espera });
    expect(res.status).toBe(200);
    expect(g.llamadas).toHaveLength(2);
    expect(r.esperas).toEqual([ESPERAS_MS[0]]);
  });

  it("y si nunca hay respuesta, lanza tras el tope", async () => {
    const g = guion(RED_CAIDA());
    await expect(
      conReintentosSoloSinRespuesta("canje del código OIDC", g.llamar, {
        espera: relojDeMentira().espera,
      }),
    ).rejects.toBeInstanceOf(SinMasIntentos);
    expect(g.llamadas).toHaveLength(REINTENTOS + 1);
  });
});

describe("el tope", () => {
  it("es limitado de verdad: nunca supera REINTENTOS + 1 llamadas", async () => {
    // «Controlados y limitados» son las otras dos palabras del requisito. Sin
    // esta prueba, un bucle mal escrito reintentaría para siempre y el síntoma
    // sería una pantalla colgada, no un error.
    const g = guion(RED_CAIDA());
    await conReintentosIdempotente("x", g.llamar, {
      espera: relojDeMentira().espera,
      reintentos: 5,
    }).catch(() => undefined);
    expect(g.llamadas).toHaveLength(6);
  });

  it("con cero reintentos se llama UNA vez", async () => {
    const g = guion(RED_CAIDA());
    await conReintentosIdempotente("x", g.llamar, {
      espera: relojDeMentira().espera,
      reintentos: 0,
    }).catch(() => undefined);
    expect(g.llamadas).toHaveLength(1);
  });
});
