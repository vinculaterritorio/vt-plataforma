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
  /**
   * Tipo de la organización del contexto (`organization.kind`): universidad,
   * empresa, estado u operador. Lo lee el servidor de la base en cada petición,
   * junto con el contexto; jamás viene del cliente (ADR-026). Ausente cuando no
   * hay organización en la sesión o cuando no se pudo resolver, y la ausencia
   * no autoriza nada: `need.create` exige que sea `empresa` (#333, I-4).
   */
  readonly organizationKind?: string;
  readonly ecosystemId?: string;
  readonly role: string;
  readonly scope: readonly string[];
  readonly displayName?: string;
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

/*
 * `membership.view` y `membership.manage` van por separado desde #342: leer
 * quiénes integran la organización no es administrarla. Administrar —también
 * `organization.manage`— es de quien administra la plataforma (L-196), no de
 * ningún rol de organización. Quién tiene cada una lo decide `PolicyGuard`.
 */
export type PolicyAction =
  | "need.create" | "need.view" | "need.update"
  | "challenge.create" | "challenge.view"
  | "membership.view" | "membership.manage" | "organization.manage"
  | "platform.admin";
