/**
 * Dos promesas del contrato que se leen en el papel — #316.
 *
 * El concilio del 01-10-2026 contó 42 de 212 operaciones sin `operationId` y
 * 28 con sesión sin su 401. Esta prueba es ESTÁTICA: lee
 * `specs/001-vs01/contracts/openapi.yaml` y nada más, sin levantar la
 * aplicación ni tocar PostgreSQL, así que corre también en `pnpm test:unit`.
 *
 *  · `operationId`. Es el nombre con el que un generador de tipos o de cliente
 *    llama a la operación. Sin él, el generador inventa uno a partir de la ruta
 *    y cualquier cambio de ruta renombra la función; repetido, dos operaciones
 *    se pisan. Por eso se exige presente, ÚNICO y con forma estable. Nada lo
 *    miraba: las 42 que faltaban convivieron con 170 que sí lo llevaban.
 *
 *  · 401. Toda operación que el contrato NO declara pública declara su 401.
 *
 * ──────────────────────────────── QUÉ MIDE ESTO Y QUÉ MIDE EL SMOKE, QUE NO ES
 * LO MISMO
 *
 * Esto compara el papel consigo mismo: «si dices que exige sesión, di también
 * el 401». Que el papel diga la verdad sobre la sesión lo mide, contra el API
 * real y sin cookie, `openapi-contract-smoke.test.ts`, en los dos sentidos:
 * cada operación no pública tiene que contestar 401 VT_AUTH_REQUIRED al
 * anónimo, cada pública NO puede contestarlo, y el estado devuelto tiene que
 * estar declarado. Juntas cierran el círculo:
 *
 *      exige sesión de verdad  ⇔  no es pública en el papel   (smoke, HTTP)
 *      no es pública en el papel ⇒ declara 401                (aquí y smoke)
 *
 * Se repite la segunda mitad aquí porque el smoke necesita base de datos y
 * corre sólo en la suite completa; esto falla en segundos y dice cuáles.
 *
 * «Pública» se lee igual que en `pruebas/contrato.ts`: `security: []`, o una
 * lista con la alternativa vacía `{}` (sesión OPCIONAL: `/auth/logout`, que
 * revoca la sesión si hay cookie y contesta igual si no la hay).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";

const CONTRATO = resolve(__dirname, "../../../specs/001-vs01/contracts/openapi.yaml");
const VERBOS = ["get", "post", "put", "patch", "delete"] as const;

interface Operacion {
  operationId?: unknown;
  security?: object[];
  responses?: Record<string, unknown>;
}
interface Documento {
  security?: object[];
  paths: Record<string, Record<string, Operacion>>;
}

/** lowerCamelCase ASCII: lo que cualquier generador acepta como nombre de función. */
const FORMA_DE_IDENTIFICADOR = /^[a-z][A-Za-z0-9]*$/;

function operaciones(doc: Documento): Array<{ nombre: string; op: Operacion }> {
  const lista: Array<{ nombre: string; op: Operacion }> = [];
  for (const [ruta, item] of Object.entries(doc.paths)) {
    for (const verbo of VERBOS) {
      const op = item[verbo];
      if (op) lista.push({ nombre: `${verbo.toUpperCase()} ${ruta}`, op });
    }
  }
  return lista;
}

/** Sin sesión obligatoria: `security: []` o una alternativa vacía `{}`. */
function esPublica(doc: Documento, op: Operacion): boolean {
  const seguridad = op.security ?? doc.security;
  if (!Array.isArray(seguridad)) return true; // sin `security` en ningún nivel, OpenAPI no exige nada
  return seguridad.length === 0 || seguridad.some((s) => Object.keys(s).length === 0);
}

/** Faltas de `operationId`: ausente, mal formado o repetido. Vacío = conforme. */
export function faltasDeIdentificador(doc: Documento): string[] {
  const faltas: string[] = [];
  const vistos = new Map<string, string>();
  for (const { nombre, op } of operaciones(doc)) {
    const id = op.operationId;
    if (typeof id !== "string" || id === "") {
      faltas.push(`${nombre}: sin operationId`);
      continue;
    }
    if (!FORMA_DE_IDENTIFICADOR.test(id)) faltas.push(`${nombre}: operationId «${id}» no es lowerCamelCase`);
    const anterior = vistos.get(id);
    if (anterior) faltas.push(`${nombre}: operationId «${id}» repetido (ya lo usa ${anterior})`);
    else vistos.set(id, nombre);
  }
  return faltas;
}

/** Operaciones que exigen sesión en el papel y no declaran el 401. */
export function sinSu401(doc: Documento): string[] {
  return operaciones(doc)
    .filter(({ op }) => !esPublica(doc, op) && !(op.responses && "401" in op.responses))
    .map(({ nombre }) => `${nombre}: exige sesión y no declara 401`);
}

const documento = parse(readFileSync(CONTRATO, "utf8")) as Documento;
const total = operaciones(documento).length;

describe("contrato OpenAPI · operationId (#316)", () => {
  it("el control ve las tres faltas: ausente, mal formado y repetido", () => {
    const doc: Documento = {
      paths: {
        "/a": { get: { operationId: "listA" }, post: {} },
        "/b": { get: { operationId: "List-B" }, post: { operationId: "listA" }, put: { operationId: "" } },
      },
    };
    expect(faltasDeIdentificador(doc)).toEqual([
      "POST /a: sin operationId",
      "GET /b: operationId «List-B» no es lowerCamelCase",
      "POST /b: operationId «listA» repetido (ya lo usa GET /a)",
      "PUT /b: sin operationId",
    ]);
  });

  it("todas las operaciones del contrato lo llevan, único y con forma estable", () => {
    // Si el parser dejara de ver operaciones, «cero faltas» sería un verde vacío.
    expect(total, `sólo se leyeron ${total} operaciones del contrato`).toBeGreaterThan(200);
    const faltas = faltasDeIdentificador(documento);
    expect(faltas, `${faltas.length} de ${total}:\n  ${faltas.join("\n  ")}`).toEqual([]);
  });
});

describe("contrato OpenAPI · quien exige sesión declara su 401 (#316)", () => {
  it("el control distingue obligatoria, opcional y pública, con y sin `security` global", () => {
    const doc: Documento = {
      security: [{ vtSession: [] }],
      paths: {
        "/hereda-y-no-declara": { get: { responses: { "200": {} } } },
        "/propia-y-no-declara": { post: { security: [{ vtSession: [] }], responses: { "200": {} } } },
        "/bien": { get: { responses: { "200": {}, "401": {} } } },
        "/publica": { get: { security: [], responses: { "200": {} } } },
        "/opcional": { post: { security: [{}, { vtSession: [] }], responses: { "200": {} } } },
      },
    };
    expect(sinSu401(doc)).toEqual([
      "GET /hereda-y-no-declara: exige sesión y no declara 401",
      "POST /propia-y-no-declara: exige sesión y no declara 401",
    ]);
    // Sin `security` global, lo que no declara la suya no exige nada.
    expect(sinSu401({ paths: doc.paths })).toEqual(["POST /propia-y-no-declara: exige sesión y no declara 401"]);
  });

  it("el contrato exige sesión por defecto: si no, la regla de abajo se cumpliría en vacío", () => {
    expect(documento.security).toEqual([{ vtSession: [] }]);
    const conSesion = operaciones(documento).filter(({ op }) => !esPublica(documento, op)).length;
    expect(conSesion, `sólo ${conSesion} de ${total} operaciones exigen sesión en el papel`).toBeGreaterThan(190);
  });

  it("ninguna operación con sesión se queda sin su 401", () => {
    const faltas = sinSu401(documento);
    expect(faltas, `${faltas.length} de ${total}:\n  ${faltas.join("\n  ")}`).toEqual([]);
  });
});
