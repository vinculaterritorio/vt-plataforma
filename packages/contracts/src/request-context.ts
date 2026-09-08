/**
 * RequestContext — ADR-026.
 * Requisitos: VT-IAM-RF-011, VT-UX-CTX-001, VT-SEC-API-001.
 *
 * Regla inviolable: `organizationId` NUNCA proviene del cliente. Se deriva de la
 * membresía activa en la sesión y se revalida contra la base de datos en cada
 * petición. Un `organizationId` enviado en el cuerpo o la query se ignora.
 */
export interface RequestContext {
  readonly requestId: string;
  readonly correlationId: string;
  readonly identityId: string;
  readonly membershipId: string;
  /** Discriminador de tenant. Derivado del servidor, jamás del cliente. */
  readonly organizationId: string;
  readonly ecosystemId?: string;
  readonly role: string;
  readonly scope: readonly string[];
  readonly displayName?: string;
  /** Session ID (vt_sid cookie) — H-010 RLS context lookup. */
  readonly sessionId?: string;
  /**
   * Capacidad de plataforma (C-16). NO es membership.role.
   * Lo resuelve el servidor contra `platform_admin`; jamás el cliente.
   */
  readonly platformAdmin?: boolean;
}

/** Marca a quién se atribuye la acción: persona o agente actuando por ella (DMR §32). */
export type Actor =
  | { kind: "person"; identityId: string }
  | { kind: "ai"; agentId: string; onBehalfOf: string };

export type PolicyAction =
  | "need.create" | "need.view" | "need.update"
  | "challenge.create" | "challenge.view"
  | "membership.manage" | "platform.admin";
