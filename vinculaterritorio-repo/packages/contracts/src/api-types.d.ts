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
    territory: string | null;
    status: NeedStatus;
    visibility: Visibility;
    createdAt: string;
    updatedAt: string;
}
export interface NeedDraftInput {
    title?: string;
    description?: string;
    territory?: string | null;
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
}
export interface ChallengeDraftInput {
    title?: string;
    objective?: string;
    scope?: string;
}
/** Códigos estables del envelope de error (B3 §30-31). */
export declare const ErrorCodes: {
    readonly AUTH_REQUIRED: "VT_AUTH_REQUIRED";
    readonly AUTH_FORBIDDEN: "VT_AUTH_FORBIDDEN";
    readonly TENANT_ACCESS_DENIED: "VT_TENANT_ACCESS_DENIED";
    readonly CONTEXT_INVALID: "VT_CONTEXT_INVALID";
    readonly NEED_ALREADY_CONVERTED: "VT_NEED_ALREADY_CONVERTED";
    readonly VALIDATION_FAILED: "VT_VALIDATION_FAILED";
    readonly CONFLICT: "VT_CONFLICT";
    readonly AI_PROVIDER_UNAVAILABLE: "VT_AI_PROVIDER_UNAVAILABLE";
    readonly NOT_FOUND: "VT_NOT_FOUND";
};
export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];
/** Error de dominio: viaja al envelope sin stack ni SQL (B3 §32). */
export declare class DomainError extends Error {
    readonly code: ErrorCode;
    constructor(code: ErrorCode, message: string);
}
//# sourceMappingURL=api-types.d.ts.map