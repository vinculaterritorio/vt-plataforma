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
 * ------------------------------------------- DÓNDE SE BUSCA, Y POR QUÉ (02-10-2026)
 *
 * Hasta el 02-10-2026 la comprobación 2 buscaba seis cadenas sobre TODOS los
 * bytes del PDF, y rechazaba además cualquier PDF con más de cien flujos.
 * Medido ese día con 50 PDF reales de un equipo de trabajo: 35 rechazados (70 %)
 * y ninguno llevaba nada. Tres causas:
 *
 *   · `/AA` y `/JS` son tres bytes. Dentro de una imagen o de un texto
 *     comprimido aparecen por azar: en un PDF de 5 MB, casi una vez de cada tres.
 *   · `/OpenAction` no es una carga: es el disparador con el que Word, LaTeX y
 *     casi todo exportador dicen «abre en la página 1». Lo que importa es QUÉ
 *     dispara, y eso se detecta por su nombre (`/JavaScript`, `/Launch`).
 *   · «Más de cien flujos» no mide compresión: mide páginas, fuentes e imágenes.
 *     Un informe de treinta páginas los supera.
 *
 * Un control que rechaza siete de cada diez documentos legítimos no protege: deja
 * a la persona sin poder adjuntar y sin saber por qué. Ahora:
 *
 *   · Se busca sólo en la ESTRUCTURA del PDF —fuera de los flujos binarios— y
 *     como nombre completo, no como subcadena.
 *   · Los flujos de objetos comprimidos (`/ObjStm`), donde un PDF moderno guarda
 *     sus diccionarios, SE DESCOMPRIMEN y se revisan igual. Antes no se miraban:
 *     la acción escondida ahí pasaba, y era el caso normal desde PDF 1.5.
 *   · Los nombres escritos con escape (`/J#61vaScript`) se normalizan antes.
 *
 * Límite que queda, dicho: un PDF cifrado no se puede inspeccionar, y un flujo
 * de objetos con un filtro distinto de Flate tampoco.
 */
import { inflateSync } from "node:zlib";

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

/**
 * Nombres que delatan una carga dentro de un PDF: código, lanzar un programa,
 * un archivo incrustado, o una acción que saca datos o abre otro documento.
 * `/OpenAction` y `/AA` NO están: son disparadores, y solos no hacen nada.
 */
const NOMBRES_CON_CARGA =
  /\/(?:JavaScript|JS|Launch|EmbeddedFile|SubmitForm|ImportData|GoToR|GoToE)(?![A-Za-z0-9_.#-])/;

/** Un flujo: de `stream` + fin de línea a `endstream`. */
const FLUJO = /stream\r?\n([\s\S]*?)\r?\n?endstream/g;

/** Tope al descomprimir un flujo de objetos: lo que pase de aquí no se revisa. */
const TOPE_DESCOMPRESION = 20 * 1024 * 1024;

/**
 * La estructura del PDF: lo que queda al quitar el contenido de los flujos, más
 * el interior de los flujos de objetos comprimidos. `latin1` conserva un byte
 * por carácter, así que los índices del texto son los del archivo.
 */
function estructuraDePdf(pdf: string): string {
  const partes: string[] = [];
  let desde = 0;
  for (const flujo of pdf.matchAll(FLUJO)) {
    const antes = pdf.slice(desde, flujo.index);
    partes.push(antes);
    // El diccionario del flujo es lo último que hay antes de `stream`.
    const diccionario = antes.slice(-600);
    if (/\/Type\s*\/ObjStm/.test(diccionario) && /\/FlateDecode/.test(diccionario)) {
      try {
        partes.push(
          inflateSync(Buffer.from(flujo[1] ?? "", "latin1"), {
            maxOutputLength: TOPE_DESCOMPRESION,
          }).toString("latin1"),
        );
      } catch {
        // Un flujo que no se deja descomprimir no se puede revisar; el resto sí.
      }
    }
    desde = (flujo.index ?? 0) + flujo[0].length;
  }
  partes.push(pdf.slice(desde));
  // `/J#61vaScript` es `/JavaScript` para un lector de PDF.
  return partes
    .join("\n")
    .replace(/#([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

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
    if (NOMBRES_CON_CARGA.test(estructuraDePdf(contenido.toString("latin1")))) {
      return {
        motivo:
          "Ese PDF lleva acciones automáticas dentro (código, adjuntos o apertura automática) y no se admite. Vuelve a exportarlo como PDF simple, sin formularios ni contenido incrustado.",
      };
    }
  }

  return null;
};
