/**
 * Repositorio de conocimiento — M11.
 *
 * Lo que la pantalla tiene que respetar y el API ya impone:
 *
 *  - Publicar exige una razón escrita de al menos 20 caracteres. No es un
 *    trámite: es lo que distingue una decisión de un efecto, y es todo el P0 del
 *    módulo (RF-003). La pantalla pide la razón antes de dejar pulsar.
 *  - Un activo publicado en el ecosistema lo LEE cualquiera y lo gobierna sólo
 *    su organización. `organizationId` viene en cada fila para distinguirlo.
 *  - La procedencia no se puede cambiar: no hay función para hacerlo aquí
 *    porque tampoco la hay allá.
 */

import { apiClient } from "./api";
import { conTope } from "./listado";

export interface KnowledgeAsset {
  id: string;
  organizationId: string;
  organizationName: string | null;
  kind: string;
  title: string;
  summary: string | null;
  visibility: string;
  status: string;
  topics: string[];
  sourceType: string | null;
  sourceId: string | null;
  sourceNote: string | null;
  publishedAt: string | null;
  publishedBy: string | null;
  publicationRationale: string | null;
  retiredAt: string | null;
  retiredReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeLesson {
  id: string;
  assetId: string;
  statement: string;
  context: string | null;
  recordedAt: string;
}

/*
 * El mínimo de la razón de publicación y del motivo de retiro vive en
 * `@vt/contracts` (`MIN_RAZON_ACTIVO`, #280), el mismo que compara el API.
 */

/**
 * Desde el 12-09-2026 el API respeta el `limit` que este servicio YA le mandaba
 * via `conTope` —hasta hoy lo IGNORABA, asi que la pantalla creia estar acotando
 * y no lo estaba— y ademas dice CUANTOS hay.
 *
 * `total` es `null` cuando la cabecera no llega: es «no lo se», y no es cero.
 */
export async function listAssets(
  filtros: { topic?: string; q?: string } = {},
): Promise<{ activos: KnowledgeAsset[]; total: number | null }> {
  const p = new URLSearchParams();
  if (filtros.topic) p.set("topic", filtros.topic);
  if (filtros.q) p.set("q", filtros.q);
  const cola = p.toString();
  const { datos, total } = await apiClient.getConTotal<KnowledgeAsset[]>(
    `/knowledge/assets?${conTope(cola)}`,
  );
  return { activos: datos, total };
}

export function getAsset(id: string): Promise<KnowledgeAsset> {
  return apiClient.get<KnowledgeAsset>(`/knowledge/assets/${id}`);
}

/**
 * Manda sólo lo que la persona corrigió. La procedencia no viaja: el API no
 * la acepta.
 */
export function updateAsset(
  id: string,
  input: { title?: string; summary?: string },
): Promise<KnowledgeAsset> {
  return apiClient.patch<KnowledgeAsset>(`/knowledge/assets/${id}`, input);
}

export function createAsset(input: {
  kind: string;
  title: string;
  summary?: string;
  topics?: string[];
  sourceType?: string;
  sourceId?: string;
}): Promise<KnowledgeAsset> {
  return apiClient.post<KnowledgeAsset>("/knowledge/assets", input);
}

/** RF-003. La razón es obligatoria aquí porque lo es allá. */
export function publishAsset(
  id: string,
  input: { rationale: string; visibility?: string },
): Promise<KnowledgeAsset> {
  return apiClient.post<KnowledgeAsset>(`/knowledge/assets/${id}/actions/publish`, input);
}

export function retireAsset(id: string, reason: string): Promise<KnowledgeAsset> {
  return apiClient.post<KnowledgeAsset>(`/knowledge/assets/${id}/actions/retire`, { reason });
}

export function listLessons(assetId: string): Promise<KnowledgeLesson[]> {
  return apiClient.get<KnowledgeLesson[]>(`/knowledge/assets/${assetId}/lessons`);
}

export function recordLesson(
  assetId: string,
  input: { statement: string; context?: string },
): Promise<KnowledgeLesson> {
  return apiClient.post<KnowledgeLesson>(`/knowledge/assets/${assetId}/lessons`, input);
}
