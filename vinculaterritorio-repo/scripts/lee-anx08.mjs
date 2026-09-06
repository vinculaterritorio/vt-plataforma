/**
 * Lee los requisitos congelados de ANX-08 directamente del `.xlsx`.
 *
 * **Por qué no hay una lista copiada en el repositorio.** Una lista copiada es
 * un fixture generado por nosotros, y un fixture generado no es un oráculo: el
 * día que alguien borre un requisito de la copia, la trazabilidad se pondría
 * verde por la razón contraria. El oráculo es el archivo recibido del cliente,
 * que está versionado en este mismo repositorio.
 *
 * **Por qué el zip se abre a mano.** Un `.xlsx` es un zip y `node:zlib` sabe
 * inflar; añadir una dependencia para esto sería pagar un árbol entero por
 * cuarenta líneas. Sin dependencias nuevas.
 *
 * Las celdas de esta hoja usan cadenas EN LÍNEA, no la tabla `sharedStrings`:
 * el texto está dentro de cada `<c>`, en elementos `<t>`.
 */
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

const FIRMA_FIN_DIRECTORIO = 0x06054b50;
const FIRMA_ENTRADA = 0x02014b50;

/** Devuelve el contenido de UNA entrada del zip, descomprimido. */
export function entradaDelZip(rutaZip, nombre) {
  const buf = readFileSync(rutaZip);

  let fin = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === FIRMA_FIN_DIRECTORIO) { fin = i; break; }
  }
  if (fin < 0) throw new Error(`${rutaZip} no parece un zip (falta el fin del directorio central)`);

  const cuantas = buf.readUInt16LE(fin + 10);
  let p = buf.readUInt32LE(fin + 16);

  for (let n = 0; n < cuantas; n++) {
    if (buf.readUInt32LE(p) !== FIRMA_ENTRADA) throw new Error("directorio central corrupto");
    const metodo = buf.readUInt16LE(p + 10);
    const comprimido = buf.readUInt32LE(p + 20);
    const largoNombre = buf.readUInt16LE(p + 28);
    const largoExtra = buf.readUInt16LE(p + 30);
    const largoComentario = buf.readUInt16LE(p + 32);
    const desplazamiento = buf.readUInt32LE(p + 42);
    const suNombre = buf.subarray(p + 46, p + 46 + largoNombre).toString("utf8");

    if (suNombre === nombre) {
      // La cabecera local repite nombre y extra, y sus largos NO tienen por qué
      // coincidir con los del directorio central: hay que releerlos aquí.
      const nl = buf.readUInt16LE(desplazamiento + 26);
      const el = buf.readUInt16LE(desplazamiento + 28);
      const inicio = desplazamiento + 30 + nl + el;
      const datos = buf.subarray(inicio, inicio + comprimido);
      if (metodo === 0) return datos;
      if (metodo === 8) return inflateRawSync(datos);
      throw new Error(`método de compresión ${metodo} no soportado en ${nombre}`);
    }
    p += 46 + largoNombre + largoExtra + largoComentario;
  }
  throw new Error(`el zip no trae ${nombre}`);
}

const RE_ID = /^VT-M\d{2}-RF-\d{3}$/;
const RE_PRIORIDAD = /^P[0-3]$/;

/** Los requisitos con ID de la hoja 4, con su módulo y prioridad. */
export function requisitosDeAnx08(rutaXlsx) {
  const xml = entradaDelZip(rutaXlsx, "xl/worksheets/sheet4.xml").toString("utf8");
  const requisitos = new Map();

  for (const [, fila] of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const celdas = [];
    for (const [, celda] of fila.matchAll(/<c[^>]*>([\s\S]*?)<\/c>/g)) {
      celdas.push([...celda.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(" ").trim());
    }
    const id = celdas.find((c) => RE_ID.test(c));
    if (!id) continue;
    requisitos.set(id, {
      id,
      modulo: id.slice(0, 6),
      prioridad: celdas.find((c) => RE_PRIORIDAD.test(c)) ?? "sin-prioridad",
      titulo: (celdas.find((c) => c.length > 12 && c !== id) ?? "").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)),
    });
  }

  if (requisitos.size === 0) {
    throw new Error("ANX-08 hoja 4: cero requisitos leídos. Un cero aquí es un fallo de lectura, no una hoja vacía");
  }
  return requisitos;
}
