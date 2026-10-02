/**
 * El nombre de un archivo subido por multipart, tal como lo escribió la persona.
 *
 * multer (busboy) entrega `originalname` leído como latin1: «Informe técnico
 * año 2025.pdf» llegaba y se GUARDABA como «Informe tÃ©cnico aÃ±o 2025.pdf», y
 * así se listaba y se descargaba. Medido el 02-10-2026 en `file_asset`.
 *
 * Se deshace sólo cuando es seguro: si el nombre ya trae caracteres fuera de
 * latin1 no vino mal leído, y si al releer sus bytes como UTF-8 no sale un
 * texto válido es que de verdad era latin1 (un cliente antiguo) y se deja.
 */
export function nombreDeArchivoSubido(originalname: unknown): string {
  const crudo = String(originalname ?? "");
  // eslint-disable-next-line no-control-regex
  if (!/[\x80-\xff]/.test(crudo) || /[^\x00-\xff]/.test(crudo)) return crudo;
  const releido = Buffer.from(crudo, "latin1").toString("utf8");
  return releido.includes("�") ? crudo : releido;
}
