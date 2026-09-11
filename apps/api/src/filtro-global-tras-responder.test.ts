/**
 * El filtro global cuando el error llega TARDE.
 *
 * ────────────────────────────────────────────────────── POR QUÉ EXISTE ESTA PRUEBA
 *
 * Ésta mide la mitad que el otro arreglo dejaría sin medir, y la distinción
 * importa: `idempotencia-respuesta-propia.test.ts` arregla la CAUSA de un error
 * tardío concreto —el interceptor serializando un `Response`—, y en cuanto esa
 * causa desaparece, esa prueba deja de recorrer este camino. Quedaría un control
 * probado por un solo lado: se podría deshacer entero y todo seguiría verde.
 *
 * Lo que aquí se fija es la defensa, no la causa: da igual QUÉ falle después de
 * responder —`@Res()`, un stream, trabajo posterior al envío—, el precio no
 * puede ser el proceso. `response.json()` sobre una respuesta ya enviada lanza
 * `ERR_HTTP_HEADERS_SENT` desde dentro del propio filtro, donde no hay nadie que
 * lo recoja, y Node se lleva el servidor por delante.
 *
 * Se prueba por los dos lados, que es lo único que distingue una defensa de un
 * adorno: que NO escribe cuando la respuesta ya salió, y que SÍ escribe —con su
 * estado, su código y su correlationId— cuando todavía no.
 */
import { describe, it, expect, vi } from "vitest";
import type { ArgumentsHost } from "@nestjs/common";
import { GlobalExceptionFilter } from "./app.module";

/** Un doble de `Response` que anota lo que le hacen. */
function respuestaFalsa(opciones: { headersSent: boolean; writableEnded?: boolean }) {
  const registro = { status: null as number | null, cuerpo: null as any, cerrada: false };
  const res: any = {
    headersSent: opciones.headersSent,
    writableEnded: opciones.writableEnded ?? false,
    status(n: number) {
      registro.status = n;
      return res;
    },
    json(c: unknown) {
      // Se comporta como Express: escribir con los encabezados ya enviados
      // lanza. Si el doble no lanzara, la prueba pasaría con el defecto puesto.
      if (res.headersSent) {
        const e: any = new Error("Cannot set headers after they are sent to the client");
        e.code = "ERR_HTTP_HEADERS_SENT";
        throw e;
      }
      registro.cuerpo = c;
      return res;
    },
    end() {
      registro.cerrada = true;
      res.writableEnded = true;
    },
  };
  return { res, registro };
}

const anfitrion = (res: any): ArgumentsHost =>
  ({
    switchToHttp: () => ({
      getResponse: () => res,
      getRequest: () => ({ correlationId: "corr-de-prueba" }),
    }),
  }) as unknown as ArgumentsHost;

describe("filtro global · un error después de responder no puede tumbar el proceso", () => {
  it("con la respuesta ya enviada: no lanza, no reescribe, y deja constancia", () => {
    const { res, registro } = respuestaFalsa({ headersSent: true });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      expect(
        () => new GlobalExceptionFilter().catch(new Error("algo falló tarde"), anfitrion(res)),
        "el filtro lanzó con la respuesta ya enviada: eso mata el proceso",
      ).not.toThrow();

      expect(registro.cuerpo, "reescribió un cuerpo sobre una respuesta ya enviada").toBeNull();
      expect(registro.cerrada, "no cerró la respuesta a medias: el cliente espera al timeout").toBe(
        true,
      );

      const dicho = error.mock.calls.map((c) => c.join(" ")).join("\n");
      expect(
        dicho,
        "el fallo desapareció sin rastro: nadie sabría que ocurrió",
      ).toContain("[error-tras-responder]");
      expect(dicho, "la constancia no permite cruzarlo con la petición").toContain(
        "corr-de-prueba",
      );
    } finally {
      error.mockRestore();
    }
  });

  it("no cierra dos veces lo que ya estaba cerrado", () => {
    // `end()` sobre una respuesta terminada vuelve a lanzar, y estaríamos en el
    // mismo sitio por otra puerta.
    const { res, registro } = respuestaFalsa({ headersSent: true, writableEnded: true });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      new GlobalExceptionFilter().catch(new Error("tarde y ya cerrada"), anfitrion(res));
      expect(registro.cerrada, "volvió a cerrar una respuesta ya terminada").toBe(false);
    } finally {
      error.mockRestore();
    }
  });

  it("y el lado que debe seguir funcionando: si no se ha respondido, responde", () => {
    const { res, registro } = respuestaFalsa({ headersSent: false });

    new GlobalExceptionFilter().catch(new Error("falló antes de responder"), anfitrion(res));

    expect(registro.status, "dejó de responder 500 a los errores no controlados").toBe(500);
    expect(registro.cuerpo?.error?.code, "perdió el código del contrato").toBe("VT_INTERNAL_ERROR");
    expect(
      registro.cuerpo?.error?.correlationId,
      "perdió el correlationId, que es lo que permite cruzar el log",
    ).toBe("corr-de-prueba");
    expect(
      registro.cuerpo?.error?.message,
      "filtró el mensaje interno al cliente",
    ).not.toContain("falló antes de responder");
  });
});
