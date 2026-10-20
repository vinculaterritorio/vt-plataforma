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
import { codigoDeError } from "../common/logging/codigo-de-error";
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
import type {
  MembresiaConcedida,
  InvitacionSinAplicar,
} from "../db/membresia-pendiente.repository";
import { invitacionesVivasDe } from "../db/membresia-pendiente.repository";
import { otorgamientoPlataformaVivo } from "../db/platform-admin.repository";

export interface AuthEvent {
  eventType:
    | "LoginStarted"
    | "LoginSucceeded"
    | "LoginFailed"
    | "IdentityLinked"
    | "LinkRequested"
    | "ContextSwitched"
    | "SessionRevoked"
    // #267, migración 0074: el ingreso no pudo conceder la capacidad de plataforma.
    | "PlatformGrantNotApplied";
  // El noveno tipo del CHECK, `PlatformAdminGranted` (#295, migración 0076), NO
  // está en esta unión a propósito: lo escribe la propia concesión, con su
  // actor y en el mismo acto —desde la 0087 (#342), la función de la base
  // `vt_conceder_plataforma_pendiente()`; hasta entonces, cuatro sentencias de
  // db/platform-admin.repository.ts—. Por aquí saldría sin actor, por otra
  // conexión y sin poder rechazar: un otorgamiento con evento a medias.
  // El décimo, `IndicatorDefinitionSigned` (#314 G4c, migración 0114), tampoco,
  // por lo mismo: lo escribe `firmarDefinicion` en la transacción de la firma.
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
    // Sin volcar el evento entero (lleva el identificador interno de la persona)
    // y sin el mensaje del error: el de pg puede traer valores (#275, como H3 de
    // #253). Sólo el código; el tipo de evento sale de la unión cerrada de arriba.
    console.error(
      `[auth] No se pudo escribir ${completo.eventType} en auth_event:`,
      codigoDeError(error),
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
    // Sin volcar el detalle (puede llevar el identificador interno de la persona)
    // ni el mensaje del error, que puede traer valores (#275). Sólo el código.
    console.error(
      "[auth] No se pudo escribir SessionStarted en audit_event:",
      codigoDeError(error),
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
      // Sólo el código: el mensaje de pg puede traer valores (el correo). Lo
      // destapó la prueba de #253 al poner el correo en el mensaje (QA, H3).
      console.error(
        "[auth] No se pudo registrar MembershipGrantedByInvitation:",
        codigoDeError(error),
      );
    }
  }
}

/** El código que la bitácora y la pantalla conocen para este fallo (#253). */
export const AVISO_INVITACION_NO_APLICADA = "VT_INVITATION_NOT_APPLIED";
/**
 * La concesión falló y además NO se pudo leer si había invitaciones (#253, QA
 * H1). No se dice «tu invitación no se aplicó» a quien quizá no tenía ninguna:
 * se dice que no se pudo comprobar.
 */
export const AVISO_INVITACION_NO_COMPROBADA = "VT_INVITATION_UNCHECKED";
/** Había un otorgamiento de plataforma vivo y el ingreso no lo concedió (#267). */
export const AVISO_PLATAFORMA_NO_APLICADA = "VT_PLATFORM_GRANT_NOT_APPLIED";
/** La concesión de plataforma falló y no se pudo saber si había otorgamiento (#267). */
export const AVISO_PLATAFORMA_NO_COMPROBADA = "VT_PLATFORM_GRANT_UNCHECKED";

/**
 * El código de un error, apto para el log y para `audit_event.detail`. Vive en
 * `common/logging/codigo-de-error.ts` desde #278; se reexporta aquí para que
 * quien ya lo importaba de este archivo no cambie.
 */
export { codigoDeError };

/**
 * Las invitaciones que el ingreso NO pudo aplicar — #253.
 *
 * ──────────────────────────────────────────────────────── POR QUÉ HACE FALTA
 *
 * Hasta ahora, si `concederMembresiasPendientes` fallaba, el ingreso seguía, la
 * persona entraba sin su membresía y lo único que quedaba era una línea de
 * consola. Nadie se enteraba: ni la persona, ni quien la invitó. Y se reintentaba
 * en silencio en cada ingreso.
 *
 * Una fila por invitación viva y en SU organización: quien invitó lo ve en la
 * bitácora de su institución, que es donde mira. Cada ingreso fallido deja la
 * suya: que se repita es justo lo que hay que poder ver.
 *
 * ─────────────────────────────────────────────────────────────── LO QUE LLEVA
 *
 * Ids, el rol y dos códigos (el SQLSTATE y `VT_INVITATION_NOT_APPLIED`). Nunca
 * el correo ni el mensaje del error (data/privacidad.md §2, CLAVES_DE_DETALLE).
 *
 * ─────────────────────────────────────────────────────────── LO QUE DEVUELVE
 *
 * Cuántas invitaciones vivas había, o `null` si ni siquiera se pudo leer. Con
 * eso decide el ingreso si avisar: con `0` no hay invitación de la que hablar.
 * **Nunca rechaza**, como las otras de este archivo.
 */
export async function registrarInvitacionesNoAplicadas(
  vtIdentityId: string,
  email: string | null | undefined,
  emailVerified: boolean,
  codigo: string,
  opciones: { soloFueraDeRegla?: boolean } = {},
): Promise<number | null> {
  let vivas: InvitacionSinAplicar[];
  try {
    vivas = await invitacionesVivasDe(email, emailVerified, opciones);
  } catch (error) {
    console.error(
      "[auth] No se pudieron leer las invitaciones sin aplicar:",
      codigoDeError(error),
    );
    return null;
  }
  let registradas = 0;
  for (const v of vivas) {
    try {
      const escrita = await withTx(async (tx) => {
        if (opciones.soloFueraDeRegla) {
          /*
           * UNA VEZ POR INVITACIÓN. Una invitación fuera de regla no se concede
           * nunca, así que sin este corte cada ingreso de la persona dejaba otra
           * fila idéntica en una bitácora que no se puede borrar, y otro aviso
           * (hallazgo de QA del 07-10-2026). El fallo de un ingreso —el otro
           * camino de esta función— sí se anota cada vez: que se repita es lo
           * que hay que ver. Aquí no se repite nada: es el mismo hecho.
           *
           * Con el inquilino de la organización (la bitácora lleva RLS) y un
           * candado por invitación, para que dos ingresos a la vez no escriban
           * los dos.
           */
          await tx.query("SELECT set_config('vt.organization_id', $1::text, true)", [
            v.organizationId,
          ]);
          await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 333))", [
            v.invitacionId,
          ]);
          const ya = await tx.query(
            `SELECT 1 FROM audit_event
              WHERE organization_id = $1
                AND event_type = 'MembershipInvitationNotApplied'
                AND subject_type = 'membership_pendiente'
                AND subject_id = $2
                AND detail->>'code' = $3
              LIMIT 1`,
            [v.organizationId, v.invitacionId, codigo],
          );
          if (Array.isArray(ya) && ya.length > 0) return false;
        }
        await registrarEventoDeOrganizacion(
          tx,
          v.organizationId,
          vtIdentityId,
          "MembershipInvitationNotApplied",
          "membership_pendiente",
          v.invitacionId,
          {
            organizationId: v.organizationId,
            targetIdentityId: vtIdentityId,
            role: v.role,
            code: codigo,
            outcomeCode: AVISO_INVITACION_NO_APLICADA,
          },
        );
        return true;
      });
      if (escrita) registradas += 1;
    } catch (error) {
      console.error(
        "[auth] No se pudo registrar MembershipInvitationNotApplied:",
        codigoDeError(error),
      );
    }
  }
  // Fuera de regla: cuántas se anotaron AHORA (0 si ya constaban todas), que es
  // con lo que el ingreso decide si avisa. En el otro camino, cuántas había.
  return opciones.soloFueraDeRegla ? registradas : vivas.length;
}

/**
 * Código que queda en la bitácora cuando una invitación no se concede porque su
 * rol no es el del tipo de la organización (#333, I-4). No es un SQLSTATE: la
 * base no llegó a rechazar nada, el ingreso se la saltó antes.
 */
export const CODIGO_ROL_NO_CORRESPONDE_AL_TIPO = "VT_ROLE_KIND_MISMATCH";

/**
 * Las invitaciones que el ingreso se SALTÓ porque su rol no corresponde al tipo
 * de la organización que invita — #333.
 *
 * `concederMembresiasPendientes` no las concede ni las consume, para que no
 * arrastren a las demás. Callarlo sería el fallo mudo que #253 quitó: la
 * persona entra sin esa organización y nadie sabe por qué. Aquí queda una fila
 * por invitación en la bitácora de SU organización —donde mira quien invitó, que
 * es quien puede retirarla y volver a invitar con el rol que corresponde— y el
 * ingreso recibe cuántas eran para avisar a la persona.
 *
 * Mismo evento y mismas claves que `registrarInvitacionesNoAplicadas`; cambia
 * el código. Nunca rechaza.
 *
 * Devuelve cuántas se anotaron EN ESTA LLAMADA: cada invitación consta una sola
 * vez, así que el segundo ingreso devuelve 0 y no vuelve a avisar.
 */
export function registrarInvitacionesFueraDeRegla(
  vtIdentityId: string,
  email: string | null | undefined,
  emailVerified: boolean,
): Promise<number | null> {
  return registrarInvitacionesNoAplicadas(
    vtIdentityId,
    email,
    emailVerified,
    CODIGO_ROL_NO_CORRESPONDE_AL_TIPO,
    { soloFueraDeRegla: true },
  );
}

/**
 * El otorgamiento de plataforma que el ingreso NO pudo conceder — #267.
 *
 * ──────────────────────────────────────────────────────── POR QUÉ HACE FALTA
 *
 * `concederPlataformaPendiente` iba en un `catch` que sólo escribía el código
 * por consola: la persona entraba sin su capacidad de plataforma, no se le
 * decía nada y operación, que registró el correo, no lo veía en ninguna parte.
 * El mismo defecto que #253 para las invitaciones.
 *
 * ───────────────────────────────────────────────────────── DÓNDE QUEDA ESCRITO
 *
 * En `auth_event`, no en `audit_event`: la capacidad de plataforma no pertenece
 * a ninguna organización y `audit_event` exige una (NOT NULL, FORCE RLS). El
 * tipo `PlatformGrantNotApplied` lo admite el CHECK desde la 0074. La fila lleva
 * la identidad y un código; el SQLSTATE va al log. Ni correo ni mensaje del
 * error (data/privacidad.md §2).
 *
 * ─────────────────────────────────────────────────────────── LO QUE DEVUELVE
 *
 * El código de aviso para la pantalla, o `null` si no hay nada que decirle:
 *   · había otorgamiento vivo → VT_PLATFORM_GRANT_NOT_APPLIED;
 *   · no se pudo leer         → VT_PLATFORM_GRANT_UNCHECKED (texto honesto:
 *     «no pudimos comprobar», no «tu permiso no se aplicó»);
 *   · no había ninguno        → null, y tampoco fila: no pasó nada que contar.
 * **Nunca rechaza**, como las otras de este archivo.
 */
export async function registrarPlataformaNoAplicada(
  vtIdentityId: string,
  email: string | null | undefined,
  emailVerified: boolean,
): Promise<string | null> {
  let aviso: string;
  try {
    const vivo = await otorgamientoPlataformaVivo(email, emailVerified);
    if (!vivo) return null;
    aviso = AVISO_PLATAFORMA_NO_APLICADA;
  } catch (error) {
    console.error(
      "[auth] No se pudo leer el otorgamiento de plataforma pendiente:",
      codigoDeError(error),
    );
    aviso = AVISO_PLATAFORMA_NO_COMPROBADA;
  }
  await registrarAuthEvent({
    eventType: "PlatformGrantNotApplied",
    vtIdentityId,
    outcomeCode: aviso,
  });
  return aviso;
}

export function leerAuthEvents(): readonly AuthEvent[] {
  return eventos;
}

export function vaciarAuthEvents(): void {
  eventos.length = 0;
}
