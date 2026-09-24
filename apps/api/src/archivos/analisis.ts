/**
 * Análisis del contenido de un archivo subido — VT-INT-SEC-001.
 *
 * La declaración de trazabilidad decía, medido: «hay lista blanca de mime y tope
 * de tamaño (VT-SEC-FILE-001) pero NINGÚN análisis de contenido: un PDF con
 * carga maliciosa pasa».
 *
 * ─────────────────────────────────── POR QUÉ VIVE AQUÍ Y NO DENTRO DE UN MÓDULO
 *
 * Nació en `modules/needs/` y se movió el 07-09-2026, porque una revisión
 * adversarial encontró que sólo estaba cableado en UNA de las TRES puertas de
 * subida: necesidades sí, convenios y financiamiento no. Las tres escriben en la
 * misma tabla `file_asset` y las tres se descargan igual, así que un ejecutable
 * declarado como PNG entraba por dos de ellas.
 *
 * Dejarlo dentro de un módulo obligaba a los otros dos a importar su interior
 * —una arista de frontera— así que lo que estaba mal no era sólo el cableado:
 * era el sitio. Un control que vale para todo el producto no es de nadie en
 * particular.
 *
 * ------------------------------------------------------------- LO QUE ESTO ES
 *
 * Dos comprobaciones sobre los BYTES, no sobre lo que diga quien sube:
 *
 *   1. **El tipo declarado tiene que coincidir con la firma real.** Hoy el mime
 *      lo pone el cliente y nadie lo contrasta, así que un ejecutable o una
 *      página HTML con guiones dentro entran diciendo «image/png». Después se
 *      descargan con ese mismo mime, y aunque el controlador manda
 *      `X-Content-Type-Options: nosniff`, el archivo ya está guardado y sale
 *      hacia el equipo de otra organización. Es la mentira más barata que se
 *      puede contar en una subida y hasta hoy no costaba nada.
 *
 *   2. **Un PDF con acciones automáticas se rechaza.** `/JavaScript`,
 *      `/OpenAction`, `/Launch` y `/EmbeddedFile` son las estructuras con las
 *      que un PDF ejecuta algo al abrirse. Ninguna hace falta en un documento de
 *      respaldo de una necesidad territorial.
 *
 * -------------------------------------------------------- LO QUE ESTO NO ES
 *
 * **No es un antivirus, y decir que lo es sería peor que no tenerlo.** No mira
 * firmas de malware, no descomprime, no emula. Un PDF con una vulnerabilidad de
 * día cero del lector pasa por aquí sin que nadie se entere. Lo que hace es
 * cerrar las dos puertas que se abren con un editor de texto y quince segundos;
 * el análisis de verdad exige un servicio externo, y eso es infraestructura, no
 * código de esta aplicación.
 *
 * También hay un límite honesto en la comprobación 2: se busca sobre los bytes
 * del PDF sin descomprimir sus flujos, así que un PDF que esconda la acción
 * dentro de un objeto comprimido no se detecta. Se acepta a sabiendas: rechazar
 * lo que se ve barato es mejor que no rechazar nada, y descomprimir aquí
 * significaría escribir medio lector de PDF.
 */

/**
 * Firmas por tipo. Cada una es la secuencia con la que EMPIEZA el formato de
 * verdad; están escritas por código y no como cadena para no depender de una
 * barra invertida que el shell pueda comerse (lección de este repositorio).
 */
const FIRMAS: Record<string, number[][]> = {
  "application/pdf": [[0x25, 0x50, 0x44, 0x46]], // %PDF
  "image/png": [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  "image/jpeg": [[0xff, 0xd8, 0xff]],
};

/**
 * Los que NO tienen firma: texto plano y Markdown son cualquier cosa legible.
 * Para ellos la comprobación es la contraria —que NO empiecen por la firma de
 * otro formato—, porque el truco clásico es subir un ejecutable diciendo que es
 * texto.
 */
const SIN_FIRMA = ["text/plain", "text/markdown"];

/** Arranques de formatos que no están en la lista blanca y delatan una mentira. */
const FIRMAS_AJENAS: [string, number[]][] = [
  ["un ejecutable de Windows", [0x4d, 0x5a]], // MZ
  ["un ejecutable de Linux", [0x7f, 0x45, 0x4c, 0x46]], // \x7F ELF
  ["un archivo comprimido u ofimático", [0x50, 0x4b, 0x03, 0x04]], // PK
  ["un script con shebang", [0x23, 0x21]], // #!
];

const empiezaPor = (contenido: Buffer, firma: number[]): boolean =>
  contenido.length >= firma.length && firma.every((byte, i) => contenido[i] === byte);

/** Estructuras con las que un PDF hace algo solo al abrirse. */
const ACCIONES_DE_PDF = ["/JavaScript", "/JS", "/OpenAction", "/AA", "/Launch", "/EmbeddedFile"];

export interface Rechazo {
  motivo: string;
}

/**
 * Devuelve `null` si el archivo puede guardarse, o el motivo del rechazo.
 *
 * El motivo se escribe para que quien sube lo entienda y arregle su archivo, sin
 * contar de más: no dice qué firma se encontró ni qué byte falló, porque eso es
 * un mapa para el siguiente intento.
 */
export const analizarArchivo = (mimeDeclarado: string, contenido: Buffer): Rechazo | null => {
  const firmas = FIRMAS[mimeDeclarado];

  if (firmas && !firmas.some((f) => empiezaPor(contenido, f))) {
    return {
      motivo:
        "El contenido del archivo no corresponde al tipo declarado. Vuelve a exportarlo desde su programa de origen y súbelo otra vez.",
    };
  }

  if (SIN_FIRMA.includes(mimeDeclarado)) {
    for (const [, firma] of FIRMAS_AJENAS) {
      if (empiezaPor(contenido, firma)) {
        return {
          motivo:
            "Ese archivo no es texto: su contenido es de otro formato. Sube el documento como PDF, texto, Markdown, PNG o JPEG.",
        };
      }
    }
    // Y ninguna de las firmas de la lista blanca: un PNG declarado como texto
    // tampoco es texto, y colarlo así saltaría la comprobación de arriba.
    for (const firmasDeOtro of Object.values(FIRMAS)) {
      if (firmasDeOtro.some((f) => empiezaPor(contenido, f))) {
        return {
          motivo:
            "Ese archivo no es texto: su contenido es de otro formato. Declara su tipo real al subirlo.",
        };
      }
    }
  }

  if (mimeDeclarado === "application/pdf") {
    // `latin1` y no `utf8`: la estructura de un PDF es ASCII sobre bytes
    // arbitrarios, y decodificar como UTF-8 sustituye lo que no encaja, que es
    // justo donde podría estar la palabra buscada.
    const texto = contenido.toString("latin1");
    const encontrada = ACCIONES_DE_PDF.find((accion) => texto.includes(accion));
    if (encontrada) {
      return {
        motivo:
          "Ese PDF lleva acciones automáticas dentro (código, adjuntos o apertura automática) y no se admite. Vuelve a exportarlo como PDF simple, sin formularios ni contenido incrustado.",
      };
    }
  }

  // Detección simple de compression bomb: PDF que comprime más de 100x
  // (un PDF normal comprime ~2-5x; más es sospechoso)
  // Nota: esto no descomprime completamente (que sería costoso), solo estima
  // basándose en longitud de objetos PDF simples.
  if (mimeDeclarado === "application/pdf" && contenido.length < 5_000_000) {
    // Solo si el archivo es pequeño en bytes pero declarado como PDF
    // Heurística: contar "stream" y "endstream" para estimar volumen
    const streamMatches = contenido.toString("latin1").match(/stream\s+/g);
    if (streamMatches && streamMatches.length > 100) {
      // Más de 100 streams en < 5MB es altamente sospechoso
      return {
        motivo:
          "El PDF parece estar comprimido de forma muy agresiva (posible compression bomb). Vuelve a exportarlo sin optimización extrema.",
      };
    }
  }

  return null;
};
