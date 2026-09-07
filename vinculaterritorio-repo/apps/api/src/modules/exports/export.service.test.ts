/**
 * El CSV, atacado — VT-SEC-EXP-001 (P0).
 *
 * Un archivo de exportación es un formato que abre OTRO programa en OTRO
 * equipo. Las dos formas conocidas de que eso salga mal son escapar mal —el
 * archivo se lee corrido y las columnas se descuadran— y la inyección de
 * fórmulas, que ejecuta código en el equipo de quien lo abre. Las dos se
 * prueban aquí por los dos lados: lo que debe neutralizarse y lo que debe
 * pasar intacto.
 */
import { describe, it, expect } from "vitest";
import { celdaCsv, aCsv, neutralizarFormula, exportar, FILAS_MAXIMAS } from "./export.service";

const CRLF = String.fromCharCode(13, 10);
const SALTO = String.fromCharCode(10);

describe("celdaCsv: escapado RFC 4180", () => {
  it("deja en paz lo que no necesita comillas", () => {
    expect(celdaCsv("Ñuble")).toBe("Ñuble");
    expect(celdaCsv("draft")).toBe("draft");
    expect(celdaCsv(42)).toBe("42");
  });

  it("comilla y duplica las comillas internas", () => {
    expect(celdaCsv('dijo "hola"')).toBe('"dijo ""hola"""');
  });

  it("comilla la coma, que si no parte la fila en dos columnas", () => {
    expect(celdaCsv("Chillán, Ñuble")).toBe('"Chillán, Ñuble"');
  });

  it("comilla el salto de línea, que si no parte la fila en dos filas", () => {
    expect(celdaCsv("primera" + SALTO + "segunda")).toBe(
      '"primera' + SALTO + 'segunda"',
    );
  });

  it("comilla los espacios de los extremos, que si no se pierden al leer", () => {
    expect(celdaCsv("  con holgura  ")).toBe('"  con holgura  "');
  });

  it("null y undefined son celda vacía, no la palabra null", () => {
    expect(celdaCsv(null)).toBe("");
    expect(celdaCsv(undefined)).toBe("");
  });
});

describe("neutralizarFormula: inyección de CSV", () => {
  /*
   * El caso real: un título de necesidad escrito por una persona de la empresa,
   * exportado por la universidad y abierto en una hoja de cálculo. Sin esto, la
   * fórmula se ejecuta con los permisos de quien abre el archivo, fuera de esta
   * aplicación y sin dejar rastro en su bitácora.
   */
  it("neutraliza los cuatro arranques que ejecuta una hoja de cálculo", () => {
    for (const veneno of [
      "=1+1",
      '=cmd|"/c calc"!A1',
      "+1+1",
      "-1+1",
      "@SUM(A1:A9)",
    ]) {
      expect(neutralizarFormula(veneno)).toBe("'" + veneno);
    }
  });

  it("EL LADO QUE DEBE PASAR: un texto normal no se toca", () => {
    for (const inocente of [
      "Pérdidas de frambuesa en poscosecha",
      "1+1 no empieza por signo",
      "",
      "a=b",
    ]) {
      expect(neutralizarFormula(inocente)).toBe(inocente);
    }
  });

  it("la neutralización llega hasta el CSV, no se queda en la función", () => {
    const csv = aCsv([{ clave: "title", cabecera: "titulo" }], [{ title: "=1+1" }]);
    expect(csv).toBe("titulo" + CRLF + "'=1+1" + CRLF);
  });
});

describe("aCsv", () => {
  it("cabecera, filas y CRLF de RFC 4180", () => {
    const csv = aCsv(
      [
        { clave: "id", cabecera: "id" },
        { clave: "title", cabecera: "titulo" },
      ],
      [
        { id: "1", title: "uno" },
        { id: "2", title: "dos, con coma" },
      ],
    );
    expect(csv).toBe(
      "id,titulo" + CRLF + "1,uno" + CRLF + '2,"dos, con coma"' + CRLF,
    );
  });

  it("una columna que la fila no trae sale vacía, no rompe el ancho", () => {
    const csv = aCsv(
      [
        { clave: "a", cabecera: "a" },
        { clave: "ausente", cabecera: "ausente" },
      ],
      [{ a: "x" }],
    );
    expect(csv).toBe("a,ausente" + CRLF + "x," + CRLF);
  });

  it("sin filas sale sólo la cabecera: un archivo válido y vacío", () => {
    expect(aCsv([{ clave: "a", cabecera: "a" }], [])).toBe("a" + CRLF);
  });

  it("el tope existe y es un número, no una promesa del comentario", () => {
    expect(FILAS_MAXIMAS).toBeGreaterThan(0);
  });
});

/**
 * El tope, EJERCIDO — añadido el 07-09-2026.
 *
 * Lo único que se comprobaba del tope era que la constante existiera. Una
 * revisión adversarial lo señaló: quitar el `if` entero dejaba la suite en verde,
 * así que el control que impide bajarse la base por HTTP no lo medía nadie.
 *
 * Se llama a `exportar` con un `leer` de mentira porque lo que se prueba es la
 * decisión, no la consulta: cuántas filas devuelve la base es asunto de otra
 * suite, y montar cinco mil necesidades de verdad para comprobar un `>` sería
 * medir el insertador.
 */
describe("VT-SEC-EXP-001 · el tope de la exportación", () => {
  const ctx = { organizationId: "00000000-0000-4000-8000-000000000001" } as never;
  const tx = { query: async () => [] } as never;

  const conFilas = (n: number) => ({
    sujeto: "need",
    columnas: [{ clave: "id", cabecera: "id" }],
    leer: async () => Array.from({ length: n }, (_, i) => ({ id: String(i) })),
  });

  it("EL LADO QUE DEBE PASAR: justo en el tope se exporta", async () => {
    const salida = await exportar(tx, ctx, conFilas(FILAS_MAXIMAS));
    expect(salida.filas).toBe(FILAS_MAXIMAS);
  });

  it("una fila más y no se exporta: se dice que filtre", async () => {
    // Con `>=` en vez de `>` el caso de arriba se caería y nadie lo notaría; con el
    // `if` quitado se caería éste. Hacen falta los dos.
    await expect(exportar(tx, ctx, conFilas(FILAS_MAXIMAS + 1))).rejects.toThrow(
      /filtra y repite/i,
    );
  });
});
