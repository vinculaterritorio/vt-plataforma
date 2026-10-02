/**
 * DocumentsController — GD-1a «Gestión documental de la necesidad» (orden del
 * dueño 01-09): los documentos del proyecto se adjuntan a la NECESIDAD y
 * alimentarán la estructuración IA (GD-1b consume el helper
 * listNeedDocumentsWithContent del repositorio; este controller NO toca el
 * adapter IA). Contrato: openapi.yaml /needs/{id}/documents*.
 *
 * Decisiones documentadas:
 *  - Almacenamiento = PostgreSQL bytea bajo RLS del tenant (0007). S3 vetado
 *    (stack rector / L-025); GCS no aplica (deploy Vercel, P-25).
 *  - APPEND-ONLY: no hay endpoint de borrado ni edición y el rol de runtime no
 *    tiene UPDATE/DELETE sobre file_asset (0007) — la evidencia documental de
 *    VS-01 no se retira; versionado/retiro = decisión futura del dueño.
 *  - Whitelist MIME = lo que Gemini 2.5 Flash acepta como inline_data en este
 *    slice: application/pdf, text/plain, text/markdown, image/png, image/jpeg.
 *    Otro mime → 400 VT_VALIDATION_FAILED con mensaje claro.
 *  - Tope 10 MiB por archivo (= CHECK físico 0007). El límite duro de multer
 *    se fija en 11 MiB para que un archivo de (10 MiB, 11 MiB] produzca un 400
 *    VT_VALIDATION_FAILED legible del handler (y no un 413 técnico de multer);
 *    solo cargas >11 MiB cortan en multer (413, envelope del filtro global).
 *  - Policy need.update para adjuntar (documentar el proyecto = estructurar la
 *    necesidad: industria y gestor_institucional); need.view para leer.
 *  - uploaded_by = uuid canónico del actor (domainCtx → resolveIdentity).
 *  - Auditoría DocumentAttached EN LA MISMA TX; detail SOLO IDs/códigos
 *    {fileAssetId, needId, organizationId, mimeType, sizeBytes} — file_name
 *    JAMÁS entra al detail (puede llevar PII, privacidad.md §2.2).
 *  - Need inexistente/ajena y doc de otra need → 404 indistinguible (B3 §33).
 *  - Fallback JSON {fileName, mimeType, contentBase64} para clientes sin
 *    multipart (sujeto al límite del body-parser de Express).
 */
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Request, Response } from "express";
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withTx, type Tx } from "@vt/auth";
import { RequirePolicy } from "../guards/policy.guard";
import { analizarArchivo } from "../archivos/analisis";
import { nombreDeArchivoSubido } from "../archivos/nombre";
import { validarTextoLibre } from "../common/sanitize";
import { domainCtx } from "./support";
import { isUuid } from "../db/membership.repository";
import { registrarEvento } from "../modules/audit/audit.service";
import {
  needVisible,
  insertFileAsset,
  listNeedDocuments,
  getNeedDocumentContent,
} from "../db/file-asset.repository";

/**
 * Tope de negocio por archivo (= CHECK size_bytes del DDL 0007).
 *
 * Esto y la lista blanca de mime de arriba son **VT-SEC-FILE-001** (P0),
 * «aplicar controles de seguridad a archivos cargados». El tope está en los DOS
 * sitios a propósito: aquí para dar un 400 con mensaje, y en el DDL para que no
 * dependa de que la petición pase por este controlador.
 */
const MAX_FILE_BYTES = 10_485_760; // 10 MiB
/** Corte duro de multer: por encima de esto ni siquiera se bufferiza. */
const MULTER_HARD_LIMIT = 11 * 1024 * 1024;

/** MIME admitidos = inline_data de Gemini 2.5 Flash en este slice (GD-1b). */
const ALLOWED_MIMES = [
  "application/pdf",
  "text/plain",
  "text/markdown",
  "image/png",
  "image/jpeg",
] as const;

/** Shape mínimo del archivo de multer (memoryStorage) — sin @types/multer. */
interface UploadedFileLike {
  originalname?: string;
  mimetype?: string;
  size?: number;
  buffer?: Buffer;
}

interface JsonUploadBody {
  fileName?: string;
  mimeType?: string;
  contentBase64?: string;
}

const notFound = (): never => {
  // Mismo mensaje para inexistente, malformada y ajena (B3 §33).
  throw new DomainError(ErrorCodes.NOT_FOUND, "La necesidad no existe o no está disponible.");
};

const validationError = (message: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, message);
};

/** Normaliza "text/plain; charset=utf-8" → "text/plain". */
const normalizeMime = (raw: string): string => raw.split(";")[0]!.trim().toLowerCase();

/**
 * Sanitiza el nombre para el header Content-Disposition: sin CR/LF/comillas ni
 * caracteres de control (inyección de headers), ASCII seguro + filename* UTF-8.
 */
function contentDisposition(fileName: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = fileName.replace(/[\x00-\x1f\x7f"\\]/g, "_");
  const ascii = clean.replace(/[^\x20-\x7e]/g, "_") || "documento";
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(clean)}`;
}

@Controller("needs")
export class DocumentsController {
  /**
   * Adjuntar documento. multipart campo `file` (memoryStorage — multer usa
   * memoria al no declarar storage) o fallback JSON base64. 201 con metadatos,
   * nunca content.
   */
  @Post(":id/documents")
  @RequirePolicy("need.update")
  @UseInterceptors(
    FileInterceptor("file", { limits: { fileSize: MULTER_HARD_LIMIT, files: 1 } }),
  )
  async attachDocument(
    @Param("id") needId: string,
    @UploadedFile() file: UploadedFileLike | undefined,
    @Body() body: JsonUploadBody | undefined,
    @Req() req: Request,
  ) {
    const ctx = await domainCtx(req);
    if (!isUuid(needId)) notFound();

    const upload = this.extractUpload(file, body);

    return withTx(async (tx) => {
      if (!(await needVisible(tx, ctx, needId))) notFound();

      const meta = await insertFileAsset(tx, ctx, {
        needId,
        uploadedBy: ctx.identityId, // uuid canónico (domainCtx)
        fileName: upload.fileName,
        mimeType: upload.mimeType,
        content: upload.content,
      });

      // Evidencia en la MISMA transacción (patrón admin-memberships): si la
      // auditoría no entra, el adjunto no se comitea. detail sin file_name.
      await this.audit(tx, ctx, needId, meta.id, upload.mimeType, upload.content.length);

      // POST en Nest responde 201 por defecto — sin content, solo metadatos.
      return meta; // {id, fileName, mimeType, sizeBytes, createdAt}
    });
  }

  /** Lista de documentos de la need (metadatos; sin content). */
  @Get(":id/documents")
  @RequirePolicy("need.view")
  async listDocuments(@Param("id") needId: string, @Req() req: Request) {
    const ctx = await domainCtx(req);
    if (!isUuid(needId)) notFound();
    // Lectura con el alcance de revisión (0081): quien revisa la admisibilidad
    // de un desafío que le enviaron ve los documentos de su necesidad de
    // origen; y una universidad, los de la necesidad convertida de una empresa
    // (0083, decisión del dueño del 02-10-2026). ADJUNTAR, arriba, sigue en el alcance propio: 404 para lo ajeno.
    return withTx(async (tx) => {
      if (!(await needVisible(tx, ctx, needId, "revision"))) notFound();
      return listNeedDocuments(tx, ctx, needId, "revision");
    });
  }

  /** Descarga de los bytes. Valida pertenencia doc→need (AND need_id). */
  @Get(":id/documents/:docId/content")
  @RequirePolicy("need.view")
  async downloadDocument(
    @Param("id") needId: string,
    @Param("docId") docId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const ctx = await domainCtx(req);
    if (!isUuid(needId) || !isUuid(docId)) notFound();

    const doc = await withTx(async (tx) => {
      if (!(await needVisible(tx, ctx, needId, "revision"))) notFound();
      const found = await getNeedDocumentContent(tx, ctx, needId, docId, "revision");
      if (!found) notFound();
      return found!;
    });

    res
      .status(200)
      .setHeader("Content-Type", doc.mimeType)
      .setHeader("Content-Length", String(doc.content.length))
      .setHeader("Content-Disposition", contentDisposition(doc.fileName))
      .setHeader("X-Content-Type-Options", "nosniff");
    res.end(doc.content);
  }

  // ------------------------------------------------------------- privados

  /** Valida y unifica multipart / JSON base64 en {fileName, mimeType, content}. */
  private extractUpload(
    file: UploadedFileLike | undefined,
    body: JsonUploadBody | undefined,
  ): { fileName: string; mimeType: string; content: Buffer } {
    let fileName: string;
    let mimeType: string;
    let content: Buffer;

    if (file?.buffer) {
      fileName = nombreDeArchivoSubido(file.originalname).trim();
      mimeType = normalizeMime(String(file.mimetype ?? ""));
      content = file.buffer;
    } else if (body?.contentBase64) {
      fileName = String(body.fileName ?? "").trim();
      mimeType = normalizeMime(String(body.mimeType ?? ""));
      content = Buffer.from(String(body.contentBase64), "base64");
    } else {
      return validationError(
        "Adjunta el archivo en el campo multipart `file` o envía JSON {fileName, mimeType, contentBase64}.",
      );
    }

    if (!fileName) validationError("Indica el nombre del archivo (fileName).");
    // El nombre de un multipart no viaja en el cuerpo JSON y el pipe global no
    // lo ve: se valida aquí con la misma regla (#219). Se lista y se muestra.
    validarTextoLibre("fileName", fileName);
    if (!(ALLOWED_MIMES as readonly string[]).includes(mimeType)) {
      validationError(
        `Tipo de archivo no admitido. Usa PDF, texto plano, Markdown, PNG o JPEG (${ALLOWED_MIMES.join(", ")}).`,
      );
    }
    if (content.length === 0) validationError("El archivo está vacío.");
    if (content.length > MAX_FILE_BYTES) {
      validationError("El archivo supera el máximo de 10 MB. Reduce su tamaño e inténtalo de nuevo.");
    }

    /*
     * VT-INT-SEC-001: mirar los BYTES, y no lo que diga quien sube.
     *
     * Va DESPUÉS del tope de tamaño a propósito: analizar diez megas de algo que
     * de todas formas se va a rechazar es trabajo regalado a quien lo mande.
     */
    const rechazo = analizarArchivo(mimeType, content);
    if (rechazo) validationError(rechazo.motivo);

    return { fileName, mimeType, content };
  }

  /** detail SOLO IDs/códigos/contadores — file_name JAMÁS (privacidad.md §2.2). */
  private audit(
    tx: Tx,
    ctx: RequestContext,
    needId: string,
    fileAssetId: string,
    mimeType: string,
    sizeBytes: number,
  ) {
    return registrarEvento(tx, ctx, {
      eventType: "DocumentAttached",
      subjectType: "need",
      subjectId: needId,
      detail: {
        fileAssetId,
        needId,
        organizationId: ctx.organizationId,
        mimeType,
        sizeBytes,
      },
    });
  }
}
