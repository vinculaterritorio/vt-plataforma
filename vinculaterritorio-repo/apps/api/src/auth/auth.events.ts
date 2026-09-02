/**
 * Bitácora de autenticación — tabla `auth_event` del DDL 0004.
 *
 * Va separada de audit_event porque audit_event exige organization_id NOT NULL y
 * vive bajo RLS por tenant; en el login todavía no hay organización.
 *
 * Privacidad (data/privacidad.md §2, L-049): aquí no entran correo, sub de Auth0,
 * token, IP ni user-agent. Sólo el identificador interno, la conexión y un código
 * estable. La comprobación no es una promesa: `auth.test.ts` la ejecuta.
 */

export interface AuthEvent {
  eventType:
    | "LoginStarted"
    | "LoginSucceeded"
    | "LoginFailed"
    | "IdentityLinked"
    | "LinkRequested"
    | "ContextSwitched"
    | "SessionRevoked";
  vtIdentityId?: string | null;
  connection?: string | null;
  outcomeCode?: string | null;
  correlationId?: string | null;
  occurredAt?: string;
}

const eventos: AuthEvent[] = [];

export function registrarAuthEvent(evento: AuthEvent): void {
  eventos.push({ ...evento, occurredAt: evento.occurredAt ?? new Date().toISOString() });
}

export function leerAuthEvents(): readonly AuthEvent[] {
  return eventos;
}

export function vaciarAuthEvents(): void {
  eventos.length = 0;
}
