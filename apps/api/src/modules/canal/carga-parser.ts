/**
 * Leer el archivo del canal territorial (#005, US3, T018) — la mitad que NO
 * toca la base.
 *
 * ─────────────────────────────────────────────────── EL MISMO PARSER, EN SERIO
 *
 * El contrato (specs/005-canal-territorial/contracts/carga.md, §Formato) manda
 * «mismo parser que la ingesta de organizaciones»: separador `;` de Excel en
 * español, BOM UTF-8, comillas, `\r\n` y tope de `FILAS_MAXIMAS`. En vez de
 * copiar el bucle, se REUTILIZAN las primitivas exportadas de
 * `common/csv-de-planilla` —`partirLinea`, `detectarSeparador`,
 * `normalizarNombre` y `FILAS_MAXIMAS`—, que es donde viven documentadas las
 * trampas del mundo real (la comilla doblada `""`, la cabecera con BOM, el
 * retorno de carro invisible). Copiar el bucle sería tener dos parsers que un
 * día dejan de ser el mismo; importar las piezas no.
 *
 * Lo que SÍ es propio de este archivo es la CABECERA: el listado de
 * organizaciones lee nombre/tipo/cut y este lee las columnas del formulario
 * del canal (enmienda 1.1, carga.md §Formato). La forma de leer es la misma;
 * el vocabulario, no.
 *
 * ─────────────────────────────────────────── CABECERA: QUÉ ES ERROR DE ARCHIVO
 *
 * Hay dos clases de problema y no se tratan igual:
 *
 *   · Las del ARCHIVO —cabecera que no es la plantilla (columnas desconocidas
 *     o falta una columna exigida), archivo vacío, tope de filas excedido—
 *     devuelven `problemas` y el servicio responde 400 con el motivo: informa,
 *     no corta en silencio (carga.md, «Errores»). Sin esto, un archivo de mil
 *     filas que entrara recortado a 400 daría un informe «cuadrado» sobre un
 *     archivo que no es el que la persona subió.
 *   · Las de cada FILA —comuna/texto/correo/sector ausentes o fuera de
 *     catálogo, consentimiento no declarado— las juzga el servicio fila a
 *     fila: la fila queda `rechazada` con su motivo y el resto del archivo
 *     sigue (regla 1 del contrato, FR-009).
 *
 * Qué se exige de la cabecera, y por qué exactamente esto: las columnas sin
 * las que TODA fila sería rechazada —`communeCut`, `sectorCode`,
 * `description`, `contactEmail` y `consent` (FR-020 aplica también al
 * archivo)—. Lo demás es opcional y se toma cuando viene: `title` (el
 * formulario lo permite vacío), `regionCode` (la región se deduce de la
 * comuna, FR-014), `beneficiaryKind` y `urgency` (FR-016 las marca
 * obligatorias en el canal, pero el formulario integrado no las pide —brecha
 * conocida: se guardan cuando vienen y no se exigen para aceptar la fila; la
 * regla 1 del contrato manda—) y las nueve opcionales de la enmienda 1.1.
 */

import {
  detectarSeparador,
  FILAS_MAXIMAS,
  normalizarNombre,
  partirLinea,
} from "../../common/csv-de-planilla";

/**
 * Las columnas que la cabecera TIENE que traer: sin ninguna de ellas cada fila
 * se rechazaría, así que su ausencia es del archivo, no de una fila.
 */
export const COLUMNAS_EXIGIDAS = ["communeCut", "sectorCode", "description", "contactEmail", "consent"] as const;

/**
 * Cabecera normalizada → nombre canónico de la columna. La normalización es la
 * de la ingesta (minúsculas, sin acentos, espacios colapsados): «Commune Cut»,
 * «commune_cut» y `communeCut` leen igual.
 */
const CANONICA: Record<string, string> = {
  regioncode: "regionCode",
  communecut: "communeCut",
  sectorcode: "sectorCode",
  beneficiarykind: "beneficiaryKind",
  urgency: "urgency",
  title: "title",
  description: "description",
  contactemail: "contactEmail",
  consent: "consent",
  areakind: "areaKind",
  localitylabel: "localityLabel",
  geolat: "geoLat",
  geolng: "geoLng",
  collectionprogram: "collectionProgram",
  contextnote: "contextNote",
  counterpartoffer: "counterpartOffer",
  estimatedbeneficiaries: "estimatedBeneficiaries",
  desiredvisibility: "desiredVisibility",
};

/** Una fila de datos ya leída: su número (1 = primera fila de datos) y sus
 *  valores por columna canónica. La cabecera no cuenta, como en Excel. */
export interface FilaDelListadoDelCanal {
  numero: number;
  columnas: Record<string, string>;
}

export interface LecturaDelListadoDelCanal {
  filas: FilaDelListadoDelCanal[];
  /** Problemas del ARCHIVO (no de una fila). Si trae alguno, no se leyó ni una. */
  problemas: string[];
  separador: string;
}

/**
 * ¿La celda de `consent` declara el consentimiento? (FR-020 también en el
 * archivo: fila sin consentimiento verdadero → rechazada.) Se aceptan las
 * grafías que una planilla exporta para «verdadero»; todo lo demás —vacío,
 * «no», «0», «false»— es NO.
 */
export function consentimientoVerdadero(valor: string | undefined): boolean {
  const v = (valor ?? "").trim().toLowerCase();
  return v === "true" || v === "1" || v === "si" || v === "sí" || v === "yes";
}

/** Lee el texto completo. No decide si una fila es válida: sólo la extrae. */
export function leerListadoDelCanal(texto: string): LecturaDelListadoDelCanal {
  const problemas: string[] = [];
  // La marca de orden de bytes de Excel, fuera antes de mirar nada (mismo
  // criterio que la ingesta de organizaciones).
  const limpio = texto.replace(/^\uFEFF/, "");
  const lineas = limpio.split(/\r?\n/).filter((l) => l.trim().length > 0);

  if (lineas.length === 0) {
    return { filas: [], problemas: ["El archivo está vacío."], separador: ";" };
  }

  const separador = detectarSeparador(lineas[0]!);
  const cabecera = partirLinea(lineas[0]!, separador).map((c) => normalizarNombre(c));

  const desconocidas = cabecera.filter((c) => c !== "" && !(c in CANONICA));
  if (desconocidas.length > 0) {
    problemas.push(
      `La cabecera trae columnas que no son de la plantilla: ${desconocidas.join(", ")}. ` +
        `Las columnas del archivo son: ${Object.values(CANONICA).join(", ")}.`,
    );
  }

  const vistas = new Set<string>();
  const repetidas = new Set<string>();
  const canonicasDeLaCabecera: string[] = [];
  for (const cruda of cabecera) {
    const canonica = CANONICA[cruda];
    if (!canonica) continue;
    if (vistas.has(canonica)) repetidas.add(canonica);
    vistas.add(canonica);
    canonicasDeLaCabecera.push(canonica);
  }
  if (repetidas.size > 0) {
    problemas.push(
      `La cabecera repite la(s) columna(s): ${[...repetidas].join(", ")}. Deja una sola.`,
    );
  }

  const faltan = COLUMNAS_EXIGIDAS.filter((c) => !vistas.has(c));
  if (faltan.length > 0) {
    problemas.push(
      `Faltan columnas obligatorias de la plantilla: ${faltan.join(", ")}. ` +
        `La cabecera leída fue: ${cabecera.join(" | ")} (separador «${separador}»).`,
    );
  }

  if (problemas.length > 0) return { filas: [], problemas, separador };

  const cuerpo = lineas.slice(1);
  if (cuerpo.length > FILAS_MAXIMAS) {
    problemas.push(
      `El archivo trae ${cuerpo.length} filas y el tope por envío es ${FILAS_MAXIMAS}. ` +
        `NO se ha procesado ninguna: pártelo, en vez de cargar una parte sin saber cuál.`,
    );
    return { filas: [], problemas, separador };
  }

  const filas: FilaDelListadoDelCanal[] = cuerpo.map((linea, i) => {
    const celdas = partirLinea(linea, separador);
    const columnas: Record<string, string> = {};
    canonicasDeLaCabecera.forEach((canonica, j) => {
      columnas[canonica] = celdas[j] ?? "";
    });
    return { numero: i + 1, columnas };
  });

  return { filas, problemas, separador };
}
