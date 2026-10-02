/**
 * El validador de forma, probado POR LOS DOS LADOS y con un contrato
 * SINTÉTICO: lo que se mide es el juicio, no el estado del contrato de verdad.
 *
 * Cada caso «rojo» de aquí es una palabra clave que el validador a mano del
 * smoke ignoraba hasta el 01-10-2026 (#312): con él, todos estos cuerpos
 * pasaban.
 */
import { describe, it, expect } from "vitest";
import {
  contrato,
  crearRevisor,
  validarContraContrato,
  type DocumentoOpenApi,
} from "./contrato";

const json = (schema: unknown) => ({ content: { "application/json": { schema } } });

const DOCUMENTO: DocumentoOpenApi = {
  openapi: "3.0.3",
  paths: {
    "/cosas": {
      get: {
        responses: {
          "200": json({ type: "array", items: { $ref: "#/components/schemas/Cosa" } }),
          "401": { $ref: "#/components/responses/SinSesion" },
        },
      },
      post: { security: [], responses: { "201": json({ $ref: "#/components/schemas/Cosa" }), "204": { description: "nada" } } },
    },
    "/cosas/mia": { get: { responses: { "200": json({ $ref: "#/components/schemas/Cerrada" }) } } },
    "/cosas/{id}": {
      get: { responses: { "200": json({ $ref: "#/components/schemas/Cosa" }) } },
      delete: { responses: { "204": { description: "borrada" } } },
    },
    "/cosas/{id}/informe.csv": {
      get: { responses: { "200": { content: { "text/csv": { schema: { type: "string" } } } } } },
    },
    "/entrar": { get: { security: [], responses: { "302": { description: "al proveedor" } } } },
  },
  components: {
    responses: { SinSesion: json({ $ref: "#/components/schemas/Error" }) },
    schemas: {
      Error: {
        type: "object",
        required: ["error"],
        properties: { error: { type: "object", required: ["code"], properties: { code: { type: "string" } } } },
      },
      Cosa: {
        type: "object",
        required: ["id", "estado", "cantidad"],
        properties: {
          id: { type: "string", format: "uuid" },
          estado: { type: "string", enum: ["abierta", "cerrada"] },
          cantidad: { type: "integer", minimum: 0 },
          codigo: { type: "string", pattern: "^[A-Z]{3}$", minLength: 3 },
          cierre: { type: "string", format: "date", nullable: true },
          motivo: { type: "string", enum: ["a", "b"], nullable: true },
          duenia: { allOf: [{ $ref: "#/components/schemas/Persona" }], nullable: true },
          // Un campo que se LLAMA como una palabra clave no es esa palabra clave.
          nullable: { type: "boolean" },
        },
      },
      Persona: { type: "object", required: ["nombre"], properties: { nombre: { type: "string" } } },
      Cerrada: {
        type: "object",
        additionalProperties: false,
        properties: { nombre: { type: "string" } },
      },
    },
  },
};

const ID = "00000000-0000-4000-8000-000000000001";
const cosa = { id: ID, estado: "abierta", cantidad: 3 };
const revisor = crearRevisor(DOCUMENTO);
const problemas = (cuerpo: unknown) => revisor.revisar("GET", `/cosas/${ID}`, 200, cuerpo).problemas;

describe("validador de forma contra el contrato (ajv)", () => {
  it("verde: un cuerpo que cumple no tiene problemas y dice contra qué se comparó", () => {
    const r = revisor.revisar("GET", `/cosas/${ID}`, 200, cosa);
    expect(r).toMatchObject({ operacion: "GET /cosas/{id}", declarado: true, comparado: "esquema", problemas: [] });
  });

  it("rojo: falta un campo obligatorio, y el mensaje lo nombra", () => {
    expect(problemas({ id: ID, estado: "abierta" })).toEqual([
      "(raíz): falta el campo obligatorio «cantidad»",
    ]);
  });

  it("rojo: tipo, enum y formato, cada uno con su campo", () => {
    const p = problemas({ id: "no-es-uuid", estado: "rota", cantidad: "3" });
    expect(p.find((x) => x.startsWith("/id:"))).toMatch(/format "uuid"/);
    expect(p.find((x) => x.startsWith("/estado:"))).toMatch(/allowed values.*abierta.*llegó "rota"/);
    expect(p.find((x) => x.startsWith("/cantidad:"))).toMatch(/must be integer; llegó "3"/);
  });

  it("rojo: minimum, pattern y minLength, que el validador a mano ignoraba", () => {
    expect(problemas({ ...cosa, cantidad: -1 })[0]).toMatch(/\/cantidad: must be >= 0/);
    const p = problemas({ ...cosa, codigo: "ab" });
    expect(p.some((x) => /\/codigo: must match pattern/.test(x))).toBe(true);
    expect(p.some((x) => /\/codigo: must NOT have fewer than 3 characters/.test(x))).toBe(true);
  });

  it("rojo: una fecha con hora no es un `date`", () => {
    expect(problemas({ ...cosa, cierre: "2026-12-01T03:00:00.000Z" })[0]).toMatch(/\/cierre: must match format "date"/);
  });

  it("nullable: null pasa aunque el enum no lo liste y aunque el esquema sea un allOf con $ref", () => {
    expect(problemas({ ...cosa, cierre: null, motivo: null, duenia: null })).toEqual([]);
    expect(problemas({ ...cosa, duenia: { nombre: "Ana" } })).toEqual([]);
  });

  it("rojo: y lo que no es nullable no acepta null; el allOf se valida por dentro", () => {
    expect(problemas({ ...cosa, estado: null }).some((x) => x.startsWith("/estado:"))).toBe(true);
    expect(problemas({ ...cosa, duenia: {} })).toEqual(["/duenia: falta el campo obligatorio «nombre»"]);
  });

  it("un campo llamado «nullable» se valida como campo, no se pierde al traducir", () => {
    expect(problemas({ ...cosa, nullable: "sí" })[0]).toMatch(/\/nullable: must be boolean/);
  });

  it("rojo: additionalProperties:false del contrato se respeta", () => {
    const r = revisor.revisar("GET", "/cosas/mia", 200, { nombre: "x", correo: "a@b.cl" });
    expect(r.problemas).toEqual(["(raíz): trae «correo», que el esquema no admite"]);
  });

  it("un campo de más en un esquema ABIERTO no es un problema, pero se anota con su esquema", () => {
    const r = revisor.revisar("GET", `/cosas/${ID}`, 200, { ...cosa, organizationId: ID });
    expect(r.problemas).toEqual([]);
    expect(r.deMas).toEqual(["Cosa.organizationId"]);
  });

  it("un listado valida cada ítem, y uno vacío se marca como vacuo", () => {
    expect(revisor.revisar("GET", "/cosas", 200, [cosa, { ...cosa, cantidad: 1.5 }]).problemas[0]).toMatch(
      /^\/1\/cantidad: must be integer/,
    );
    expect(revisor.revisar("GET", "/cosas", 200, [])).toMatchObject({ vacua: true, problemas: [] });
    expect(revisor.revisar("GET", "/cosas", 200, [cosa]).vacua).toBe(false);
  });

  it("gana la plantilla más literal: /cosas/mia no se valida como /cosas/{id}", () => {
    expect(revisor.operacionPara("GET", "/cosas/mia")).toBe("GET /cosas/mia");
    expect(revisor.operacionPara("GET", "/cosas/mia?x=1")).toBe("GET /cosas/mia");
    expect(revisor.operacionPara("get", "/cosas/{id}")).toBe("GET /cosas/{id}");
  });

  it("rojo: verbo o ruta que el contrato no tiene, y estado que no declara", () => {
    expect(revisor.revisar("PATCH", `/cosas/${ID}`, 200, cosa).operacion).toBeUndefined();
    expect(revisor.revisar("GET", "/otras", 200, []).operacion).toBeUndefined();
    expect(revisor.revisar("GET", "/cosas", 403, { error: { code: "X" } })).toMatchObject({
      operacion: "GET /cosas",
      declarado: false,
      comparado: "nada",
    });
  });

  it("una respuesta declarada con $ref a components/responses se valida contra su esquema", () => {
    expect(revisor.revisar("GET", "/cosas", 401, { error: { code: "VT_AUTH_REQUIRED" } }).problemas).toEqual([]);
    expect(revisor.revisar("GET", "/cosas", 401, { error: {} }).problemas).toEqual([
      "/error: falta el campo obligatorio «code»",
    ]);
  });

  it("sin cuerpo declarado: un 204 vacío cumple, y uno con JSON no", () => {
    expect(revisor.revisar("DELETE", `/cosas/${ID}`, 204, undefined)).toMatchObject({
      comparado: "sin-cuerpo",
      problemas: [],
    });
    expect(revisor.revisar("DELETE", `/cosas/${ID}`, 204, { ok: true }).problemas).toHaveLength(1);
  });

  it("otro tipo de contenido: se compara la cabecera, y un JSON donde va un CSV es un problema", () => {
    const ruta = `/cosas/${ID}/informe.csv`;
    expect(revisor.revisar("GET", ruta, 200, undefined, "text/csv; charset=utf-8")).toMatchObject({
      comparado: "otro-tipo",
      problemas: [],
    });
    expect(revisor.revisar("GET", ruta, 200, { a: 1 }, "application/json").problemas).toHaveLength(1);
    expect(revisor.revisar("GET", "/cosas", 200, undefined, "text/html").problemas).toHaveLength(1);
  });

  it("esPublica sale de `security`, no de una lista", () => {
    expect(revisor.esPublica("POST /cosas")).toBe(true);
    expect(revisor.esPublica("GET /cosas")).toBe(false);
  });

  it("exitoDeclarado distingue un esquema que comparar de un 204, una descarga y una redirección", () => {
    // Sigue el `$ref` de la respuesta y gana el esquema si algún 2xx lo trae:
    // `POST /cosas` declara 201 con cuerpo y 204 sin él.
    expect(revisor.exitoDeclarado("GET /cosas")).toBe("esquema");
    expect(revisor.exitoDeclarado("POST /cosas")).toBe("esquema");
    expect(revisor.exitoDeclarado("DELETE /cosas/{id}")).toBe("sin-cuerpo");
    expect(revisor.exitoDeclarado("GET /cosas/{id}/informe.csv")).toBe("otro-tipo");
    expect(revisor.exitoDeclarado("GET /entrar")).toBe("sin-2xx");
  });
});

describe("el contrato de verdad", () => {
  it("se lee, compila y valida su propio envelope de error", () => {
    expect(contrato().operaciones().length).toBeGreaterThan(100);
    expect(() =>
      validarContraContrato("GET", "/session", 401, {
        error: { code: "VT_AUTH_REQUIRED", message: "Inicia sesión.", correlationId: "c-1" },
      }),
    ).not.toThrow();
  });

  it("validarContraContrato FALLA diciendo operación, campo y motivo", () => {
    expect(() => validarContraContrato("GET", "/session", 401, { error: { code: 7 } })).toThrow(
      /GET \/session → 401 no cumple su esquema del contrato:\n {2}· \/error/,
    );
    expect(() => validarContraContrato("GET", "/no-existe", 200, {})).toThrow(/no es una operación del contrato/);
    expect(() => validarContraContrato("GET", "/session", 299, {})).toThrow(/no declara ese estado/);
  });
});
