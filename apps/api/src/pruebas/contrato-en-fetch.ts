/**
 * Toda respuesta 2xx que una suite HTTP recibe del API se compara con el
 * contrato, sin que la suite tenga que pedirlo (#312).
 *
 * ──────────────────────────────────────────────────────────────── POR QUÉ AQUÍ
 *
 * El smoke del contrato validaba la forma de 24 de 212 operaciones. Las otras
 * las llaman, con sesión y con datos de verdad, setenta ficheros de prueba que
 * miran el estado y dos o tres campos y sueltan el resto del cuerpo. Envolver
 * el `fetch` de cada una a mano son setenta envoltorios que mantener; un
 * `setupFiles` de vitest envuelve el `fetch` global una vez y vale para todas,
 * incluidas las que se escriban mañana.
 *
 * ─────────────────────────────────────────────────────────────────── QUÉ HACE
 *
 *   · Sólo mira peticiones a `http://127.0.0.1:<puerto>/api/v1/…`: el servidor
 *     que la propia prueba levantó (`escucharEnLoopback`). Lo demás pasa de
 *     largo.
 *   · NUNCA cambia la respuesta ni lanza dentro de `fetch`: anota. Un
 *     `afterEach` pone en rojo la prueba que recibió un 2xx que no cumple su
 *     esquema, con la operación, el campo y el motivo. Así la limpieza de la
 *     suite corre igual y el fallo sale con todos los desajustes, no el primero.
 *   · Lleva la cuenta de qué operaciones quedaron validadas y la deja en un
 *     fichero por suite; `contrato-cobertura-de-respuestas.test.ts` las suma.
 *
 * ──────────────────────────────────────────────────────────── QUÉ NO PONE ROJO
 *
 * Un estado NO 2xx que el contrato no declara (un 404 o un 409 sin escribir) y
 * los campos que la respuesta trae y su esquema no declara se ANOTAN y no
 * fallan en la suite que los vio. Fallan en el cierre, con la suite completa:
 * `contrato-cobertura-de-respuestas.test.ts` los compara con dos listas
 * cerradas y uno nuevo lo pone en rojo. Cerrar los esquemas con
 * `additionalProperties: false` es la decisión que #312 deja aparte; hasta
 * entonces los campos de más se miden con una copia cerrada del contrato.
 */
import { afterAll, afterEach, expect } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { createHash } from "node:crypto";
import { mensajeDeRevision, revisarContraContrato } from "./contrato";
import { DESAJUSTES_CONOCIDOS } from "./contrato-desajustes";

/** Donde cada suite deja su parte. Dentro de `node_modules`: ya está ignorado. */
export const DIRECTORIO_DE_COBERTURA = resolve(__dirname, "../../node_modules/.vt-contrato");
const PREFIJO = "/api/v1";

/** Lo que una suite observó, tal como se escribe a disco. */
export interface ParteDeCobertura {
  archivo: string;
  /** Operaciones con al menos un 2xx conforme que ejercitó el esquema. */
  validadas: string[];
  /** Operaciones cuyo único 2xx conforme fue un listado vacío. */
  soloVacias: string[];
  /** Entradas de `DESAJUSTES_CONOCIDOS` que se vieron incumplir. */
  conocidosVistos: string[];
  /** `operación → estado` que el contrato no declara. */
  noDeclarados: string[];
  /** `Esquema.campo` → operaciones donde llegó un campo que el esquema no declara. */
  deMas: Record<string, string[]>;
  /** Peticiones a `/api/v1` que no casan con ninguna operación del contrato. */
  fueraDeContrato: string[];
  /**
   * `operación camino` de cada lista que llegó DENTRO de un cuerpo conforme con
   * al menos un ítem (`GET /search items`, `GET /needs data[].tags`).
   */
  listasConItems: string[];
  /** Lo mismo, de las que en esta suite sólo llegaron vacías. */
  listasSoloVacias: string[];
}

const conFilas = new Set<string>();
const vacias = new Set<string>();
const conocidosVistos = new Set<string>();
const noDeclarados = new Set<string>();
const deMas = new Map<string, Set<string>>();
const fuera = new Set<string>();
const listasConItems = new Set<string>();
const listasVacias = new Set<string>();
let pendientes: string[] = [];

/**
 * Anota cada lista de un cuerpo conforme, con ítems o vacía.
 *
 * `esListadoVacio` (en `contrato.ts`) sólo mira la raíz y `data`. Una
 * respuesta que envuelve su listado con otro nombre —`items`, `suggestions`,
 * `nodes`— cuenta como validada aunque llegue vacía, y el esquema de sus ítems
 * queda sin ejercitar igual que en un `[]` de raíz. Esto no cambia qué cuenta
 * como validada: lo MIDE, para que el cierre diga qué listas no se vieron
 * nunca con un ítem dentro.
 *
 * Los índices se aplanan (`data[].tags`) y se baja hasta cuatro niveles y por
 * los veinte primeros ítems: de sobra para la forma, y acotado para un cuerpo
 * grande.
 */
function anotarListas(operacion: string, valor: unknown, camino = "", nivel = 0): void {
  if (nivel > 4) return;
  if (Array.isArray(valor)) {
    const clave = `${operacion} ${camino || "(raíz)"}`;
    if (valor.length === 0) {
      listasVacias.add(clave);
      return;
    }
    listasConItems.add(clave);
    for (const item of valor.slice(0, 20)) anotarListas(operacion, item, `${camino}[]`, nivel + 1);
    return;
  }
  if (valor && typeof valor === "object") {
    for (const [campo, hijo] of Object.entries(valor)) {
      anotarListas(operacion, hijo, camino ? `${camino}.${campo}` : campo, nivel + 1);
    }
  }
}
let observando = true;

/**
 * Una petición que la prueba hace INVÁLIDA a propósito para dejar escrito un
 * defecto del API (un `it.fails`): su respuesta 2xx no es la de la operación
 * bien usada, y compararla con el contrato pondría rojo el `afterEach` en vez
 * de la afirmación que la prueba quiere hacer. Sólo eso: lo que se pide aquí
 * dentro ni se valida ni cuenta como cobertura.
 */
export async function sinObservar<T>(pedir: () => Promise<T>): Promise<T> {
  observando = false;
  try {
    return await pedir();
  } finally {
    observando = true;
  }
}

async function observar(
  entrada: Parameters<typeof fetch>[0],
  init: RequestInit | undefined,
  respuesta: Response,
) {
  const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
  if (url.hostname !== "127.0.0.1" || !url.pathname.startsWith(`${PREFIJO}/`)) return;
  if (!observando) return;
  const metodo = (init?.method ?? (entrada instanceof Request ? entrada.method : "GET")).toUpperCase();
  if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(metodo)) return;
  const ruta = url.pathname.slice(PREFIJO.length);

  const tipo = respuesta.headers.get("content-type");
  let cuerpo: unknown;
  if (tipo?.includes("application/json")) {
    try {
      cuerpo = JSON.parse(await respuesta.clone().text());
    } catch {
      cuerpo = undefined;
    }
  }
  const revision = revisarContraContrato(metodo, ruta, respuesta.status, cuerpo, tipo);
  if (!revision.operacion) {
    fuera.add(`${metodo} ${ruta}`);
    return;
  }
  if (!revision.declarado) {
    noDeclarados.add(`${revision.operacion} → ${respuesta.status}`);
    if (respuesta.status >= 200 && respuesta.status < 300) {
      pendientes.push(mensajeDeRevision(revision, `${metodo} ${ruta}`)!);
    }
    return;
  }
  if (respuesta.status < 200 || respuesta.status >= 300) return;

  if (revision.problemas.length > 0) {
    if (DESAJUSTES_CONOCIDOS[revision.operacion]) conocidosVistos.add(revision.operacion);
    else pendientes.push(mensajeDeRevision(revision, `${metodo} ${ruta}`)!);
    return;
  }
  for (const campo of revision.deMas) {
    if (!deMas.has(campo)) deMas.set(campo, new Set());
    deMas.get(campo)!.add(revision.operacion);
  }
  if (revision.vacua) vacias.add(revision.operacion);
  else conFilas.add(revision.operacion);
  if (revision.comparado === "esquema") anotarListas(revision.operacion, cuerpo);
}

const original = globalThis.fetch;
const envuelto: typeof fetch = async (entrada, init) => {
  const respuesta = await original(entrada, init);
  try {
    await observar(entrada, init, respuesta);
  } catch (error) {
    // Un fallo del observador no puede cambiar lo que la prueba recibe, pero
    // tampoco puede callarse: sin él la cobertura bajaría sin motivo visible.
    pendientes.push(`el observador del contrato falló: ${(error as Error).message}`);
  }
  return respuesta;
};
globalThis.fetch = envuelto;

function exigirSinPendientes(): void {
  if (pendientes.length === 0) return;
  const mensajes = [...new Set(pendientes)];
  pendientes = [];
  throw new Error(
    `${mensajes.length} respuesta(s) 2xx no cumplen el contrato OpenAPI (#312). ` +
      `Si el API es lo correcto, corrige specs/001-vs01/contracts/openapi.yaml; si no, es un defecto del API:\n\n` +
      mensajes.join("\n\n"),
  );
}

afterEach(exigirSinPendientes);

afterAll(() => {
  const archivo = expect.getState().testPath ?? "desconocido";
  const parte: ParteDeCobertura = {
    archivo,
    validadas: [...conFilas].sort(),
    soloVacias: [...vacias].filter((op) => !conFilas.has(op)).sort(),
    conocidosVistos: [...conocidosVistos].sort(),
    noDeclarados: [...noDeclarados].sort(),
    deMas: Object.fromEntries([...deMas].map(([campo, ops]) => [campo, [...ops].sort()])),
    fueraDeContrato: [...fuera].sort(),
    listasConItems: [...listasConItems].sort(),
    listasSoloVacias: [...listasVacias].filter((lista) => !listasConItems.has(lista)).sort(),
  };
  const nombre = `${basename(archivo, ".test.ts")}-${createHash("sha1").update(archivo).digest("hex").slice(0, 8)}.json`;
  mkdirSync(DIRECTORIO_DE_COBERTURA, { recursive: true });
  // Ruta compuesta desde __dirname y el nombre del fichero de prueba en curso
  // (lo da vitest); no hay entrada externa.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  writeFileSync(resolve(DIRECTORIO_DE_COBERTURA, nombre), JSON.stringify(parte, null, 2));
  // Lo que se pidió en un `afterAll` de la suite ya no tiene `afterEach` detrás.
  exigirSinPendientes();
});
