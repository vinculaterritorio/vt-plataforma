import { describe, it, expect } from "vitest";
import { nombreDeArchivoSubido } from "./nombre";

/** Lo que multer entrega: los bytes UTF-8 del nombre, leídos como latin1. */
const comoLoEntregaMulter = (nombre: string) => Buffer.from(nombre, "utf8").toString("latin1");

describe("el nombre de un archivo subido conserva tildes y eñes", () => {
  it("deshace la lectura en latin1 de multer", () => {
    const real = "Informe técnico año 2025 (versión final).pdf";
    expect(comoLoEntregaMulter(real)).not.toBe(real);
    expect(nombreDeArchivoSubido(comoLoEntregaMulter(real))).toBe(real);
  });

  it("EL LADO QUE DEBE PASAR: un nombre sin tildes no cambia", () => {
    expect(nombreDeArchivoSubido("ficha-2025.pdf")).toBe("ficha-2025.pdf");
  });

  it("un nombre que ya llega bien (fuera de latin1) no se toca", () => {
    expect(nombreDeArchivoSubido("presupuesto — ñuble €.pdf")).toBe("presupuesto — ñuble €.pdf");
  });

  it("un nombre que de verdad era latin1 no se rompe al releerlo", () => {
    // «año.pdf» en latin1 puro: sus bytes no son UTF-8 válido.
    const latin1 = Buffer.from([0x61, 0xf1, 0x6f, 0x2e, 0x70, 0x64, 0x66]).toString("latin1");
    expect(nombreDeArchivoSubido(latin1)).toBe("año.pdf");
  });

  it("sin nombre devuelve vacío, y lo valida quien llama", () => {
    expect(nombreDeArchivoSubido(undefined)).toBe("");
  });
});
