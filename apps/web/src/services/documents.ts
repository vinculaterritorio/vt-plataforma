/**
 * Documentos de la necesidad (GD-1a). Metadatos en lista; bytes por descarga.
 * file_name no se manda a auditoría desde el cliente.
 */

import { apiClient } from './api';
import { conTipoDeclarado } from '@/lib/adjuntos';

export interface NeedDocument {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export function listNeedDocuments(needId: string): Promise<NeedDocument[]> {
  return apiClient.get<NeedDocument[]>(`/needs/${needId}/documents`);
}

export function attachNeedDocument(
  needId: string,
  file: File,
): Promise<NeedDocument> {
  const form = new FormData();
  // Con el tipo puesto: Chrome en Windows no lo declara para un `.md` y el
  // servidor rechazaba el archivo como `application/octet-stream`.
  form.append('file', conTipoDeclarado(file));
  return apiClient.postForm<NeedDocument>(`/needs/${needId}/documents`, form);
}

export async function downloadNeedDocument(
  needId: string,
  doc: NeedDocument,
): Promise<void> {
  const response = await fetch(`/api/v1/needs/${needId}/documents/${doc.id}/content`, {
    credentials: 'include',
  });
  if (!response.ok) {
    throw new Error('No se pudo descargar el documento. Revisa tu conexión e inténtalo de nuevo.');
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = doc.fileName;
  a.click();
  URL.revokeObjectURL(url);
}
