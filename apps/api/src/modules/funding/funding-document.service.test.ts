/**
 * El tope de tamaño de un documento de checklist, por los dos lados.
 *
 * ¿Por qué no está en `financiamiento-http.test.ts` con los demás? Porque
 * probarlo por HTTP exige mandar 10 MiB + 1 byte, que en base64 son ~14 MB de
 * cuerpo, y por multipart otro tanto: entre 3 y 5 segundos por aserción para
 * comprobar una comparación de enteros. `validarArchivo` está exportada y es la
 * MISMA función que llama `adjuntarDocumento` antes de tocar la base —no una
 * copia— así que aquí se ejerce el control de verdad, no una imitación.
 *
 * Lo que este archivo NO prueba, y hay que saberlo: que el controlador conecte
 * esa función. Eso lo prueban los casos de mime y de archivo vacío del test HTTP,
 * que sí pasan por la ruta entera.
 *
 * El tope es el mismo CHECK físico de 0007 (`size_bytes <= 10485760`). Se
 * comprueba en la aplicación ANTES para que el mensaje sea una frase y no el
 * nombre de una restricción dentro de un 500.
 */
import { describe, it, expect } from "vitest";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { validarArchivo, MAX_BYTES_DOCUMENTO } from "./funding-document.service";

/** Un buffer del tamaño pedido sin reservarlo byte a byte. */
/**
 * Un PDF de `n` bytes que EMPIEZA como un PDF de verdad.
 *
 * Antes era `Buffer.alloc(n, 0x61)` —diez millones de letras «a»— y bastaba,
 * porque nadie miraba el contenido. Desde el 07-09-2026 sí se mira
 * (VT-INT-SEC-001, ahora cableado en las tres puertas de subida), y un archivo
 * de puras «a» declarado como PDF se rechaza con razón: no es un PDF.
 *
 * El relleno no puede llevar «/JavaScript» ni las otras marcas de acción
 * automática, así que se rellena con un carácter y ya.
 */
const CABECERA_PDF = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const bytes = (n: number) =>
  Buffer.concat([CABECERA_PDF, Buffer.alloc(Math.max(0, n - CABECERA_PDF.length), 0x61)]);

const pdf = (n: number) => ({
  fileName: "carta.pdf",
  mimeType: "application/pdf",
  content: bytes(n),
});

describe("el tope de 10 MiB por documento", () => {
  it("el número es el mismo que el CHECK de 0007", () => {
    // Si alguien lo sube aquí sin subir el CHECK, el archivo pasaría la
    // validación y lo rechazaría la base con un 500 y el nombre de la
    // restricción dentro.
    expect(MAX_BYTES_DOCUMENTO).toBe(10_485_760);
  });

  it("un archivo EXACTAMENTE en el tope pasa", () => {
    // El lado que tiene que pasar. Con `>=` en vez de `>` este caso se caería y
    // nadie lo notaría: 10 MiB clavados es un tamaño que no se da por accidente.
    const archivo = validarArchivo(pdf(MAX_BYTES_DOCUMENTO));
    expect(archivo.content.length).toBe(MAX_BYTES_DOCUMENTO);
  });

  it("un byte por encima NO pasa, y lo dice en castellano", () => {
    try {
      validarArchivo(pdf(MAX_BYTES_DOCUMENTO + 1));
      throw new Error("no lanzó: un archivo de 10 MiB + 1 entró");
    } catch (e) {
      expect(e).toBeInstanceOf(DomainError);
      const err = e as DomainError;
      expect(err.code).toBe(ErrorCodes.VALIDATION_FAILED);
      // El mensaje NO puede ser el nombre de una restricción de PostgreSQL:
      // quien sube tiene que saber qué hacer al leerlo.
      expect(err.message).toMatch(/10 MB/);
      expect(err.message).not.toMatch(/size_bytes|constraint|check/i);
    }
  });

  it("el mime se normaliza antes de compararlo", () => {
    // «text/plain; charset=utf-8» es lo que manda un navegador de verdad. Sin
    // normalizar, la lista blanca lo rechazaría y el rechazo parecería un
    // capricho.
    const archivo = validarArchivo({
      fileName: "notas.txt",
      mimeType: "Text/Plain; charset=UTF-8",
      content: Buffer.from("hola"),
    });
    expect(archivo.mimeType).toBe("text/plain");
  });
});
