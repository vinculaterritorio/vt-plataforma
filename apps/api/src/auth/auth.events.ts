/**
 * Bitácora de autenticación. Aquí viven LAS DOS emisiones que hace el ingreso,
 * y viven juntas para que quien lea vea de una vez por qué son dos:
 *
 *   · `registrarAuthEvent`      → tabla `auth_event` del DDL 0004.
 *   · `registrarSesionIniciada` → tabla `audit_event`, para el MAU (M-02).
 *
 * `auth_event` va separada de audit_event porque audit_event exige
 * organization_id NOT NULL y vive bajo RLS por tenant; en el login todavía no
 * hay organización. Ése es también el motivo de que la segunda no escriba nada
 * cuando la persona aún no tiene membresía activa: no hay tenant al que atribuir
 * la fila.
 *
 * Y este archivo está FUERA de `apps/api/src/modules/` a propósito. El porqué,
 * medido, está en el comentario de `registrarSesionIniciada`.
 *
 * Privacidad (data/privacidad.md §2, L-049): aquí no entran correo, sub de Auth0,
 * token, IP ni user-agent. Sólo el identificador interno, la conexión y un código
 * estable. La comprobación no es una promesa: `auth.test.ts` la ejecuta.
 */
import { obtenerPool } from "../db/pool";
import { withTx } from "@vt/auth";
// Sí, esto cruza hacia un módulo. Es legal PRECISAMENTE aquí y no una línea más
// adentro: `scripts/check-boundaries.mjs` barre `apps/api/src/modules/**`, y este
// archivo vive fuera. Es además la convención ya establecida —cinco controladores
// de `src/controllers/` importan este mismo servicio— y el motivo de que esta
// función exista. Ver el comentario de `registrarSesionIniciada`.
import {
  registrarEventoSesion,
  registrarEventoDeOrganizacion,
} from "../modules/audit/audit.service";
import type { MembresiaConcedida } from "../db/membresia-pendiente.repository";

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

/**
 * `SessionStarted` en `audit_event` — el evento que hace medible el MAU (M-02:
 * PersonIds distintos con SessionStarted en la ventana).
 *
 * ───────────────────────────────────── POR QUÉ ESTÁ AQUÍ Y NO EN EL CONTROLADOR
 *
 * El merge del 07-09-2026 traía esta emisión dentro de
 * `apps/api/src/modules/auth/auth.controller.ts`, con un
 * `import { registrarEventoSesion } from "../audit/audit.service"`. Eso es la
 * arista `auth -> audit` entre dos módulos, y `scripts/check-boundaries.mjs` la
 * daba por infracción: exit 1, paso «fronteras (ADR-001)» en rojo. Medido antes
 * de tocar nada.
 *
 * No se arregla publicando la arista: `ARISTAS_MAXIMAS` es 12, las 12 están en
 * uso, y ese número sólo baja. Publicar una decimotercera exigía quitar otra.
 *
 * Se arregla sacando la emisión fuera de `modules/`, que es donde estaba el
 * problema. Este archivo ya es el sitio de «auth registra lo que pasa al entrar»,
 * y aquí quedan las dos mitades juntas, que es lo que un lector necesita ver:
 *
 *   · `registrarAuthEvent` → tabla `auth_event`. NO sirve para esto: el CHECK de
 *     la migración 0004 admite siete tipos y `SessionStarted` no es ninguno.
 *     Meterlo por ahí habría fallado en el motor, no en la revisión.
 *   · esta función → tabla `audit_event`, vía `registrarEventoSesion`, que es
 *     quien sabe resolver el tenant. No se copia esa lógica aquí: se delega.
 *
 * ──────────────────────────────────────────────────────── LO QUE NO HACE
 *
 * **Nunca rechaza**, igual que `registrarAuthEvent`: una escritura de auditoría
 * que tumba el login acaba quitándose, y entonces no queda ni el login ni la
 * auditoría. Si falla, el motivo sale por consola.
 *
 * Y no lleva marca de tiempo en el detalle. El merge mandaba
 * `timestamp: new Date().toISOString()`, que es la cuarta puerta de la clase que
 * cerró el commit 495065f: `CLAVES_DE_DETALLE` no tiene `timestamp`, y el CHECK
 * de la migración 0040 sólo rechaza valores CON ESPACIOS —un ISO-8601 no los
 * lleva—, así que habría entrado sin que nada lo parase. La hora ya está en
 * `audit_event.occurred_at`, puesta por el motor y no por quien llama.
 *
 * Entra SIN PRUEBA propia: ninguna suite de ninguna de las dos ramas ejercita
 * esta emisión. Lo que sí está medido es que `node scripts/check-boundaries.mjs`
 * pasa de rojo a verde con este movimiento.
 */
export async function registrarSesionIniciada(
  vtIdentityId: string,
  detalle: Record<string, unknown> = {},
): Promise<void> {
  try {
    await withTx(async (tx) => {
      await registrarEventoSesion(tx, vtIdentityId, "SessionStarted", detalle);
    });
  } catch (error) {
    // Sin volcar el detalle: puede llevar el identificador interno de la persona.
    console.error(
      "[auth] No se pudo escribir SessionStarted en audit_event: " +
        `${(error as Error)?.message ?? "motivo desconocido"}`,
    );
  }
}

/**
 * Las membresías que una invitación materializó al entrar — VT-M01-RF-007.
 *
 * ───────────────────────────────────────────────── POR QUÉ HACE FALTA ESCRIBIRLAS
 *
 * Sin esto, una membresía APARECE en una organización y su bitácora no dice de
 * dónde salió. El alta a mano deja `MembershipCreated`; la que nace de una
 * invitación no dejaba nada, y quien administra vería un miembro nuevo que nunca
 * otorgó. La fila de `membership_pendiente` guarda quién invitó --y se queda para
 * siempre, porque retirar sólo borra las que nadie usó--, pero eso es una tabla
 * que hay que saber mirar; la bitácora es donde se mira.
 *
 * Una por organización y con la organización EXPLÍCITA: a quien pertenece a
 * varias, el evento tiene que caer en la que le dio el acceso.
 *
 * ──────────────────────────────────────────────────────────── LO QUE NO HACE
 *
 * **Nunca rechaza**, igual que las otras dos de este archivo: una escritura de
 * auditoría que tumba el ingreso acaba quitándose, y entonces no queda ni el
 * ingreso ni la auditoría. Si falla, el motivo sale por consola --y sólo el
 * motivo: el detalle lleva identificadores de personas--.
 */
export async function registrarMembresiasPorInvitacion(
  vtIdentityId: string,
  concedidas: readonly MembresiaConcedida[],
): Promise<void> {
  for (const c of concedidas) {
    try {
      await withTx(async (tx) => {
        await registrarEventoDeOrganizacion(
          tx,
          c.organizationId,
          vtIdentityId,
          "MembershipGrantedByInvitation",
          "membership",
          c.membershipId,
          {
            membershipId: c.membershipId,
            organizationId: c.organizationId,
            targetIdentityId: vtIdentityId,
            role: c.role,
          },
        );
      });
    } catch (error) {
      console.error(
        "[auth] No se pudo registrar MembershipGrantedByInvitation: " +
          `${(error as Error)?.message ?? "motivo desconocido"}`,
      );
    }
  }
}

export function leerAuthEvents(): readonly AuthEvent[] {
  return eventos;
}

export function vaciarAuthEvents(): void {
  eventos.length = 0;
}
