/**
 * El documento de un ítem de checklist — la mitad de DOCUMENTOS de
 * VT-M13-RF-009 «Gestionar checklist y documentos». DDL: 0018 (la columna) y
 * 0033 (el CHECK que faltaba).
 *
 * ------------------------------------------------------------- QUÉ FALTABA
 *
 * `funding_application_item.file_id uuid REFERENCES file_asset(id)` estaba en el
 * esquema desde 0018 y **no lo escribía ni lo leía nadie**. La checklist se
 * marcaba y se desmarcaba, así que el requisito parecía cerrado; lo que no se
 * podía era adjuntar el papel que cada línea pide. Media funcionalidad con la
 * columna de la otra media ya preparada.
 *
 * ------------------------------------------------- POR QUÉ NO REUSA needs NI convenios
 *
 * `db/file-asset.repository.ts` escribe `need_id` a mano en cada consulta, y el
 * CHECK `file_asset_un_solo_dueno` exige lo contrario aquí —`need_id` NULL con
 * `subject_type`/`subject_id` puestos—, así que no es el mismo INSERT con otro
 * parámetro. `agreement-document.service.ts` hizo esto mismo para los convenios
 * y no se puede importar: ADR-001 prohíbe que un módulo entre en el interior de
 * otro, y `scripts/check-boundaries.mjs` lo verifica en cada PR. Es la tercera
 * copia del mismo patrón; generalizar el repositorio compartido es un cambio en
 * un archivo de todos y no lo decide este módulo.
 *
 * ------------------------------------------- UN DOCUMENTO POR ÍTEM, Y CUÁL ES
 *
 * `file_id` es UNA columna, no una tabla puente: el ítem tiene un documento, el
 * vigente. Volver a adjuntar reapunta `file_id` —el runtime sí tiene UPDATE
 * sobre `funding_application_item`— y **no borra nada**: `file_asset` es
 * append-only (0007, sin DELETE ni UPDATE para el runtime), así que el archivo
 * sustituido se queda donde estaba. Lo que se pierde es el camino para volver a
 * él desde la pantalla, no los bytes.
 *
 * ------------------------------------------------------ ADJUNTAR NO ES CUMPLIR
 *
 * Aquí NO se toca `done`. Que el archivo esté subido no dice que sirva —puede
 * ser el borrador, o el del año pasado— y quien marca el ítem es una persona que
 * lo miró. Poner `done = true` al adjuntar convertiría el recuento de
 * obligatorios de la checklist en «archivos que alguien subió», que es
 * exactamente lo que hace que una postulación se presente incompleta.
 */
import { analizarArchivo } from "../../archivos/analisis";
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { isUuid } from "../../db/membership.repository";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

/** El valor que 0033 añadió al CHECK de `file_asset`. */
export const SUJETO = "funding_application_item";

/** Tope por archivo. Es el mismo CHECK físico de 0007: pasarse por debajo de él
 *  da un error de la restricción, con su nombre dentro, en vez de una frase. */
export const MAX_BYTES_DOCUMENTO = 10_485_760; // 10 MiB

/**
 * Lo que se admite adjuntar. La misma lista que los documentos de una necesidad
 * y de un convenio, y por el mismo motivo: son los formatos que la
 * estructuración por IA sabe leer como `inline_data`. Un .docx no está —lo pide
 * el negocio, pero hoy nadie lo convierte— y eso se dice con un 400 legible.
 */
export const MIMES_ADMITIDOS = [
  "application/pdf",
  "text/plain",
  "text/markdown",
  "image/png",
  "image/jpeg",
] as const;

export interface DocumentoDeItem {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export const comoDocumento = (r: Row): DocumentoDeItem => ({
  id: String(r.id),
  fileName: String(r.file_name),
  mimeType: String(r.mime_type),
  sizeBytes: Number(r.size_bytes),
  createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
});

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

/**
 * El MISMO mensaje para «no existe», «no es tuya» y «no es de esa postulación».
 * Un 403 diferenciado confirmaría que la postulación existe, que es justo lo que
 * otra organización no tiene por qué poder averiguar probando identificadores.
 */
const noEncontrado = (): never => {
  throw new DomainError(
    ErrorCodes.NOT_FOUND,
    "Ese ítem de la checklist no existe o no está disponible.",
  );
};

/** «text/plain; charset=utf-8» → «text/plain». */
export const normalizarMime = (crudo: string): string =>
  crudo.split(";")[0]!.trim().toLowerCase();

/**
 * Comprueba el archivo ANTES de tocar la base. El orden importa: si el tamaño lo
 * cazara el CHECK, el mensaje que vería quien sube sería el nombre de la
 * restricción y un 500.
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
  // Cero bytes NO es «un archivo pequeño»: es un adjunto que se daría por
  // custodiado y que nadie descubre vacío hasta que va a abrirlo.
  if (!content || content.length === 0) validacion("El archivo está vacío.");
  if (content.length > MAX_BYTES_DOCUMENTO) {
    validacion("El archivo supera el máximo de 10 MB. Redúcelo e inténtalo de nuevo.");
  }

  // VT-INT-SEC-001, la tercera puerta. Ver el porqué en agreement-document.service.
  const rechazo = analizarArchivo(mimeType, content);
  if (rechazo) validacion(rechazo.motivo);

  return { fileName, mimeType, content };
}

/**
 * El ítem, comprobando LAS DOS cosas: que la postulación es de esta
 * organización y que el ítem es de ESA postulación.
 *
 * El `AND application_id` no es defensa en profundidad, es el único control que
 * hay: la política RLS de `funding_application_item` sólo comprueba que exista
 * la postulación padre visible, y la de `funding_application` compara
 * `organization_id`. Dos postulaciones de la MISMA universidad no las separa
 * nada más — sin este AND, el identificador de un ítem serviría en cualquiera de
 * ellas.
 */
const exigirItem = async (
  t: Tx,
  ctx: RequestContext,
  applicationId: string,
  itemId: string,
): Promise<Row> => {
  if (!isUuid(applicationId) || !isUuid(itemId)) noEncontrado();
  const fila = rows(
    await t.query(
      `SELECT i.id, i.file_id, a.organization_id
         FROM funding_application_item i
         JOIN funding_application a ON a.id = i.application_id
        WHERE i.id = $1 AND i.application_id = $2`,
      [itemId, applicationId],
    ),
  )[0];
  // `organization_id` se vuelve a comparar en la aplicación aunque RLS ya filtre:
  // es la misma comprobación que hace `leerPostulacion` en funding.service.ts, y
  // cuesta una comparación de cadenas.
  if (!fila || String(fila.organization_id) !== ctx.organizationId) noEncontrado();
  return fila!;
};

/**
 * Adjunta el documento que el ítem pide y lo deja apuntado en `file_id`.
 *
 * `organization_id` sale de ctx y nunca del cliente (ADR-026), y `need_id` va
 * NULL porque el CHECK `file_asset_un_solo_dueno` no admite las dos pertenencias
 * a la vez.
 *
 * Desde la 0107 la base exige además que el ítem exista y que su postulación sea
 * de esa misma organización (`file_asset_sujeto_valido`, 23503). No se traduce:
 * antes va `exigirItem`, que da 404 a un ítem ajeno o inexistente, y ninguna
 * ruta borra ítems; quien escriba sin esa comprobación recibe un 500, no un
 * documento colgado de una postulación ajena (`m03-el-documento-es-de-su-sujeto.sql`).
 */
export const adjuntarDocumento = async (
  tx: Tx,
  ctx: RequestContext,
  applicationId: string,
  itemId: string,
  entrada: { fileName: string; mimeType: string; content: Buffer },
): Promise<DocumentoDeItem> =>
  withTenantContext(tx, ctx, async (t) => {
    // Primero existir, después validar: un archivo con el mime equivocado
    // dirigido a una postulación ajena tiene que responder 404 y no 400. El 400
    // diría «esa postulación existe, prueba con un PDF».
    await exigirItem(t, ctx, applicationId, itemId);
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
          itemId,
          ctx.identityId,
          archivo.fileName,
          archivo.mimeType,
          archivo.content.length,
          archivo.content,
        ],
      ),
    )[0];
    if (!fila) throw new Error("file_asset INSERT vacío");

    // El puntero al vigente. `done` NO se toca: adjuntar no es cumplir.
    // Desde la 0108 (#375) la base exige que `file_id` sea un documento de la
    // organización de la postulación (`funding_application_item_documento_valido`,
    // 23503); aquí siempre lo es: es el que se acaba de crear con ctx.
    await t.query(
      `UPDATE funding_application_item SET file_id = $2, updated_at = now()
        WHERE id = $1 AND application_id = $3`,
      [itemId, fila.id, applicationId],
    );

    // En la MISMA transacción: si la evidencia no entra, el adjunto tampoco.
    // `file_name` JAMÁS va en el detail —lo escribe quien sube y puede llevar
    // PII: «RUT-12345678-9 de Juan Pérez.pdf»—. privacidad.md §2.2: el detail es
    // {ids, códigos, contadores}, y audit_event es append-only.
    await registrarEvento(t, ctx, {
      eventType: "DocumentAttached",
      subjectType: SUJETO,
      subjectId: itemId,
      detail: {
        fileAssetId: String(fila.id),
        applicationId,
        organizationId: ctx.organizationId,
        mimeType: archivo.mimeType,
        sizeBytes: archivo.content.length,
      },
    });
    return comoDocumento(fila);
  });

export interface ContenidoDeDocumento {
  fileName: string;
  mimeType: string;
  content: Buffer;
}

/**
 * Los bytes del documento vigente del ítem.
 *
 * El `AND subject_id = itemId` sobre `file_asset` es el segundo cerrojo: aunque
 * `file_id` apuntara por un bug a un archivo de otro ítem de la misma
 * organización, RLS lo dejaría pasar —su política sólo compara
 * `organization_id`— y esta consulta no.
 */
export const leerDocumento = async (
  tx: Tx,
  ctx: RequestContext,
  applicationId: string,
  itemId: string,
): Promise<ContenidoDeDocumento> =>
  withTenantContext(tx, ctx, async (t) => {
    const item = await exigirItem(t, ctx, applicationId, itemId);
    if (!item.file_id) noEncontrado();
    const fila = rows(
      await t.query(
        `SELECT file_name, mime_type, content
           FROM file_asset
          WHERE id = $1 AND subject_type = '${SUJETO}' AND subject_id = $2`,
        [item.file_id, itemId],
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
 * Cabecera de descarga sin CR/LF ni comillas: el nombre llega del cliente y va
 * entero a un header, que es una inyección de cabeceras de manual.
 *
 * Tercera copia de esta función en el repositorio (needs, agreements y aquí).
 * Unificarla toca `db/file-asset.repository.ts`, que es compartido.
 */
export function cabeceraDeDescarga(fileName: string): string {
  // eslint-disable-next-line no-control-regex
  const limpio = fileName.replace(/[\x00-\x1f\x7f"\\]/g, "_");
  const ascii = limpio.replace(/[^\x20-\x7e]/g, "_") || "documento";
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(limpio)}`;
}
