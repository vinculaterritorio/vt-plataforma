/**
 * La regla de `sanitize.ts`, sin base ni HTTP (#219). Lo que se rechaza y,
 * con el mismo peso, lo que NO: una regla que rechaza prosa es otro defecto.
 * Medido antes del arreglo: «once = 11 personas» daba 500 al crear una
 * necesidad, porque el patrón viejo `/on\w+\s*=/` lo leía como `onerror=`.
 */
import { describe, it, expect } from "vitest";
import { DomainError } from "@vt/contracts";
import { esSeguro, validarCuerpo, validarTextoLibre } from "./sanitize";
import { TextoSinMarcasPipe } from "./texto-sin-marcas.pipe";

describe("esSeguro: lo que se rechaza", () => {
  it.each([
    "<img src=x onerror=alert(1)>",
    "<script>alert(1)</script>",
    "<svg onload=alert(1)>",
    "<SCRIPT>x</SCRIPT>",
    "texto </b> suelto",
    "<!-- comentario -->",
    "<?xml version='1.0'?>",
    "<iframe src=//x>",
    "<a href='x'>enlace</a>",
    "javascript:alert(1)",
    "JavaScript :alert(1)",
    "vbscript:msgbox(1)",
    "data:text/html,<p>",
    "data: text/html;base64,AAAA",
    "x onerror=alert(1)",
    "\" onmouseover=\"alert(1)",
    "oncut=robar()",
  ])("rechaza %j", (texto) => {
    expect(esSeguro(texto)).toBe(false);
  });
});

describe("esSeguro: lo que es prosa y se guarda", () => {
  it.each([
    "Riego en «Ñuble», O'Higgins y \"San Carlos\"",
    "Superficie <5 ha y >3 ha",
    "si a < b entonces b > a",
    "once = 11 personas",
    "onda=larga",
    "El script de riego corre a las 20:00",
    "documento, ventana, importar",
    "Tomé & Co.",
    "precio: 3 < 4",
    "Concepción = capital regional",
    "",
  ])("acepta %j", (texto) => {
    expect(esSeguro(texto)).toBe(true);
  });

  it("no recuerda estado entre llamadas (sin bandera g)", () => {
    for (let i = 0; i < 3; i++) {
      expect(esSeguro("<img src=x>")).toBe(false);
      expect(esSeguro("texto limpio")).toBe(true);
    }
  });
});

describe("validarTextoLibre y validarCuerpo", () => {
  const capturar = (fn: () => void): DomainError => {
    try {
      fn();
    } catch (e) {
      return e as DomainError;
    }
    throw new Error("no lanzó");
  };

  it("lanza DomainError VT_VALIDATION_FAILED, no Error: el filtro lo vuelve 400", () => {
    const e = capturar(() => validarTextoLibre("territory", "<img src=x onerror=alert(1)>"));
    expect(e).toBeInstanceOf(DomainError);
    expect(e.code).toBe("VT_VALIDATION_FAILED");
    expect(e.message).toContain("«territorio»");
    expect(e.message).toContain("no se guardó nada");
    expect(e.message).toContain("Escríbelo como texto");
  });

  it("null, undefined, números y booleanos pasan", () => {
    expect(() => validarTextoLibre("x", null)).not.toThrow();
    expect(() => validarTextoLibre("x", undefined)).not.toThrow();
    expect(() => validarCuerpo({ a: 1, b: true, c: null })).not.toThrow();
  });

  it("recorre objetos y listas anidados y nombra la ruta del campo", () => {
    const e = capturar(() => validarCuerpo({ items: [{ title: "ok" }, { title: "<svg onload=x>" }] }));
    expect(e.message).toContain("items[1].title");
  });

  it("una clave con marcas también se rechaza", () => {
    expect(() => validarCuerpo({ "<img src=x onerror=y>": "texto" })).toThrow(DomainError);
  });
});

describe("TextoSinMarcasPipe", () => {
  const pipe = new TextoSinMarcasPipe();

  it("rechaza el cuerpo con marcas", () => {
    expect(() => pipe.transform({ territory: "<img src=x>" }, { type: "body" })).toThrow(DomainError);
  });

  it("no mira query ni parámetros: buscar «<b» no es guardarlo", () => {
    expect(pipe.transform("<b", { type: "query" })).toBe("<b");
    expect(pipe.transform("<b", { type: "param" })).toBe("<b");
  });

  it("devuelve el mismo valor: no reescribe", () => {
    const cuerpo = { title: "Riego «Ñuble»" };
    expect(pipe.transform(cuerpo, { type: "body" })).toBe(cuerpo);
  });
});
