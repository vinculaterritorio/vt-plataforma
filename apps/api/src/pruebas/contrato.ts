/**
 * La FORMA de una respuesta, comparada con el contrato (#312).
 *
 * `contrato-openapi.test.ts` acredita qué rutas existen. Esto acredita lo que
 * responden: el cuerpo de una respuesta real se valida contra el esquema que
 * `specs/001-vs01/contracts/openapi.yaml` declara para esa operación y ese
 * estado, con `ajv` y el documento entero cargado, de modo que cada `$ref` a
 * `#/components/…` se resuelve contra el mismo papel que lee el front.
 *
 * ─────────────────────────────────────────────── POR QUÉ NO EL VALIDADOR A MANO
 *
 * Hasta el 01-10-2026 el smoke llevaba un `validateSchema` propio de veinte
 * líneas. Miraba `type`, `required`, `enum` y tres formatos, e ignoraba
 * `additionalProperties`, `allOf`/`oneOf`/`anyOf`, `minimum`, `maximum`,
 * `pattern` y `minLength`. Un validador que no conoce una palabra clave la da
 * por cumplida: el contrato podía decir `minimum: 0` y la respuesta traer -1.
 *
 * ─────────────────────────────────────────── OPENAPI 3.0 NO ES JSON SCHEMA PURO
 *
 * Dos diferencias importan aquí y las dos se resuelven ANTES de compilar:
 *
 *   · `nullable: true`. Se reescribe como `anyOf: [{type: "null"}, <esquema>]`.
 *     No se deja a la palabra `nullable` de ajv porque ésta sólo amplía `type`:
 *     un `enum` sin `null`, o un `allOf` con `$ref`, seguirían rechazando el
 *     `null` que el contrato permite.
 *   · Palabras que no son de validación (`example`, `readOnly`, `x-*`,
 *     `discriminator`). ajv corre con `strict: false` para no rechazarlas; eso
 *     NO relaja la validación de los datos, sólo la del propio esquema.
 *
 * Los formatos (`uuid`, `date`, `date-time`, `byte`, `binary`) los pone
 * `ajv-formats`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Ajv, { type ErrorObject, type ValidateFunction } from "ajv";
import addFormats from "ajv-formats";
import { parse } from "yaml";

const RUTA_DEL_CONTRATO = resolve(__dirname, "../../../../specs/001-vs01/contracts/openapi.yaml");
const VERBOS = ["get", "post", "put", "patch", "delete"] as const;
const JSON_MIME = "application/json";

type Nodo = Record<string, unknown>;
interface Operacion {
  responses: Record<string, Nodo>;
  security?: object[];
  parameters?: Nodo[];
  requestBody?: Nodo;
}
/** Un parámetro tal como lo declara el contrato, con su esquema ya resuelto. */
export interface Parametro {
  name: string;
  in: "path" | "query" | "header" | "cookie";
  required?: boolean;
  schema: { type?: string; format?: string; enum?: unknown[]; minLength?: number };
}
/** Marca de «aquí va un archivo» en un cuerpo de ejemplo `multipart/form-data`. */
export const ARCHIVO_DE_EJEMPLO = "@archivo-de-ejemplo";
const TEXTO_DE_EJEMPLO = "Texto de ejemplo de la prueba del contrato, con largo suficiente.";
export interface DocumentoOpenApi {
  paths: Record<string, Record<string, Operacion>>;
  [clave: string]: unknown;
}

/** Lo que dice el contrato de UNA respuesta observada. */
export interface Revision {
  /** `VERBO /plantilla` del contrato, o `undefined` si ninguna operación casa. */
  operacion: string | undefined;
  status: number;
  /** El contrato declara ese estado para esa operación. */
  declarado: boolean;
  /** Qué se pudo comparar: sin eso, «sin problemas» no significa «validado». */
  comparado: "esquema" | "sin-cuerpo" | "otro-tipo" | "nada";
  /** `campo: motivo`, uno por incumplimiento. Vacío = conforme. */
  problemas: string[];
  /**
   * El cuerpo es un listado SIN FILAS: el esquema de sus ítems no se ejercitó.
   * Lo es un arreglo vacío en la raíz y también una envoltura (`{data: []}`,
   * `{items: [], hayMas: false}`, `{suggestions: []}`…) cuando TODAS las listas
   * de objetos que el esquema declara en su primer nivel llegan vacías.
   */
  vacua: boolean;
  /** Campos que la respuesta trae y el esquema no declara: `Esquema.campo`. */
  deMas: string[];
}

export interface Revisor {
  /** Todas las operaciones del contrato, como `VERBO /plantilla`. */
  operaciones(): string[];
  /** ¿La operación NO exige sesión? Lo dice `security`, no una lista. */
  esPublica(operacion: string): boolean;
  /** Los estados que la operación declara (`"200"`, `"404"`, `"default"`…). */
  estadosDeclarados(operacion: string): string[];
  /**
   * Qué FORMA declara el contrato para cada 2xx de la operación: `json` (hay
   * esquema que comparar), `no-json` (CSV, PDF, imagen: sólo hay cabecera) o
   * `sin-cuerpo` (204…). Vacío = la operación no declara ningún 2xx.
   * Lo lee el cierre de cobertura para saber, DESDE EL CONTRATO y no desde una
   * lista, qué operaciones pueden validarse contra un esquema.
   */
  exitoDeclarado(operacion: string): ("json" | "no-json" | "sin-cuerpo")[];
  /** Los parámetros de la operación (ruta, query, cabecera): los de la ruta y los suyos. */
  parametros(operacion: string): Parametro[];
  /**
   * Un cuerpo de petición que CUMPLE el esquema que la operación declara, con
   * sólo los campos obligatorios: sirve para pasar la validación del cuerpo y
   * llegar a lo que se quiere probar. `undefined` si no declara cuerpo. En
   * `multipart/form-data`, un campo `format: binary` vale `ARCHIVO_DE_EJEMPLO`.
   */
  peticionDeEjemplo(operacion: string): { tipo: string; cuerpo: unknown } | undefined;
  operacionPara(metodo: string, ruta: string): string | undefined;
  revisar(
    metodo: string,
    ruta: string,
    status: number,
    cuerpo: unknown,
    tipoDeContenido?: string | null,
  ): Revision;
}

function partir(operacion: string): [string, string] {
  const corte = operacion.indexOf(" ");
  return [operacion.slice(0, corte).toLowerCase(), operacion.slice(corte + 1)];
}

const esParametro = (segmento: string) => segmento.startsWith("{") && segmento.endsWith("}");
const escapar = (segmento: string) => segmento.replace(/~/g, "~0").replace(/\//g, "~1");
const desescapar = (segmento: string) => segmento.replace(/~1/g, "/").replace(/~0/g, "~");

// ────────────────────────────────────────────────────────── OpenAPI → JSON Schema

const COMBINADORES = ["allOf", "oneOf", "anyOf"];
/** Claves cuyo valor son DATOS, no esquemas: se copian sin tocar. */
const DATOS = new Set(["example", "examples", "enum", "default"]);

/**
 * Copia el documento reescribiendo `nullable`. Con `cerrar`, además pone
 * `additionalProperties: false` en cada objeto con `properties` que no diga
 * nada al respecto: es la variante que MIDE los campos de más, no la que
 * decide si la respuesta cumple (cerrar los esquemas en el contrato es una
 * decisión aparte, #312 punto 6). No cierra lo que cuelga de un `allOf` /
 * `oneOf` / `anyOf` ni lo que los usa: ahí «de más» depende de la otra rama.
 */
function aJsonSchema(nodo: unknown, cerrar: boolean, bajoCombinador = false): unknown {
  if (Array.isArray(nodo)) return nodo.map((n) => aJsonSchema(n, cerrar, bajoCombinador));
  if (!nodo || typeof nodo !== "object") return nodo;
  const original = nodo as Nodo;
  const salida: Nodo = {};
  for (const [clave, valor] of Object.entries(original)) {
    if (clave === "nullable") continue;
    if (DATOS.has(clave)) {
      salida[clave] = valor;
    } else if (clave === "properties" && valor && typeof valor === "object") {
      // Un MAPA nombre → esquema: aquí «nullable» o «default» serían nombres de
      // campo, no palabras clave, y no se pueden saltar ni copiar a ciegas.
      salida[clave] = Object.fromEntries(
        Object.entries(valor as Nodo).map(([nombre, esquema]) => [nombre, aJsonSchema(esquema, cerrar)]),
      );
    } else {
      salida[clave] = aJsonSchema(valor, cerrar, COMBINADORES.includes(clave));
    }
  }
  if (
    cerrar &&
    !bajoCombinador &&
    original.properties &&
    typeof original.properties === "object" &&
    original.additionalProperties === undefined &&
    !COMBINADORES.some((c) => c in original)
  ) {
    salida.additionalProperties = false;
  }
  return original.nullable === true ? { anyOf: [{ type: "null" }, salida] } : salida;
}

const recorte = (valor: unknown): string => {
  const texto = JSON.stringify(valor) ?? String(valor);
  return texto.length > 60 ? `${texto.slice(0, 57)}…` : texto;
};

function enPosicion(cuerpo: unknown, instancePath: string): unknown {
  let valor = cuerpo;
  for (const crudo of instancePath.split("/").slice(1)) {
    if (valor === null || typeof valor !== "object") return undefined;
    valor = (valor as Nodo)[desescapar(crudo)];
  }
  return valor;
}

/** `campo: motivo` legible, sin el ruido de las ramas `anyOf` de `nullable`. */
function legibles(errores: ErrorObject[], cuerpo: unknown): string[] {
  const reales = errores.filter((e) => e.keyword !== "anyOf" && e.keyword !== "oneOf");
  // «must be null» es la rama nula de un `nullable`: si la otra rama ya dice
  // qué falla en ese mismo campo, repetirlo sólo confunde.
  const utiles = reales.filter(
    (e) =>
      !(
        e.schemaPath.endsWith("/anyOf/0/type") &&
        reales.some((otro) => otro !== e && otro.instancePath.startsWith(e.instancePath))
      ),
  );
  const lineas = (utiles.length > 0 ? utiles : errores).map((e) => {
    const campo = e.instancePath || "(raíz)";
    if (e.keyword === "required") {
      return `${campo}: falta el campo obligatorio «${(e.params as { missingProperty: string }).missingProperty}»`;
    }
    if (e.keyword === "additionalProperties") {
      return `${campo}: trae «${(e.params as { additionalProperty: string }).additionalProperty}», que el esquema no admite`;
    }
    const permitido =
      e.keyword === "enum" ? ` (${recorte((e.params as { allowedValues: unknown[] }).allowedValues)})` : "";
    return `${campo}: ${e.message}${permitido}; llegó ${recorte(enPosicion(cuerpo, e.instancePath))}`;
  });
  return [...new Set(lineas)];
}

/**
 * ¿La respuesta es un listado sin filas?
 *
 * Hasta el 05-10-2026 sólo se reconocían `[]` y `{data: []}`. Una envoltura
 * con otro nombre —`{items: []}`, `{suggestions: []}`, `{cobertura: []}`—
 * contaba como validada «con filas» sin haber comparado ni un ítem. Ahora lo
 * dice el ESQUEMA: `listas` son las propiedades de primer nivel que el contrato
 * declara como lista de objetos; si alguna llega y todas las que llegan están
 * vacías, no se ejercitó ningún ítem.
 *
 * No baja más de un nivel: una lista vacía dentro de un recurso (`{id, …,
 * hijos: []}` con `hijos` declarado dos niveles abajo) no se mira.
 */
const esListadoVacio = (cuerpo: unknown, listas: readonly string[]): boolean => {
  if (Array.isArray(cuerpo)) return cuerpo.length === 0;
  if (!cuerpo || typeof cuerpo !== "object") return false;
  const objeto = cuerpo as Nodo;
  // `data` se mira siempre, lo declare el esquema como lo declare: es la regla
  // anterior y no se afloja.
  const nombres = [...new Set([...listas, "data"])];
  const presentes = nombres.filter((nombre) => Array.isArray(objeto[nombre]));
  return presentes.length > 0 && presentes.every((nombre) => (objeto[nombre] as unknown[]).length === 0);
};

/** Qué acredita, para la cuenta de cobertura, UNA respuesta 2xx conforme. */
export type Cobertura =
  /** Se comparó con su esquema JSON y traía al menos una fila. La única que cuenta como VALIDADA. */
  | "con-filas"
  /** Se comparó con su esquema JSON, pero era un listado sin filas. */
  | "vacia"
  /** El contrato no declara cuerpo (204…) y no llegó JSON: no hay forma que comparar. */
  | "sin-cuerpo"
  /** Otro tipo de contenido (CSV, PDF, imagen): sólo se comparó la cabecera. */
  | "no-json";

/**
 * Cómo cuenta una revisión. `undefined` si no acredita nada: operación fuera
 * del contrato, estado no declarado, estado no 2xx o respuesta con problemas.
 *
 * Existe —y se prueba— porque el contador daba por «validada» cualquier 2xx
 * sin problemas: una descarga CSV, de la que sólo se miró el `content-type`,
 * sumaba igual que un listado comparado campo a campo.
 */
export function coberturaDe(revision: Revision): Cobertura | undefined {
  if (!revision.operacion || !revision.declarado) return undefined;
  if (revision.status < 200 || revision.status >= 300) return undefined;
  if (revision.problemas.length > 0) return undefined;
  switch (revision.comparado) {
    case "esquema":
      return revision.vacua ? "vacia" : "con-filas";
    case "sin-cuerpo":
      return "sin-cuerpo";
    case "otro-tipo":
      return "no-json";
    default:
      return undefined;
  }
}

/**
 * Un revisor sobre UN documento OpenAPI. La suite usa el del contrato de
 * verdad (`revisarContraContrato`); las pruebas del propio validador le pasan
 * documentos sintéticos, para medir el juicio y no el estado del contrato.
 */
export function crearRevisor(documento: DocumentoOpenApi): Revisor {
  const paths = documento.paths;
  const compilados = new Map<string, ValidateFunction>();
  let abierto: Ajv | undefined;
  let cerrado: Ajv | undefined;

  const instancia = (cerrar: boolean): Ajv => {
    const ajv = new Ajv({ strict: false, allErrors: true, validateSchema: false });
    addFormats(ajv);
    ajv.addSchema(aJsonSchema(documento, cerrar) as Nodo, "contrato");
    return ajv;
  };

  const compilar = (puntero: string, cerrar: boolean): ValidateFunction => {
    const clave = `${cerrar ? "cerrado" : "abierto"}${puntero}`;
    let funcion = compilados.get(clave);
    if (!funcion) {
      if (cerrar) cerrado ??= instancia(true);
      else abierto ??= instancia(false);
      funcion = (cerrar ? cerrado! : abierto!).compile({ $ref: `contrato#${puntero}` });
      compilados.set(clave, funcion);
    }
    return funcion;
  };

  const enPuntero = (puntero: string): Nodo | undefined => {
    let nodo: unknown = documento;
    for (const crudo of puntero.split("/").slice(1)) {
      if (!nodo || typeof nodo !== "object") return undefined;
      nodo = (nodo as Nodo)[desescapar(crudo)];
    }
    return nodo as Nodo | undefined;
  };

  /** Sigue `$ref` hasta el esquema de verdad. */
  const resolver = (nodo: Nodo | undefined): Nodo | undefined => {
    let actual = nodo;
    for (let saltos = 0; actual && typeof actual.$ref === "string" && saltos < 10; saltos += 1) {
      actual = enPuntero(actual.$ref.slice(1));
    }
    return actual;
  };

  /** Un valor que cumple el esquema, con sólo lo obligatorio. */
  const ejemplo = (crudo: Nodo | undefined, hondo = 0): unknown => {
    const esquema = resolver(crudo);
    if (!esquema || hondo > 6) return null;
    if (Array.isArray(esquema.allOf)) {
      return Object.assign({}, ...esquema.allOf.map((parte) => ejemplo(parte as Nodo, hondo + 1)));
    }
    const alternativas = (esquema.oneOf ?? esquema.anyOf) as Nodo[] | undefined;
    if (alternativas?.[0]) return ejemplo(alternativas[0], hondo + 1);
    if (Array.isArray(esquema.enum)) return esquema.enum.find((v) => v !== null);
    switch (esquema.type) {
      case "object": {
        const propiedades = (esquema.properties ?? {}) as Record<string, Nodo>;
        return Object.fromEntries(
          ((esquema.required ?? []) as string[]).map((nombre) => [
            nombre,
            ejemplo(propiedades[nombre], hondo + 1),
          ]),
        );
      }
      case "array":
        return Number(esquema.minItems ?? 0) > 0 ? [ejemplo(esquema.items as Nodo, hondo + 1)] : [];
      case "integer":
      case "number":
        return Math.max(Number(esquema.minimum ?? 1), 1);
      case "boolean":
        return true;
      default:
        if (esquema.format === "uuid") return "00000000-0000-4000-8000-0000000c0de0";
        if (esquema.format === "date") return "2026-12-01";
        if (esquema.format === "date-time") return "2026-12-01T12:00:00.000Z";
        if (esquema.format === "binary") return ARCHIVO_DE_EJEMPLO;
        return TEXTO_DE_EJEMPLO.slice(0, Number(esquema.maxLength ?? TEXTO_DE_EJEMPLO.length));
    }
  };

  /**
   * El nombre del esquema (`components.schemas.X`) que gobierna una posición
   * del cuerpo: se baja por el esquema siguiendo el camino del dato y se
   * recuerda el último `$ref` con nombre. Sin ninguno, la operación y el camino.
   */
  const esquemaEn = (punteroDeEsquema: string, instancePath: string, operacion: string): string => {
    let nombre: string | undefined;
    const resolver = (nodo: Nodo | undefined): Nodo | undefined => {
      let actual = nodo;
      for (let saltos = 0; actual && saltos < 10; saltos += 1) {
        if (typeof actual.$ref === "string") {
          nombre = /^#\/components\/schemas\/(.+)$/.exec(actual.$ref)?.[1] ?? nombre;
          actual = enPuntero(actual.$ref.slice(1));
        } else if (Array.isArray(actual.allOf) && actual.allOf.length === 1) {
          actual = actual.allOf[0] as Nodo;
        } else break;
      }
      return actual;
    };
    let nodo = resolver(enPuntero(punteroDeEsquema));
    for (const crudo of instancePath.split("/").slice(1)) {
      const segmento = desescapar(crudo);
      const propiedad = (nodo?.properties as Nodo | undefined)?.[segmento] as Nodo | undefined;
      nodo = resolver(propiedad ?? (nodo?.items as Nodo | undefined));
      if (propiedad && typeof propiedad.$ref !== "string") nombre = nombre ? `${nombre}.${segmento}` : segmento;
    }
    // Un esquema escrito en línea no tiene nombre: se nombra por su operación.
    return nombre ?? `«${operacion}»${instancePath.replace(/\/\d+(?=\/|$)/g, "[]")}`;
  };

  /** Las propiedades de primer nivel que un esquema declara como lista de OBJETOS. */
  const listasDeObjetos = (crudo: Nodo | undefined, hondo = 0): string[] => {
    const esquema = resolver(crudo);
    if (!esquema || hondo > 4) return [];
    const deLasPartes = COMBINADORES.flatMap((c) =>
      Array.isArray(esquema[c]) ? (esquema[c] as Nodo[]).flatMap((parte) => listasDeObjetos(parte, hondo + 1)) : [],
    );
    const esObjeto = (nodo: Nodo | undefined): boolean => {
      const real = resolver(nodo);
      if (!real) return false;
      if (real.type === "object" || real.properties) return true;
      return COMBINADORES.some((c) => Array.isArray(real[c]) && (real[c] as Nodo[]).some(esObjeto));
    };
    const esLista = (nodo: Nodo | undefined): boolean => {
      const real = resolver(nodo);
      if (!real) return false;
      if (real.type === "array") return esObjeto(real.items as Nodo | undefined);
      return COMBINADORES.some((c) => Array.isArray(real[c]) && (real[c] as Nodo[]).some(esLista));
    };
    const propias = Object.entries((esquema.properties ?? {}) as Record<string, Nodo>)
      .filter(([, propiedad]) => esLista(propiedad))
      .map(([nombre]) => nombre);
    return [...new Set([...propias, ...deLasPartes])];
  };

  /** Puntero JSON al objeto de respuesta, siguiendo su `$ref` si lo tiene. */
  const punteroDeRespuesta = (verbo: string, plantilla: string, status: number): string | undefined => {
    const respuestas = paths[plantilla]?.[verbo]?.responses;
    if (!respuestas) return undefined;
    const clave =
      String(status) in respuestas ? String(status) : "default" in respuestas ? "default" : undefined;
    if (!clave) return undefined;
    const respuesta = respuestas[clave]!;
    if (typeof respuesta.$ref === "string") return respuesta.$ref.slice(1);
    return `/paths/${escapar(plantilla)}/${verbo}/responses/${clave}`;
  };

  /*
   * Se comparan segmentos, no una expresión regular armada con el texto de la
   * plantilla, y gana la plantilla MÁS LITERAL —la que menos parámetros
   * tiene—, que es lo que hace el router: `/organizations/mine` antes que
   * `/organizations/{id}`. Acepta la ruta concreta (sin `/api/v1` ni query) o
   * la propia plantilla.
   */
  const operacionPara = (metodo: string, ruta: string): string | undefined => {
    const verbo = metodo.toLowerCase();
    const sinQuery = ruta.split("?")[0]!.replace(/\/+$/, "") || "/";
    if (paths[sinQuery]?.[verbo]) return `${verbo.toUpperCase()} ${sinQuery}`;
    const r = sinQuery.split("/");
    const parametros = (plantilla: string) => plantilla.split("/").filter(esParametro).length;
    const candidatas = Object.keys(paths)
      .filter((plantilla) => {
        if (!paths[plantilla]![verbo]) return false;
        const t = plantilla.split("/");
        return (
          t.length === r.length &&
          t.every((seg, i) => (esParametro(seg) ? r[i]!.length > 0 : seg === r[i]))
        );
      })
      .sort((a, b) => parametros(a) - parametros(b));
    return candidatas[0] ? `${verbo.toUpperCase()} ${candidatas[0]}` : undefined;
  };

  const revisar: Revisor["revisar"] = (
    metodo,
    ruta,
    status,
    cuerpo,
    tipoDeContenido = cuerpo === undefined ? null : JSON_MIME,
  ) => {
    const operacion = operacionPara(metodo, ruta);
    const revision: Revision = {
      operacion,
      status,
      declarado: false,
      comparado: "nada",
      problemas: [],
      vacua: false,
      deMas: [],
    };
    if (!operacion) return revision;
    const [verbo, plantilla] = partir(operacion);
    const puntero = punteroDeRespuesta(verbo, plantilla, status);
    if (!puntero) return revision;
    revision.declarado = true;

    const contenido = enPuntero(puntero)?.content as Record<string, Nodo> | undefined;
    const mime = (tipoDeContenido ?? "").split(";")[0]!.trim().toLowerCase();
    if (!contenido) {
      // El contrato no declara cuerpo (204, 302…): cumplir es no traer JSON.
      revision.comparado = "sin-cuerpo";
      if (cuerpo !== undefined && mime === JSON_MIME) {
        revision.problemas.push(`(raíz): el contrato no declara cuerpo y llegó ${recorte(cuerpo)}`);
      }
      return revision;
    }
    if (mime === JSON_MIME && cuerpo === undefined && contenido[JSON_MIME]?.schema) {
      // Dice ser JSON y no se pudo leer (vacío o roto): no hay nada que comparar
      // con el esquema, y eso no es «otro tipo de contenido», es un incumplimiento.
      revision.problemas.push("(raíz): la cabecera dice application/json y el cuerpo no es JSON legible");
      return revision;
    }
    if (mime !== JSON_MIME || cuerpo === undefined) {
      revision.comparado = "otro-tipo";
      if (!(mime in contenido)) {
        revision.problemas.push(
          `(cabecera content-type): llegó «${mime || "ninguno"}» y el contrato declara ${Object.keys(contenido).join(", ")}`,
        );
      }
      return revision;
    }
    if (!contenido[JSON_MIME]?.schema) {
      revision.problemas.push(
        `(cabecera content-type): llegó JSON y el contrato declara ${Object.keys(contenido).join(", ")} sin esquema JSON`,
      );
      return revision;
    }

    const punteroDeEsquema = `${puntero}/content/${escapar(JSON_MIME)}/schema`;
    revision.comparado = "esquema";
    revision.vacua = esListadoVacio(cuerpo, listasDeObjetos(enPuntero(punteroDeEsquema)));
    const validar = compilar(punteroDeEsquema, false);
    if (!validar(cuerpo)) {
      revision.problemas = legibles(validar.errors ?? [], cuerpo);
      return revision;
    }
    /*
     * Los campos de más se miden con la variante cerrada, salvo donde la
     * respuesta COMPONE esquemas (`allOf` de dos o más): cada parte cerrada
     * rechazaría los campos de la otra y saldrían «de más» campos declarados.
     */
    const raiz = resolver(enPuntero(punteroDeEsquema));
    if (Array.isArray(raiz?.allOf) && raiz.allOf.length > 1) return revision;
    const estricto = compilar(punteroDeEsquema, true);
    if (!estricto(cuerpo)) {
      const nombres = (estricto.errors ?? [])
        .filter((e) => e.keyword === "additionalProperties")
        .map(
          (e) =>
            `${esquemaEn(punteroDeEsquema, e.instancePath, operacion)}.${(e.params as { additionalProperty: string }).additionalProperty}`,
        );
      revision.deMas = [...new Set(nombres)].sort();
    }
    return revision;
  };

  return {
    operaciones: () =>
      Object.entries(paths).flatMap(([plantilla, verbos]) =>
        VERBOS.filter((v) => v in verbos).map((v) => `${v.toUpperCase()} ${plantilla}`),
      ),
    esPublica: (operacion) => {
      const [verbo, plantilla] = partir(operacion);
      const security = paths[plantilla]?.[verbo]?.security;
      return (
        Array.isArray(security) &&
        (security.length === 0 || security.some((s) => Object.keys(s).length === 0))
      );
    },
    estadosDeclarados: (operacion) => {
      const [verbo, plantilla] = partir(operacion);
      return Object.keys(paths[plantilla]?.[verbo]?.responses ?? {});
    },
    exitoDeclarado: (operacion) => {
      const [verbo, plantilla] = partir(operacion);
      const respuestas = paths[plantilla]?.[verbo]?.responses ?? {};
      return Object.keys(respuestas)
        .filter((estado) => /^2\d\d$/.test(estado))
        .map((estado) => {
          const contenido = resolver(respuestas[estado])?.content as Record<string, Nodo> | undefined;
          if (!contenido || Object.keys(contenido).length === 0) return "sin-cuerpo";
          return contenido[JSON_MIME]?.schema ? "json" : "no-json";
        });
    },
    parametros: (operacion) => {
      const [verbo, plantilla] = partir(operacion);
      const deLaRuta = (paths[plantilla] as { parameters?: Nodo[] } | undefined)?.parameters ?? [];
      const propios = paths[plantilla]?.[verbo]?.parameters ?? [];
      return [...deLaRuta, ...propios].map((p) => {
        const real = typeof p.$ref === "string" ? (enPuntero(p.$ref.slice(1)) ?? p) : p;
        return { ...real, schema: resolver(real.schema as Nodo) ?? {} } as unknown as Parametro;
      });
    },
    peticionDeEjemplo: (operacion) => {
      const [verbo, plantilla] = partir(operacion);
      const contenido = (paths[plantilla]?.[verbo]?.requestBody as Nodo | undefined)?.content as
        | Record<string, Nodo>
        | undefined;
      if (!contenido) return undefined;
      const tipo = JSON_MIME in contenido ? JSON_MIME : Object.keys(contenido)[0]!;
      return { tipo, cuerpo: ejemplo(contenido[tipo]!.schema as Nodo | undefined) };
    },
    operacionPara,
    revisar,
  };
}

let delContrato: Revisor | undefined;

/** El revisor del contrato de verdad, leído una vez por proceso. */
export function contrato(): Revisor {
  delContrato ??= crearRevisor(parse(readFileSync(RUTA_DEL_CONTRATO, "utf8")) as DocumentoOpenApi);
  return delContrato;
}

/**
 * Compara una respuesta con lo que el contrato declara. NO lanza: devuelve
 * qué operación es, si el estado está declarado, contra qué se pudo comparar
 * y cada incumplimiento como `campo: motivo`.
 *
 * `ruta` es la concreta (sin `/api/v1` ni query) o la plantilla del contrato;
 * `cuerpo` es el JSON ya leído, o `undefined` si la respuesta no es JSON.
 */
export function revisarContraContrato(
  metodo: string,
  ruta: string,
  status: number,
  cuerpo: unknown,
  tipoDeContenido?: string | null,
): Revision {
  return contrato().revisar(metodo, ruta, status, cuerpo, tipoDeContenido);
}

/** El mensaje de un incumplimiento: qué operación, qué campo y por qué. */
export function mensajeDeRevision(revision: Revision, pedido: string): string | undefined {
  if (!revision.operacion) return `${pedido} no es una operación del contrato OpenAPI`;
  if (!revision.declarado) {
    return (
      `${revision.operacion} respondió ${revision.status} y el contrato no declara ese estado ` +
      `(declara ${contrato().estadosDeclarados(revision.operacion).join(", ")})`
    );
  }
  if (revision.problemas.length === 0) return undefined;
  return (
    `${revision.operacion} → ${revision.status} no cumple su esquema del contrato:\n` +
    revision.problemas.map((p) => `  · ${p}`).join("\n")
  );
}

/**
 * Lo mismo que `revisarContraContrato`, pero FALLA: lanza si la operación no
 * está en el contrato, si el estado no está declarado o si el cuerpo no cumple
 * el esquema, con un mensaje que dice qué campo y por qué.
 */
export function validarContraContrato(
  metodo: string,
  rutaDelContrato: string,
  status: number,
  cuerpo: unknown,
  tipoDeContenido?: string | null,
): Revision {
  const revision = revisarContraContrato(metodo, rutaDelContrato, status, cuerpo, tipoDeContenido);
  const mensaje = mensajeDeRevision(revision, `${metodo.toUpperCase()} ${rutaDelContrato}`);
  if (mensaje) throw new Error(mensaje);
  return revision;
}
