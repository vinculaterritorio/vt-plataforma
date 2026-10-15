/**
 * Repositorio de documentos de la necesidad — GD-1a (orden del dueño 01-09).
 * DDL: db/migrations/0007_file_asset.sql. Almacenamiento = PostgreSQL bytea
 * (S3 vetado; deploy Vercel P-25): los bytes viven bajo el MISMO RLS del
 * tenant (FORCE, policy file_asset_tenant_isolation).
 *
 * Invariantes:
 *  - organization_id SIEMPRE de ctx (ADR-026), jamás del cliente.
 *  - TODA query corre bajo withTenantContext (ADR-042): una need o un doc de
 *    otra organización devuelven null → 404 indistinguible (B3 §33).
 *  - Append-only en VS-01: el runtime solo SELECT/INSERT (0007); no hay
 *    update/delete aquí ni debe haberlo — retiro/versionado = decisión futura
 *    del dueño.
 *  - file_name puede llevar PII: no sale de aquí hacia audit_event.detail.
 */
import type { RequestContext } from "@vt/contracts";
import { withAdmissibilityReviewContext, withTenantContext, type Tx } from "@vt/auth";

/**
 * Con qué alcance se LEE. `propio` es el de siempre: sólo lo de la
 * organización del contexto. `revision` declara además el alcance de revisión
 * de admisibilidad (migración 0081; decisión del dueño, ratificada el 07-10-2026): quien
 * revisa un desafío que le enviaron lee los documentos de su necesidad de
 * origen. Las escrituras de este archivo no lo aceptan: van siempre en `propio`.
 */
export type AlcanceDeLectura = "propio" | "revision";
const contextoDe = (alcance: AlcanceDeLectura) =>
  alcance === "revision" ? withAdmissibilityReviewContext : withTenantContext;

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => {
  if (Array.isArray(r)) return r as Row[];
  if (r && typeof r === 'object' && 'rows' in r) return (r as any).rows;
  return [];
};
const iso = (v: unknown): string =>
  v instanceof Date ? v.toISOString() : v == null ? "" : String(v);

/** Metadatos wire (openapi.yaml FileAssetMeta) — NUNCA incluye content. */
export interface FileAssetMetaDto {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

const toMetaDto = (r: Row): FileAssetMetaDto => ({
  id: String(r.id),
  fileName: String(r.file_name),
  mimeType: String(r.mime_type),
  sizeBytes: Number(r.size_bytes),
  createdAt: iso(r.created_at),
});

/**
 * ¿La need existe Y es visible en el tenant del contexto? RLS filtra: una need
 * ajena responde igual que una inexistente (base del 404 indistinguible).
 */
export const needVisible = async (
  tx: Tx,
  ctx: RequestContext,
  needId: string,
  alcance: AlcanceDeLectura = "propio",
): Promise<boolean> =>
  contextoDe(alcance)(tx, ctx, async (t) => {
    const res = await t.query(`SELECT 1 FROM need WHERE id = $1`, [needId]);
    return rows(res).length > 0;
  });

/**
 * INSERT del documento. organization_id de ctx; WITH CHECK de RLS lo revalida.
 *
 * Desde la 0104 la base exige además que la necesidad sea de esa misma
 * organización (`file_asset_need_misma_organizacion`, 23503). No se traduce:
 * el único llamador (`documents.controller.ts`) comprueba antes `needVisible`
 * en alcance `propio`, y ahí sólo se ve lo de la organización del contexto, así
 * que una necesidad ajena da 404 antes del INSERT. Quien llame a esto sin esa
 * comprobación recibe un 500, no un documento cruzado
 * (`m03-admisibilidad-entre-organizaciones-http.test.ts`, mutación medida).
 */
export const insertFileAsset = async (
  tx: Tx,
  ctx: RequestContext,
  input: {
    needId: string;
    /** uuid canónico de vt_identity del actor (resolveIdentity / domainCtx). */
    uploadedBy: string;
    fileName: string;
    mimeType: string;
    content: Buffer;
  },
): Promise<FileAssetMetaDto> =>
  withTenantContext(tx, ctx, async (t) => {
    const res = await t.query(
      `INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, file_name, mime_type, size_bytes, created_at`,
      [
        ctx.organizationId, // nunca del input (ADR-026)
        input.needId,
        input.uploadedBy,
        input.fileName,
        input.mimeType,
        input.content.length,
        input.content,
      ],
    );
    const row = rows(res)[0];
    if (!row) throw new Error("file_asset INSERT vacío");
    return toMetaDto(row);
  });

/** Lista de metadatos (sin content) de los documentos de la need, cronológica. */
export const listNeedDocuments = async (
  tx: Tx,
  ctx: RequestContext,
  needId: string,
  alcance: AlcanceDeLectura = "propio",
): Promise<FileAssetMetaDto[]> =>
  contextoDe(alcance)(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT id, file_name, mime_type, size_bytes, created_at
           FROM file_asset
          WHERE need_id = $1
          ORDER BY created_at ASC, id ASC`,
        [needId],
      ),
    ).map(toMetaDto),
  );

export interface FileAssetContent {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  content: Buffer;
}

/**
 * Bytes de UN documento, validando que pertenece a ESA need (AND need_id):
 * doc de otra need, de otra org o inexistente → null (404 indistinguible).
 */
export const getNeedDocumentContent = async (
  tx: Tx,
  ctx: RequestContext,
  needId: string,
  docId: string,
  alcance: AlcanceDeLectura = "propio",
): Promise<FileAssetContent | null> =>
  contextoDe(alcance)(tx, ctx, async (t) => {
    const row = rows(
      await t.query(
        `SELECT file_name, mime_type, size_bytes, content
           FROM file_asset
          WHERE id = $1 AND need_id = $2`,
        [docId, needId],
      ),
    )[0];
    if (!row) return null;
    return {
      fileName: String(row.file_name),
      mimeType: String(row.mime_type),
      sizeBytes: Number(row.size_bytes),
      content: row.content as Buffer,
    };
  });

/** Documento con bytes para el adapter IA (GD-1b). */
export interface FileAssetWithContent extends FileAssetMetaDto {
  content: Buffer;
}

/**
 * Helper para GD-1b (adapter Gemini — inline_data pdf/texto/imagen).
 *
 * Firma:
 *   listNeedDocumentsWithContent(tx, ctx, needId, { maxTotalBytes }) →
 *     Promise<FileAssetWithContent[]>
 *
 * Devuelve los documentos de la need MÁS RECIENTES PRIMERO (created_at DESC),
 * acumulando los que caben en `maxTotalBytes`. Si uno no cabe, se omite y se
 * sigue con el siguiente (un PDF enorme no deja fuera a un .md pequeño).
 * Mismo RLS del tenant: need ajena → lista vacía (el caller ya valida
 * needVisible para el 404). Cero contenido se descarta por tamaño individual:
 * el tope por archivo (10 MiB) ya lo garantiza el CHECK del DDL 0007.
 */
export const listNeedDocumentsWithContent = async (
  tx: Tx,
  ctx: RequestContext,
  needId: string,
  opts: { maxTotalBytes: number },
): Promise<FileAssetWithContent[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const all = rows(
      await t.query(
        `SELECT id, file_name, mime_type, size_bytes, created_at, content
           FROM file_asset
          WHERE need_id = $1
          ORDER BY created_at DESC, id DESC`,
        [needId],
      ),
    );
    const out: FileAssetWithContent[] = [];
    let total = 0;
    for (const row of all) {
      const size = Number(row.size_bytes);
      if (total + size > opts.maxTotalBytes) continue;
      total += size;
      out.push({ ...toMetaDto(row), content: row.content as Buffer });
    }
    return out;
  });
