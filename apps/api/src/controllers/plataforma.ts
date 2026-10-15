/**
 * Transacción de PLATAFORMA para rutas `@RequirePolicy("platform.admin")` —
 * #286 (H-71-07), sobre el mecanismo de #263 / ADR-077.
 *
 * ──────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Contexto (organización) y autoridad (puesto) son dos ejes (LEARN-003). Siete
 * rutas de plataforma —incidentes, taxonomía común, firma de indicador— pedían
 * los dos: llevaban la policy `platform.admin` y además `exigirContexto(req)`.
 * Quien administra la plataforma y no ha elegido organización recibía 403
 * `VT_CONTEXT_INVALID` en operaciones que no son de ninguna organización: las
 * tablas que tocan (`security_incident`, `capability_taxonomy`,
 * `indicator_definition`) no llevan `organization_id`. El inquilino no
 * decidía nada; sólo cerraba la puerta.
 *
 * Desde la migración 0079 (#300, decisión del dueño del 06-10-2026; interina desde el 02-10) esas tres
 * tablas SÍ llevan RLS, forzada, y su política es de AUTORIDAD, no de
 * inquilino: sólo se escriben —y los incidentes sólo se leen— si la
 * transacción declara el alcance de plataforma y la identidad figura en
 * `platform_admin`. Es decir: pasar por aquí dejó de ser una convención. Un
 * servicio de plataforma llamado fuera de `enPlataforma` lo rechaza la base
 * (`plataforma-segunda-barrera.test.ts`).
 *
 * ──────────────────────────────────────────────────────────── QUÉ HACE
 *
 * 1. Exige IDENTIDAD, no contexto (`domainCtx`: 401 si no hay sesión o si la
 *    identidad dejó de resolverse). La autoridad ya la comprobó `PolicyGuard`.
 * 2. Abre la transacción y declara el alcance de plataforma con
 *    `withPlatformContext`. No es un interruptor: las políticas que lo miran
 *    exigen además que la identidad figure en `platform_admin` con la persona
 *    habilitada, y eso lo comprueba la base (ADR-042: dos barreras).
 * 3. Entrega a `fn` el contexto de la sesión para que el servicio tome de ahí
 *    la identidad (`reported_by`, `signed_by`), nunca del cliente (ADR-026).
 *
 * ──────────────────────────────────────────────────────── QUÉ NO HACE
 *
 * No fija inquilino. Si la persona tiene además una organización activa, esa
 * organización NO entra en la transacción: una operación de plataforma no
 * puede depender de dónde estaba parada quien la hizo. Por lo mismo, lo que
 * corra aquí dentro no puede escribir tablas con RLS por organización
 * (`audit_event` entre ellas): sin inquilino el INSERT lo rechaza la política.
 * Las siete rutas que lo usan no auditan en `audit_event`; el día que alguna
 * deba hacerlo, tiene que decidir a qué organización pertenece ese evento
 * —como hace `platform-admin.controller.ts` con el alta de organización y la
 * asignación de membresía— y no resolverlo abriendo la política.
 */
import type { Request } from "express";
import type { RequestContext } from "@vt/contracts";
import { withPlatformContext, type Tx } from "@vt/auth";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos } from "./needs.controller";
import { domainCtx, requireCtx } from "./support";

export async function enPlataforma<T>(
  req: Request,
  fn: (tx: Tx, ctx: RequestContext) => Promise<T>,
): Promise<T> {
  // El orden importa: sin sesión es 401 antes que «no hay base» (503), y
  // `domainCtx` consulta la base, así que va después de comprobar que existe.
  requireCtx(req);
  exigirBaseDeDatos(req);
  const ctx = await domainCtx(req);
  return enTransaccion((tx) =>
    withPlatformContext(tx, String(ctx.identityId), (t) => fn(t, ctx)),
  );
}

/**
 * Corre `fn` con el alcance de PLATAFORMA dentro de una transacción que ya
 * existe, y lo RETIRA al terminar — #388, migración 0113.
 *
 * Desde la 0113 la base sólo deja dar de alta una organización, y cambiar su
 * nombre legal, su tipo o su región, con `vt_alcance_de_plataforma()`: el alta,
 * la importación y la edición de `/admin/organizations` escriben aquí dentro.
 * Lo demás de esas rutas (la bitácora, que va con el inquilino de la
 * organización) corre después, sin el alcance: no hereda una autoridad que no
 * necesita. `identityId` sale de la sesión (`domainCtx`), nunca del cliente
 * (ADR-026), y la base comprueba por su cuenta que administre la plataforma.
 */
export async function conAlcanceDePlataforma<T>(
  tx: Tx,
  identityId: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  const resultado = await withPlatformContext(tx, identityId, fn);
  await tx.query(
    "SELECT set_config('vt.alcance', '', true) AS _ctx_set, set_config('vt.identity_id', '', true) AS _id_set",
  );
  return resultado;
}
