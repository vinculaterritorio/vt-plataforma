/**
 * Documentos de un convenio — VT-M06-RF-004 «adjuntar documentos y versiones».
 *
 * ------------------------------------------------------------ QUÉ ES UNA VERSIÓN
 *
 * No hay columna de versión, y la ausencia es la decisión (0017): `file_asset`
 * es append-only —el runtime no tiene concedidos UPDATE ni DELETE sobre ella—
 * así que cada carga se conserva y **el orden por fecha ES el historial**. Un
 * número de versión que nadie sabe cómo rellenar produce una columna llena de
 * unos.
 *
 * Lo que esto NO modela es la adenda, que es una figura jurídica distinta de
 * «otro archivo»: exige decidir si sustituye, amplía o prorroga el convenio, y
 * eso es decisión de negocio pendiente.
 *
 * ------------------------------------------------------- POR QUÉ NO REUSA needs
 *
 * `db/file-asset.repository.ts` hace lo mismo para las necesidades, pero con
 * `need_id` escrito a mano en cada consulta. El CHECK
 * `file_asset_un_solo_dueno` obliga a lo contrario para un convenio —`need_id`
 * NULL y `subject_type`/`subject_id` puestos—, así que no es el mismo INSERT
 * con otro parámetro. Generalizar aquel repositorio es un cambio en un archivo
 * compartido y no lo decide este módulo.
 */
import { analizarArchivo } from "../../archivos/analisis";
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { isUuid } from "../../db/membership.repository";
import { exigirConvenioVisible } from "./agreement.service";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

/** El tipo de sujeto que 0017 añadió al CHECK de `file_asset`. */
export const SUJETO = "agreement";

/** Tope por archivo. Es el mismo CHECK físico de 0007: pasarse da un error de
 *  la restricción, con su nombre dentro, en vez de una frase que se entienda. */
export const MAX_BYTES_DOCUMENTO = 10_485_760; // 10 MiB

/**
 * Lo que se admite adjuntar. Es la misma lista que los documentos de una
 * necesidad, y por el mismo motivo: son los formatos que la estructuración por
 * IA sabe leer como `inline_data`. Un .docx no está —lo pide el negocio, pero
 * hoy nadie lo convierte— y eso se dice con un 400 legible, no con un 500.
 */
export const MIMES_ADMITIDOS = [
  "application/pdf",
  "text/plain",
  "text/markdown",
  "image/png",
  "image/jpeg",
] as const;

export interface DocumentoDeConvenio {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

const comoMeta = (r: Row): DocumentoDeConvenio => ({
  id: String(r.id),
  fileName: String(r.file_name),
  mimeType: String(r.mime_type),
  sizeBytes: Number(r.size_bytes),
  createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
});

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

const noEncontrado = (): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, "Ese documento no existe o no está disponible.");
};

/** «text/plain; charset=utf-8» → «text/plain». */
export const normalizarMime = (crudo: string): string =>
  crudo.split(";")[0]!.trim().toLowerCase();

/**
 * Comprueba el archivo ANTES de tocar la base. El orden importa: si el tamaño
 * se comprobara con el CHECK, el mensaje sería el nombre de la restricción.
 */
export function validarArchivo(entrada: {
  fileName: string;
  mimeType: string;
  content: Buffer;
}): { fileName: string; mimeType: string; content: Buffer } {
  const fileName = String(entrada.fileName ?? "").trim();
  const mimeType = normalizarMime(String(entrada.mimeType ?? ""));
  const content = entrada.content;

  if (!fileName) validacion("Indica el nombre del archivo.");
  if (!(MIMES_ADMITIDOS as readonly string[]).includes(mimeType)) {
    validacion(
      `Tipo de archivo no admitido. Usa PDF, texto plano, Markdown, PNG o JPEG (${MIMES_ADMITIDOS.join(", ")}).`,
    );
  }
  if (!content || content.length === 0) validacion("El archivo está vacío.");
  if (content.length > MAX_BYTES_DOCUMENTO) {
    validacion("El archivo supera el máximo de 10 MB. Redúcelo e inténtalo de nuevo.");
  }

  /*
   * VT-INT-SEC-001: mirar los BYTES, y no lo que diga quien sube.
   *
   * Faltaba aquí. El control se escribió el 06-09 y se cableó sólo en la subida
   * de necesidades; convenios y financiamiento seguían aceptando un ejecutable
   * declarado como PNG. Lo encontró una revisión adversarial el 07-09, y no era
   * un descuido menor: las tres puertas escriben en la misma `file_asset` y se
   * descargan por el mismo camino, así que la que faltaba anulaba a la que
   * estaba.
   */
  const rechazo = analizarArchivo(mimeType, content);
  if (rechazo) validacion(rechazo.motivo);

  return { fileName, mimeType, content };
}

/**
 * Adjunta. `organization_id` sale de ctx y nunca del cliente (ADR-026), y
 * `need_id` va NULL: el CHECK `file_asset_un_solo_dueno` no admite las dos
 * pertenencias a la vez.
 *
 * Desde la 0107 la base exige además que el convenio exista y sea de esa misma
 * organización (`file_asset_sujeto_valido`, 23503). No se traduce: antes va
 * `exigirConvenioVisible`, que da 404 a un convenio ajeno o inexistente, y un
 * convenio no se borra; quien escriba sin esa comprobación recibe un 500, no un
 * documento colgado de un convenio ajeno (`m03-el-documento-es-de-su-sujeto.sql`).
 */
export const adjuntarDocumento = async (
  tx: Tx,
  ctx: RequestContext,
  agreementId: string,
  entrada: { fileName: string; mimeType: string; content: Buffer },
): Promise<DocumentoDeConvenio> =>
  withTenantContext(tx, ctx, async (t) => {
    await exigirConvenioVisible(t, ctx, agreementId);
    const archivo = validarArchivo(entrada);

    const fila = rows(
      await t.query(
        `INSERT INTO file_asset
           (organization_id, need_id, subject_type, subject_id, uploaded_by,
            file_name, mime_type, size_bytes, content)
         VALUES ($1, NULL, '${SUJETO}', $2, $3, $4, $5, $6, $7)
         RETURNING id, file_name, mime_type, size_bytes, created_at`,
        [
          ctx.organizationId,
          agreementId,
          ctx.identityId,
          archivo.fileName,
          archivo.mimeType,
          archivo.content.length,
          archivo.content,
        ],
      ),
    )[0];
    if (!fila) throw new Error("file_asset INSERT vacío");

    // En la MISMA transacción: si la evidencia no entra, el adjunto tampoco.
    // `file_name` JAMÁS va en el detail —puede llevar PII, privacidad.md §2.2—.
    await registrarEvento(t, ctx, {
      eventType: "DocumentAttached",
      subjectType: SUJETO,
      subjectId: agreementId,
      detail: {
        fileAssetId: String(fila.id),
        agreementId,
        organizationId: ctx.organizationId,
        mimeType: archivo.mimeType,
        sizeBytes: archivo.content.length,
      },
    });
    return comoMeta(fila);
  });

/**
 * Metadatos, de la carga más antigua a la más nueva. Ese orden ES el historial
 * de versiones: invertirlo sería tan válido, pero entonces «la última» dejaría
 * de ser la última de la lista y la pantalla tendría que saberlo.
 */
export const listarDocumentos = async (
  tx: Tx,
  ctx: RequestContext,
  agreementId: string,
): Promise<DocumentoDeConvenio[]> =>
  withTenantContext(tx, ctx, async (t) => {
    await exigirConvenioVisible(t, ctx, agreementId);
    return rows(
      await t.query(
        `SELECT id, file_name, mime_type, size_bytes, created_at
           FROM file_asset
          WHERE subject_type = '${SUJETO}' AND subject_id = $1
          ORDER BY created_at ASC, id ASC`,
        [agreementId],
      ),
    ).map(comoMeta);
  });

export interface ContenidoDeDocumento {
  fileName: string;
  mimeType: string;
  content: Buffer;
}

/**
 * Los bytes de UN documento, comprobando que es de ESE convenio (`AND
 * subject_id`). Sin ese AND, RLS dejaría pasar el documento de cualquier otro
 * convenio de la misma organización: el aislamiento por tenant no separa dos
 * convenios de la misma universidad.
 */
export const leerDocumento = async (
  tx: Tx,
  ctx: RequestContext,
  agreementId: string,
  docId: string,
): Promise<ContenidoDeDocumento> =>
  withTenantContext(tx, ctx, async (t) => {
    await exigirConvenioVisible(t, ctx, agreementId);
    if (!isUuid(docId)) noEncontrado();
    const fila = rows(
      await t.query(
        `SELECT file_name, mime_type, content
           FROM file_asset
          WHERE id = $1 AND subject_type = '${SUJETO}' AND subject_id = $2`,
        [docId, agreementId],
      ),
    )[0];
    if (!fila) noEncontrado();
    return {
      fileName: String(fila!.file_name),
      mimeType: String(fila!.mime_type),
      content: fila!.content as Buffer,
    };
  });

/**
 * Cabecera de descarga sin CR/LF ni comillas: un nombre de archivo llega del
 * cliente y va entero a un header, que es una inyección de cabeceras de manual.
 */
export function cabeceraDeDescarga(fileName: string): string {
  // eslint-disable-next-line no-control-regex
  const limpio = fileName.replace(/[\x00-\x1f\x7f"\\]/g, "_");
  const ascii = limpio.replace(/[^\x20-\x7e]/g, "_") || "documento";
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(limpio)}`;
}
