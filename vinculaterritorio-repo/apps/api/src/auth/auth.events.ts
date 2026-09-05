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
import { obtenerPool } from "../db/pool";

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

/**
 * Registra el evento en memoria Y en `auth_event`.
 *
 * La tabla existe desde la migración 0004 —con su CHECK de los siete tipos, su
 * índice por identidad y `INSERT, SELECT` concedidos a `vt_app_runtime`— y tenía
 * CERO filas: esta función sólo empujaba al array, así que cada reinicio se
 * llevaba por delante quién entró, quién falló al entrar y quién cambió de
 * contexto. Estaba en el documento de estado como punto 4 —deuda T-06/B-09—.
 *
 * Devuelve una promesa para que las pruebas puedan esperarla, y **nunca
 * rechaza**: quien la llama la sigue tratando como `void`. Un registro de
 * auditoría que tumba la operación que audita se acaba quitando, y entonces no
 * queda ni la operación ni la auditoría. Si la escritura falla, el evento sigue
 * en memoria y el motivo sale por consola: silencio no, pero caída tampoco.
 *
 * Sin base de datos —`obtenerPool()` devuelve null— se comporta como antes: es
 * lo que permite levantar la API con los almacenes en memoria.
 */
export async function registrarAuthEvent(evento: AuthEvent): Promise<void> {
  const completo = { ...evento, occurredAt: evento.occurredAt ?? new Date().toISOString() };
  eventos.push(completo);

  const pool = obtenerPool();
  if (!pool) return;

  try {
    await pool.query(
      `INSERT INTO auth_event
         (event_type, vt_identity_id, connection, outcome_code, correlation_id, occurred_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        completo.eventType,
        completo.vtIdentityId ?? null,
        completo.connection ?? null,
        completo.outcomeCode ?? null,
        completo.correlationId ?? null,
        completo.occurredAt,
      ],
    );
  } catch (error) {
    // Sin volcar el evento entero: lleva el identificador interno de la persona.
    console.error(
      `[auth] No se pudo escribir ${completo.eventType} en auth_event: ` +
        `${(error as Error)?.message ?? "motivo desconocido"}`,
    );
  }
}

export function leerAuthEvents(): readonly AuthEvent[] {
  return eventos;
}

export function vaciarAuthEvents(): void {
  eventos.length = 0;
}
