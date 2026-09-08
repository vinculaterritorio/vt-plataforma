/**
 * Lee los requisitos congelados de la línea base directamente de los `.xlsx`.
 *
 * **El oráculo es ANX-01, el Master Requirements Register, y no ANX-08.**
 * Medido el 06-09-2026: ANX-01 trae **367 requisitos**; ANX-08 hoja 4 trae 125,
 * que son sólo la familia `VT-Mxx-RF-xxx` del catálogo de módulos. Y ANX-08 está
 * además INCOMPLETO: le falta `VT-M12-RF-011` (P0, la capa de orquestación de
 * IA), que sí está en ANX-01 y en el backlog D1. Durante unas horas eso se
 * declaró aquí como «contradicción entre dos documentos de la línea base»; la
 * contradicción existía, pero al revés de como se escribió: los dos que se
 * miraban coinciden y el que se quedaba corto era el que se usaba de oráculo.
 *
 * `requisitosDeAnx08` se conserva porque ANX-08 es lo único que trae la
 * PRIORIDAD por módulo con el detalle del catálogo, y sirve de contraste.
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

/**
 * Los 367 requisitos del Master Requirements Register (ANX-01, hoja `MRR_Baseline`).
 *
 * Es el registro autoritativo de la línea base: incluye las familias que ANX-08
 * no cataloga —seguridad, NFR, integraciones, datos, privacidad, agentes de IA,
 * procesos, UX y pruebas—, que son dos tercios del total y donde vive la mayoría
 * de los P0.
 *
 * La columna «Acceptance / Gate» no sirve para escribir código: 129 de las 367
 * filas dicen literalmente «CA-FUN-01..15 + CA de módulo / Gate 5», y esos
 * CA-FUN **no están definidos en ninguna parte del paquete entregado** —barridos
 * los 7 documentos y anexos que los mencionan, siempre como referencia—. Lo dice
 * el propio informe de planificación del cliente: «los criterios están
 * referenciados como clase, no escritos por requisito». Por eso lo único que se
 * lee de aquí es el identificador, la obligación normalizada y la prioridad.
 */
export function requisitosDelMrr(rutaXlsx) {
  const xml = entradaDelZip(rutaXlsx, "xl/worksheets/sheet3.xml").toString("utf8");
  const filas = [...xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((m) =>
    [...m[1].matchAll(/<c[^>]*>([\s\S]*?)<\/c>/g)].map((c) =>
      [...c[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(" ").trim(),
    ),
  );
  if (filas.length === 0) throw new Error("ANX-01 hoja MRR_Baseline: cero filas leídas");

  const cabecera = filas[0];
  const col = (nombre) => cabecera.findIndex((c) => c.startsWith(nombre));
  const iId = col("Requirement ID");
  const iPri = col("Prioridad");
  // La cabecera trae entidades HTML: «Obligaci&#243;n normalizada».
  const iObl = cabecera.findIndex((c) => /^Obligaci/.test(c));
  if (iId < 0 || iPri < 0) throw new Error("ANX-01: no encuentro las columnas de ID y prioridad");

  const requisitos = new Map();
  for (const f of filas.slice(1)) {
    const id = f[iId];
    if (!id || !/^VT-[A-Z0-9-]+$/.test(id)) continue;
    requisitos.set(id, {
      id,
      prioridad: f[iPri] || "sin-prioridad",
      titulo: (f[iObl] ?? "").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)),
      familia: (id.match(/^VT-([A-Z0-9]+)/) || [])[1] ?? "?",
    });
  }
  if (requisitos.size === 0) {
    throw new Error("ANX-01: cero requisitos leídos. Un cero aquí es un fallo de lectura");
  }
  return requisitos;
}
