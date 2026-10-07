/**
 * Membresías desde PG — T-03. Contrato: openapi.yaml ContextOption.
 *
 * Lee la vista `active_membership` (DDL 0001:60-64): solo membresías
 * status='active' y vigentes. Una membresía revocada, suspendida, vencida o
 * ajena simplemente NO aparece → activate responde 403 VT_CONTEXT_INVALID sin
 * distinguir revocada de inexistente (política B3 §33).
 */
import { withIdentityContext, withTx } from "@vt/auth";

/** ContextOption del contrato (openapi.yaml) — tipo de wire, vive aquí (no en mocks). */
export interface ContextOptionDto {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  /**
   * `organization.kind` (#333). Lo resuelve el servidor por JOIN; la web lo usa
   * para no ofrecer «Registrar necesidad» fuera de una empresa ni un rol que no
   * corresponde al tipo. Es información para la interfaz: quien decide es el
   * guard, con el tipo que lee él mismo de la sesión.
   */
  organizationKind: string;
  role: string;
  ecosystemId: string | null;
  ecosystemName: string | null;
}

export interface ActiveMembership {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  organizationKind: string;
  role: string;
  ecosystemId: string | null;
}

interface MembershipRow {
  id: string;
  organization_id: string;
  legal_name: string;
  kind: string;
  role: string;
  ecosystem_id: string | null;
}

const toMembership = (r: MembershipRow): ActiveMembership => ({
  membershipId: String(r.id),
  organizationId: String(r.organization_id),
  organizationName: String(r.legal_name),
  organizationKind: String(r.kind),
  role: String(r.role),
  ecosystemId: r.ecosystem_id ? String(r.ecosystem_id) : null,
});

/**
 * ContextOption wire (openapi.yaml). Cero datos en duro: ecosystemId viene
 * de organization.ecosystem_id (PG); ecosystemName es null hasta que exista
 * la entidad ecosystem (brecha B-01) — no se fabrica en código.
 */
export function toContextOption(m: ActiveMembership): ContextOptionDto {
  return {
    membershipId: m.membershipId,
    organizationId: m.organizationId,
    organizationName: m.organizationName,
    organizationKind: m.organizationKind,
    role: m.role,
    ecosystemId: m.ecosystemId,
    ecosystemName: null,
  };
}

/**
 * Las dos lecturas de aquí son del plano de identidad y ocurren SIN inquilino
 * (sesión, `GET /session`). Desde la 0075 (#263, ADR-077) `membership` sólo
 * deja ver, sin inquilino, las filas de la identidad fijada en
 * `vt.identity_id`, así que cada una corre en su transacción con ese GUC.
 *
 * `vtIdentityId` es la identidad de la SESIÓN: los llamadores
 * (`support.ts`, `auth.controller.ts`) la sacan de `ctx`, que arma el servidor.
 * Pasarle la de otra persona sería leer sus membresías; por eso esta función
 * no se expone a ninguna ruta que reciba una identidad del cliente.
 */
async function comoLaIdentidad<T>(vtIdentityId: string, sql: string, params: unknown[]): Promise<T[]> {
  return withTx((tx) =>
    withIdentityContext(tx, vtIdentityId, async (t) => (await t.query(sql, params)) as T[]),
  );
}

/** Todas las membresías ACTIVAS y vigentes de la identidad (vista active_membership). */
export async function listActiveMemberships(vtIdentityId: string): Promise<ActiveMembership[]> {
  if (!isUuid(vtIdentityId)) return [];
  const filas = await comoLaIdentidad<MembershipRow>(
    vtIdentityId,
    `SELECT m.id, m.organization_id, m.role, o.legal_name, o.kind, o.ecosystem_id
       FROM membership m
       JOIN organization o ON o.id = m.organization_id
      WHERE m.vt_identity_id = $1
        AND m.status = 'active'
        AND m.valid_from <= now()
        AND (m.valid_until IS NULL OR m.valid_until > now())
      ORDER BY m.valid_from, m.id`,
    [vtIdentityId],
  );
  return filas.map(toMembership);
}

/**
 * Membresía activa concreta de la identidad. `null` cubre por igual:
 * inexistente · ajena · revocada/suspendida/vencida (excluidas por el filtro).
 */
export async function findActiveMembership(
  vtIdentityId: string,
  membershipId: string,
): Promise<ActiveMembership | null> {
  if (!isUuid(membershipId) || !isUuid(vtIdentityId)) return null; // evita error de cast en PG
  const filas = await comoLaIdentidad<MembershipRow>(
    vtIdentityId,
    `SELECT m.id, m.organization_id, m.role, o.legal_name, o.kind, o.ecosystem_id
       FROM membership m
       JOIN organization o ON o.id = m.organization_id
      WHERE m.vt_identity_id = $1
        AND m.id = $2
        AND m.status = 'active'
        AND m.valid_from <= now()
        AND (m.valid_until IS NULL OR m.valid_until > now())`,
    [vtIdentityId, membershipId],
  );
  const row = filas[0];
  return row ? toMembership(row) : null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Un id malformado no puede existir: se trata como inexistente (B3 §33). */
export function isUuid(v: string): boolean {
  return UUID_RE.test(v);
}
