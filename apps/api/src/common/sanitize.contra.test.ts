/**
 * QA CONTRA de #219, adoptada al repositorio.
 *
 * Origen: `F:/Code/qa-219/contra-219.test.mjs` (node:test), escrita por el
 * agente QA contra dd01932. Sobre dd01932 daba 3 pass · 4 fail · 2 todo
 * (`F:/Code/qa-219/contra-219.resultado.txt`). Se porta a vitest con los MISMOS
 * casos, y los dos «todo» pasan a ser controles firmes porque la regla ya los
 * admite. Se añaden los casos del informe de QA que no estaban en su suite:
 * F09/F13 (esquema anclado), F05/F06 (lista de eventos), F08/F10 (contactos
 * entre ángulos), T6 (lista en vez de texto) y el nombre del proveedor OIDC y
 * las sugerencias del modelo.
 */
import { describe, it, expect } from "vitest";
import { DomainError } from "@vt/contracts";
import {
  esSeguro,
  etiqueta,
  nombreVisibleSeguro,
  validarCampoDeTexto,
  validarCuerpo,
  validarTextoLibre,
  PROFUNDIDAD_MAXIMA,
} from "./sanitize";
import { sugerenciasSinMarcas } from "../modules/ai/sugerencias.repo";
import type { Sugerencia } from "../modules/ai/ai.port";

const codigo = (fn: () => void): string | null => {
  try {
    fn();
    return null;
  } catch (e) {
    return (e as { code?: string; name?: string }).code ?? (e as Error).name ?? String(e);
  }
};

// ── RESISTE (regresión: que siga así) ─────────────────────────────────────

describe("RESISTE", () => {
  it.each([
    "<ImG sRc=x OnErRoR=alert(1)>",
    "<img\nsrc=x\nonerror=alert(1)>",
    "<img\tsrc=x\r\nonerror\n=\nalert(1)>",
    "<svg/onload=alert(1)>",
    "<a href=javascript:alert(1)>x</a>",
    "</title><script>",
    "<!--x-->",
    "<?xml?>",
    "\" onmouseover=\"alert(1)",
    "x/onerror=alert(1)",
    "< img src=x onerror=alert(1)>",
    "\u0001javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "javascript :alert(1)",
    "vbscript:msgbox(1)",
    "data:text/html;base64,AAAA",
  ])("rechaza %j", (v) => expect(esSeguro(v)).toBe(false));

  it("claves y valores anidados en listas y objetos", () => {
    expect(codigo(() => validarCuerpo({ a: [{ b: "<script>" }] }))).toBe("VT_VALIDATION_FAILED");
    expect(codigo(() => validarCuerpo({ "<img src=x onerror=1>": "v" }))).toBe("VT_VALIDATION_FAILED");
  });

  it.each([
    "Riego en «Ñuble» y O'Higgins",
    "Predios de «<5 ha»",
    "si a < b",
    "once = 11 personas",
    "onda = 3; ontología=sí",
    "temperaturas <-5 °C",
    "&lt;script&gt; como texto literal",
  ])("admite la prosa %j", (v) => expect(esSeguro(v)).toBe(true));
});

// ── ROMPÍA sobre dd01932, cerrado aquí ────────────────────────────────────

describe("ROMPÍA: esquema partido con TAB, LF o CR (el analizador de URL los quita)", () => {
  it.each([
    "java\tscript:alert(1)",
    "java\nscript:alert(1)",
    "jav\ra\tscript:alert(1)",
    "vb\tscript:x",
    "data:text/\nhtml,x",
    "  \tjavascript:alert(1)",
  ])("rechaza %j", (v) => expect(esSeguro(v)).toBe(false));
});

describe("ROMPÍA: anidamiento profundo", () => {
  it("30.000 listas anidadas dan VT_VALIDATION_FAILED, no RangeError", () => {
    const n = 30000;
    const hondo = JSON.parse("[".repeat(n) + "]".repeat(n));
    expect(codigo(() => validarCuerpo({ z: hondo }))).toBe("VT_VALIDATION_FAILED");
  });

  it("el tope está justo en PROFUNDIDAD_MAXIMA: un nivel menos pasa", () => {
    const anidar = (n: number): unknown => (n === 0 ? "x" : [anidar(n - 1)]);
    expect(() => validarCuerpo(anidar(PROFUNDIDAD_MAXIMA))).not.toThrow();
    expect(codigo(() => validarCuerpo(anidar(PROFUNDIDAD_MAXIMA + 1)))).toBe("VT_VALIDATION_FAILED");
  });
});

describe("ROMPÍA: U+0000", () => {
  it("se rechaza con VT_VALIDATION_FAILED y un mensaje propio", () => {
    let e: DomainError | null = null;
    try {
      validarTextoLibre("title", "a\u0000b");
    } catch (x) {
      e = x as DomainError;
    }
    expect(e?.code).toBe("VT_VALIDATION_FAILED");
    expect(e?.message).toContain("carácter nulo");
    expect(e?.message).toContain("no se guardó nada");
  });

  it("también dentro de un cuerpo anidado", () => {
    expect(codigo(() => validarCuerpo({ a: { b: "x\u0000" } }))).toBe("VT_VALIDATION_FAILED");
  });
});

describe("ROMPÍA: un campo de texto enviado como lista", () => {
  it("es 400 con un mensaje que dice que tiene que ser texto", () => {
    let e: DomainError | null = null;
    try {
      validarCampoDeTexto("title", ["… <", "img src=x>"]);
    } catch (x) {
      e = x as DomainError;
    }
    expect(e?.code).toBe("VT_VALIDATION_FAILED");
    expect(e?.message).toContain("«título»");
    expect(e?.message).toContain("tiene que ser texto");
    expect(e?.details).toEqual([{ field: "title" }]);
  });

  it("números y objetos tampoco; null y ausente sí pasan", () => {
    expect(codigo(() => validarCampoDeTexto("title", 5))).toBe("VT_VALIDATION_FAILED");
    expect(codigo(() => validarCampoDeTexto("title", { a: 1 }))).toBe("VT_VALIDATION_FAILED");
    expect(codigo(() => validarCampoDeTexto("title", null))).toBeNull();
    expect(codigo(() => validarCampoDeTexto("title", undefined))).toBeNull();
  });
});

// ── Falsos positivos de dd01932, ahora controles firmes ───────────────────

describe("CONTROL: prosa que dd01932 rechazaba y se tiene que guardar", () => {
  it.each([
    "Curso de JavaScript: fundamentos", // F09
    "Data: text/html no aplica", // F13
    "modalidad online = 30%", // F06
    "ongoing=yes", // F05
    "Contacto: Juan Pérez <juan@ubb.cl>", // F08
    "Ver <https://www.gore.cl>", // F10
    "Bases en <https://www.corfo.cl/sites/cpp/convocatorias>",
    "Concepción = capital regional",
  ])("admite %j", (v) => expect(esSeguro(v)).toBe(true));
});

describe("los contactos entre ángulos no abren una puerta", () => {
  it.each([
    "<https://x.cl/?a=b onerror=alert(1)>",
    "<https://x.cl/ onmouseover=alert(1)>",
    "<juan@ubb.cl onclick=alert(1)>",
    "<https://x.cl/<img src=x onerror=1>>",
    "<javascript:alert(1)>",
    "Juan <juan@ubb.cl> y <img src=x>",
  ])("rechaza %j", (v) => expect(esSeguro(v)).toBe(false));
});

describe("límites conocidos (documentados en sanitize.ts)", () => {
  it("«a<b» pegado a letra se rechaza; «a < b» pasa", () => {
    expect(esSeguro("caudal a<b en verano")).toBe(false);
    expect(esSeguro("caudal a < b en verano")).toBe(true);
  });
  it("una URL entre ángulos con «=» se rechaza", () => {
    expect(esSeguro("<https://x.cl/?a=b>")).toBe(false);
  });
});

// ── QA CONTRA iteración 3, sobre 3074bb0 ──────────────────────────────────
// Origen: `F:/Code/qa-219/contra-219-it2.test.mjs`. Sobre 3074bb0 los dos
// «ROMPE(defensa)» fallaban: `sinPrefijoDeUrl` sólo quitaba TAB/LF/CR y el
// prefijo <= U+0020, así que un espacio Unicode o de ancho cero antes o dentro
// de «javascript» pasaba.

describe("it. 3 RESISTE: la lista blanca de ángulos no deja recombinar", () => {
  it.each([
    `<https://x.cl/"onmouseover=alert(1)>`,
    `<javascript:alert(1)>`,
    `<https://x.cl/\tonerror=1>`,
    `<a@b.c onerror=1>`,
    `<https://x.cl/=x><img src=y onerror=1>`,
    `<https://x.cl/><script>`,
    `<a@<b@c.dd>.ee>`,
    `<https://a.cl><https://b.cl><svg onload=1>`,
    `<HTTP://x.cl><IMG onerror=1>`,
    `z<a@b.cc y <img src=x onerror=1>`,
    `<https://x.cl/a>onmouseover=alert(1)`,
  ])("rechaza %j", (v) => expect(esSeguro(v)).toBe(false));

  it.each(["Juan <juan@ubb.cl>", "Ver <https://www.gore.cl>", "<a.b+c@d-e.cl>"])(
    "admite %j",
    (v) => expect(esSeguro(v)).toBe(true),
  );
});

describe("it. 3 RESISTE: eventos fuera de la lista corta caen por el comodín", () => {
  it.each([
    "onpointerrawupdate",
    "onbeforetoggle",
    "oncontentvisibilityautostatechange",
    "onsecuritypolicyviolation",
    "onscrollend",
    "onscrollsnapchanging",
    "onbeforexrselect",
  ])("rechaza «\" %s=alert(1)»", (ev) => expect(esSeguro(`" ${ev}=alert(1)`)).toBe(false));
});

describe("it. 3 RESISTE: profundidad 33 con <script> al fondo", () => {
  it("se corta con VT_VALIDATION_FAILED", () => {
    let v: unknown = "<script>";
    for (let i = 0; i < 33; i++) v = { a: v };
    expect(codigo(() => validarCuerpo({ z: v }))).toBe("VT_VALIDATION_FAILED");
  });
});

describe("it. 3 ROMPÍA: espacio Unicode o de ancho cero antes o dentro de javascript:", () => {
  it.each([
    "\u00a0javascript:alert(1)",
    "\u0085javascript:alert(1)",
    "\u200bjavascript:alert(1)",
    "\ufeffjavascript:alert(1)",
    "\u3000javascript:alert(1)",
    "\u2028vbscript:x",
    "java\u200bscript:alert(1)",
    "java\u00a0script:alert(1)",
    "data:text/\u200bhtml,x",
  ])("rechaza %j", (v) => expect(esSeguro(v)).toBe(false));

  it.each([
    "Curso de\u00a0JavaScript: fundamentos",
    "\u00a0Data: text/html no aplica",
    "Riego\u00a0en «Ñuble»\u200b",
    "Precio:\u202f5\u00a0000 CLP",
  ])("la prosa con esos caracteres sigue pasando: %j", (v) => expect(esSeguro(v)).toBe(true));
});

// ── Los mensajes nombran el campo en castellano ────────────────────────────

describe("etiquetas de campo en castellano", () => {
  it.each([
    ["website", "«sitio web»"],
    ["email", "«correo»"],
    ["abbreviation", "«sigla»"],
    ["legalName", "«razón social»"],
    ["territory", "«territorio»"],
    ["mitigation", "«mitigación»"],
    ["closureNote", "«nota de cierre»"],
    ["motivation", "«motivación»"],
    ["fileName", "«nombre del archivo»"],
  ])("%s → %s", (clave, esperado) => expect(etiqueta(clave)).toBe(esperado));

  it("una ruta anidada nombra la hoja en castellano y deja la ruta", () => {
    expect(etiqueta("cobertura[0].comunaCut")).toBe("«comuna» (cobertura[0].comunaCut)");
  });

  it("una clave desconocida se dice como tal, no se inventa", () => {
    expect(etiqueta("xyz")).toBe("un campo («xyz»)");
  });
});

// ── Lo que no pasa por el pipe de cuerpos ──────────────────────────────────

describe("nombre del proveedor de identidad (claims.name → person.full_name)", () => {
  it.each([
    ["<img src=x onerror=alert(1)>", "Cuenta vinculada"],
    ["java\tscript:alert(1)", "Cuenta vinculada"],
    ["Ana\u0000", "Cuenta vinculada"],
    ["   ", "Cuenta vinculada"],
    [undefined, "Cuenta vinculada"],
    [42, "Cuenta vinculada"],
    ["  María José Ñancupil  ", "María José Ñancupil"],
    ["Juan O'Higgins", "Juan O'Higgins"],
  ])("%j → %j", (nombre, esperado) =>
    expect(nombreVisibleSeguro(nombre, "Cuenta vinculada")).toBe(esperado),
  );
});

describe("sugerencias del modelo (ai_suggestion.text)", () => {
  const s = (text: string, kind = "Síntesis del problema"): Sugerencia => ({
    suggestionId: `s-${text.length}`,
    kind,
    text,
    field: "description",
    destino: { entidad: "need", campo: "description" },
  });

  it("descarta las que traen marcas o U+0000 y conserva las demás tal cual", () => {
    const limpias = [s("Riego por goteo en «Ñuble»"), s("Curso de JavaScript: fundamentos")];
    const { conservadas, descartadas } = sugerenciasSinMarcas([
      limpias[0]!,
      s("<img src=x onerror=alert(1)>"),
      s("texto\u0000"),
      s("ok", "<svg onload=alert(1)>"),
      limpias[1]!,
    ]);
    expect(descartadas).toBe(3);
    expect(conservadas).toEqual(limpias);
  });
});
