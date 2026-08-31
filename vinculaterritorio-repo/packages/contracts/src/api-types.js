"use strict";
/**
 * Tipos espejo del contrato OpenAPI VS-01 — specs/001-vs01/contracts/openapi.yaml.
 * Fuente de campos: DDL real (db/migrations/0002) vía data/modelo-logico.md. No inventar campos aquí:
 * si no está en el DDL o en el OpenAPI, no existe.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DomainError = exports.ErrorCodes = void 0;
/** Códigos estables del envelope de error (B3 §30-31). */
exports.ErrorCodes = {
    AUTH_REQUIRED: "VT_AUTH_REQUIRED",
    AUTH_FORBIDDEN: "VT_AUTH_FORBIDDEN",
    TENANT_ACCESS_DENIED: "VT_TENANT_ACCESS_DENIED",
    CONTEXT_INVALID: "VT_CONTEXT_INVALID",
    NEED_ALREADY_CONVERTED: "VT_NEED_ALREADY_CONVERTED",
    VALIDATION_FAILED: "VT_VALIDATION_FAILED",
    CONFLICT: "VT_CONFLICT",
    AI_PROVIDER_UNAVAILABLE: "VT_AI_PROVIDER_UNAVAILABLE",
    NOT_FOUND: "VT_NOT_FOUND",
};
/** Error de dominio: viaja al envelope sin stack ni SQL (B3 §32). */
class DomainError extends Error {
    constructor(code, message) {
        super(message);
        this.code = code;
        this.name = "DomainError";
    }
}
exports.DomainError = DomainError;
//# sourceMappingURL=api-types.js.map