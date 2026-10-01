/**
 * Tipos espejo del contrato OpenAPI VS-01 — specs/001-vs01/contracts/openapi.yaml.
 * Fuente de campos: DDL real (db/migrations/0002) vía data/modelo-logico.md. No inventar campos aquí:
 * si no está en el DDL o en el OpenAPI, no existe.
 */

export type NeedStatus = "draft" | "structured" | "converted" | "archived";
export type ChallengeStatus = "draft" | "submitted" | "admissible" | "published" | "closed";
export type Visibility = "private" | "ecosystem" | "public";

export interface Need {
  id: string;
  title: string;
  description: string;
  /** Inmutable desde que existe — la IA nunca lo sobrescribe (VT-AI-01-001). */
  originalText: string | null;
  /**
   * Texto que se muestra. Con comuna (`communeCut`) es SIEMPRE el nombre oficial
   * del catálogo; sin ella, el texto libre de las necesidades anteriores a #296.
   */
  territory: string | null;
  /** CUT de la comuna (5 dígitos, catálogo `comuna`), o null. #296, DDL 0069. */
  communeCut: string | null;
  /** Derivados del catálogo a partir de `communeCut`; null si no hay comuna. */
  communeName: string | null;
  regionCode: string | null;
  regionName: string | null;
  status: NeedStatus;
  visibility: Visibility;
  createdAt: string;
  updatedAt: string;
  /** B-06: versión para validación optimista (precondición esperada en PATCH). */
  version: number;
}

export interface NeedDraftInput {
  title?: string;
  description?: string;
  territory?: string | null;
  /**
   * CUT de la comuna (#296). Si viene, MANDA sobre `territory`: el servidor
   * guarda el código y deriva el nombre del catálogo. `null` quita la comuna;
   * ausente no la toca.
   */
  communeCut?: string | null;
  /** B-06: precondición optimista (opcional en VS-01). */
  expectedVersion?: number;
}

export interface Challenge {
  id: string;
  needId: string | null;
  title: string;
  objective: string | null;
  scope: string | null;
  status: ChallengeStatus;
  visibility: Visibility;
  createdAt: string;
  updatedAt: string;
  /** B-06: versión para validación optimista (precondición esperada en PATCH). */
  version: number;
}

export interface ChallengeDraftInput {
  title?: string;
  objective?: string;
  scope?: string;
  /** B-06: precondición optimista (opcional en VS-01). */
  expectedVersion?: number;
}

/** Códigos estables del envelope de error (B3 §30-31). */
export const ErrorCodes = {
  AUTH_REQUIRED: "VT_AUTH_REQUIRED",
  AUTH_FORBIDDEN: "VT_AUTH_FORBIDDEN",
  TENANT_ACCESS_DENIED: "VT_TENANT_ACCESS_DENIED",
  CONTEXT_INVALID: "VT_CONTEXT_INVALID",
  NEED_ALREADY_CONVERTED: "VT_NEED_ALREADY_CONVERTED",
  VALIDATION_FAILED: "VT_VALIDATION_FAILED",
  CONFLICT: "VT_CONFLICT",
  AI_PROVIDER_UNAVAILABLE: "VT_AI_PROVIDER_UNAVAILABLE",
  NOT_FOUND: "VT_NOT_FOUND",
} as const;
export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

/**
 * Error de dominio: viaja al envelope sin stack ni SQL (B3 §32).
 *
 * `details` va al `error.details` del envelope (el contrato ya lo declara como
 * lista de objetos). Sólo códigos y nombres de campo —`{ field: "territory" }`—,
 * nunca el valor rechazado: devolverlo sería darle al ataque un sitio donde
 * pintarse. Lo usa la pantalla para marcar el campo culpable (#219).
 */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details: ReadonlyArray<Record<string, string>> = [],
  ) {
    super(message);
    this.name = "DomainError";
  }
}
