/**
 * Sustituir a quien ocupa un puesto — VT-M01-RF-009 (P0), VT-US-0014.
 *
 * VT-NFR-DAT-001 (P0), «evitar estados parciales inconsistentes en operaciones
 * críticas», se ve aquí mejor que en ninguna parte y por eso se cita aquí:
 * designar al sucesor y revocar al saliente son DOS escrituras que no pueden
 * quedar a medias. Y no es sólo esta operación: en todo el API la auditoría va
 * en la MISMA transacción que el cambio que audita, así que si la evidencia no
 * entra, el cambio tampoco.
 *
 * Todo ocurre en UNA transacción, y el orden importa: el sucesor queda puesto
 * antes de que al saliente se le quite nada. Si algo falla por el camino, no se
 * revoca a nadie —criterio 1, «designar sucesor antes de revocar»—.
 *
 * **Lo que aquí NO se toca, y es deliberado:** ninguna columna de autoría.
 * Medido sobre el esquema: de las 49 claves foráneas que apuntan a
 * `vt_identity`, ninguna es de asignación; todas son de autoría o de sujeto. La
 * responsabilidad vive en el ámbito, no en la fila. Por eso «reasignar los
 * procesos en curso» (criterio 2) y «conservar la atribución histórica»
 * (criterio 4) no se contradicen: se traspasa el puesto y no se reescribe quién
 * hizo qué.
 *
 * **De qué depende que el criterio 3 sea cierto.** «Pierde acceso de forma
 * inmediata» sólo vale porque `PostgresSessionStore.obtener` dejó de proyectar
 * el contexto de una membresía no vigente (06-09-2026). Antes de eso, revocar
 * aquí habría dejado al saliente operando con su cookie hasta 12 h. Si alguien
 * deshace aquel cambio, esta operación vuelve a mentir.
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import type { Tx } from "@vt/auth";
import { withTenantContext } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { retirarInvitacionesDelPuesto } from "../../db/membresia-pendiente.repository";
import { ES_UUID } from "../../common/uuid";
import { exigirMembresiaEnRegla } from "../../common/rol-y-tipo";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

const validacion: (mensaje: string) => never = (mensaje) => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};
const noEncontrado: (mensaje: string) => never = (mensaje) => {
  throw new DomainError(ErrorCodes.NOT_FOUND, `${mensaje} no existe.`);
};
const conflicto: (mensaje: string) => never = (mensaje) => {
  throw new DomainError(ErrorCodes.CONFLICT, mensaje);
};

export interface SustitucionInput {
  successorIdentityId?: string;
  reason?: string;
}

export interface Sustitucion {
  substitution: Row;
  outgoing: Row;
  successor: Row;
  grantsTransferred: number;
}

/**
 * Ámbitos que sabemos atar a una organización. `global` y `ecosystem` son más
 * anchos que el puesto y no se tocan —quitarlos sería quitar algo que no se está
 * sustituyendo—; `object` no se puede resolver a una organización desde aquí, y
 * por eso la operación se NIEGA si el saliente tiene alguno: prometer
 * «denegación en cada ámbito que tenía» sin poder comprobarlo sería mentir.
 * ADR-027, denegar por defecto.
 */
const AMBITOS_DEL_PUESTO = ["organization", "unit", "project"] as const;

export const sustituirOperador = async (
  tx: Tx,
  ctx: RequestContext,
  membershipId: string,
  input: SustitucionInput,
): Promise<Sustitucion> =>
  withTenantContext(tx, ctx, async (t) => {
    const reason = String(input.reason ?? "").trim();
    if (!reason) {
      validacion("La sustitución necesita un motivo escrito: queda en el registro.");
    }
    const successorIdentityId = String(input.successorIdentityId ?? "").trim();
    if (!successorIdentityId) validacion("Designa a quien sucede antes de sustituir.");

    // 1 · El saliente. `membership` se LEE sin RLS —es el plano de identidad, ADR-076—,
    // así que la organización se comprueba aquí y a mano.
    const saliente = rows(
      await t.query(
        `SELECT id, vt_identity_id, organization_id, role, status
           FROM membership WHERE id = $1`,
        [membershipId],
      ),
    )[0];
    if (!saliente || saliente.organization_id !== ctx.organizationId) {
      noEncontrado("Esa membresía");
    }
    if (saliente!.status !== "active") {
      conflicto("Sólo se sustituye un puesto que alguien ocupa: esa membresía no está activa.");
    }
    if (saliente!.vt_identity_id === successorIdentityId) {
      conflicto("El sucesor no puede ser la misma persona a la que sustituye.");
    }
    // #333 (I-4): el sucesor hereda el ROL del saliente. Si ese rol no es el del
    // tipo de la organización —una membresía anterior a la regla—, traspasarlo
    // sería crear hoy otra membresía fuera de regla, y la base lo rechaza
    // (disparador de la 0085). Se dice antes de tocar nada, con qué hacer.
    await exigirMembresiaEnRegla(
      t,
      String(saliente!.organization_id),
      String(saliente!.role),
      "traspasar",
    );

    // 2 · La identidad del sucesor tiene que existir de verdad. Una que no es un
    // uuid no puede existir: el mismo 404, y no el 500 del 22P02 (H-71-09, #284).
    if (!ES_UUID.test(successorIdentityId)) noEncontrado("Esa persona");
    const identidad = rows(
      await t.query(`SELECT id FROM vt_identity WHERE id = $1`, [successorIdentityId]),
    )[0];
    if (!identidad) noEncontrado("Esa persona");

    // 3 · Los ámbitos que no sabemos resolver paran la operación ENTERA, antes
    // de tocar nada. Ver AMBITOS_DEL_PUESTO.
    const opacos = rows(
      await t.query(
        `SELECT count(*)::int AS n FROM role_grant
          WHERE vt_identity_id = $1 AND status = 'active' AND scope_type = 'object'`,
        [saliente!.vt_identity_id],
      ),
    )[0];
    if (Number(opacos?.n ?? 0) > 0) {
      conflicto(
        `No se puede sustituir sin dejar cabos: esta persona tiene ${opacos!.n} permiso(s) ` +
          "concedidos sobre objetos concretos, y desde aquí no se puede saber si son de esta " +
          "organización. Revísalos primero.",
      );
    }

    // 4 · EL SUCESOR, PUESTO. Antes de quitarle nada a nadie.
    const yaTenia = rows(
      await t.query(
        `SELECT id, status FROM membership
          WHERE vt_identity_id = $1 AND organization_id = $2 AND role = $3`,
        [successorIdentityId, saliente!.organization_id, saliente!.role],
      ),
    )[0];

    const sucesor = yaTenia
      ? rows(
          await t.query(
            `UPDATE membership SET status = 'active', valid_until = NULL
              WHERE id = $1
             RETURNING id, vt_identity_id, organization_id, role, status`,
            [yaTenia.id],
          ),
        )[0]!
      : rows(
          await t.query(
            `INSERT INTO membership (vt_identity_id, organization_id, role, status)
             VALUES ($1, $2, $3, 'active')
             RETURNING id, vt_identity_id, organization_id, role, status`,
            [successorIdentityId, saliente!.organization_id, saliente!.role],
          ),
        )[0]!;

    // 5 · Los permisos del puesto cambian de manos. Se crean los del sucesor y
    // DESPUÉS se revocan los del saliente, por el mismo motivo que el orden de
    // arriba. Hoy `role_grant` está vacía y esto no mueve nada; el día que se
    // use, mueve lo correcto.
    const transferidos = rows(
      await t.query(
        `WITH del_puesto AS (
           SELECT g.id, g.role, g.scope_type, g.scope_id, g.effect
             FROM role_grant g
            WHERE g.vt_identity_id = $1
              AND g.status = 'active'
              AND g.scope_type = ANY($3::text[])
              AND (
                    (g.scope_type = 'organization' AND g.scope_id = $2)
                 OR (g.scope_type = 'unit'    AND g.scope_id IN (SELECT id FROM unit    WHERE organization_id = $2))
                 OR (g.scope_type = 'project' AND g.scope_id IN (SELECT id FROM project WHERE organization_id = $2))
              )
         ), puestos AS (
           INSERT INTO role_grant (vt_identity_id, role, scope_type, scope_id, effect, granted_by, reason)
           SELECT $4, role, scope_type, scope_id, effect, $5, $6 FROM del_puesto
           ON CONFLICT (vt_identity_id, role, scope_type, scope_id, effect) DO NOTHING
           RETURNING id
         ), quitados AS (
           UPDATE role_grant SET status = 'revoked'
            WHERE id IN (SELECT id FROM del_puesto)
           RETURNING id
         )
         SELECT (SELECT count(*) FROM quitados)::int AS n`,
        [
          saliente!.vt_identity_id,
          saliente!.organization_id,
          AMBITOS_DEL_PUESTO,
          successorIdentityId,
          ctx.identityId,
          reason,
        ],
      ),
    )[0];

    // 6 · El acto, con su motivo y sus dos membresías. Las claves foráneas
    // compuestas comprueban aquí que las dos son del mismo puesto.
    const sustitucion = rows(
      await t.query(
        `INSERT INTO membership_substitution
           (organization_id, outgoing_membership_id, successor_membership_id, role, reason, performed_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, organization_id, outgoing_membership_id, successor_membership_id,
                   role, reason, performed_by, performed_at`,
        [
          saliente!.organization_id,
          saliente!.id,
          sucesor.id,
          saliente!.role,
          reason,
          ctx.identityId,
        ],
      ),
    )[0]!;

    // 7 · Y AHORA el saliente. La sesión viva deja de dar su contexto en la
    // siguiente petición, porque el almacén sólo proyecta membresías vigentes.
    const revocado = rows(
      await t.query(
        `UPDATE membership SET status = 'revoked', valid_until = now()
          WHERE id = $1
         RETURNING id, vt_identity_id, organization_id, role, status`,
        [saliente!.id],
      ),
    )[0]!;

    // El saliente queda revocado, así que una invitación viva a su puesto lo
    // devolvería en su siguiente ingreso. Ver `retirarInvitacionesDelPuesto`.
    for (const invitacionId of await retirarInvitacionesDelPuesto(t, String(saliente!.id))) {
      await registrarEvento(t, ctx, {
        eventType: "MembershipInvitationWithdrawn",
        subjectType: "membership_pendiente",
        subjectId: invitacionId,
        detail: { organizationId: String(saliente!.organization_id) },
      });
    }

    await registrarEvento(t, ctx, {
      eventType: "MembershipSubstituted",
      subjectType: "membership",
      subjectId: String(saliente!.id),
      // Sólo identificadores: el motivo es texto de una persona y vive en la
      // tabla, no en la bitácora (data/privacidad.md §2).
      detail: {
        substitutionId: String(sustitucion.id),
        successorMembershipId: String(sucesor.id),
        grantsTransferred: Number(transferidos?.n ?? 0),
      },
    });

    return {
      substitution: sustitucion,
      outgoing: revocado,
      successor: sucesor,
      grantsTransferred: Number(transferidos?.n ?? 0),
    };
  });

/** El historial de traspasos de la organización activa, del más reciente atrás. */
export const listarSustituciones = async (tx: Tx, ctx: RequestContext): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT s.id, s.role, s.reason, s.performed_at,
                s.outgoing_membership_id, s.successor_membership_id,
                s.performed_by
           FROM membership_substitution s
          ORDER BY s.performed_at DESC`,
        [],
      ),
    ),
  );
