/**
 * Repositorio de administración de membresías — R-2 (OBJETIVO_SAAS).
 *
 * membership NO tiene RLS (0003 cubre need/challenge/audit_event): el
 * aislamiento por tenant aquí es CONTRACTUAL — TODA query de este archivo
 * lleva `organization_id = $org` con el organizationId del CONTEXTO ACTIVO
 * (ADR-026: jamás del cliente). Sin excepciones. El guard membership.manage
 * corta antes; este WHERE es la segunda barrera.
 *
 * Ciclo de vida (VT-IAM-RF-003, DDL 0001:52-53): active | suspended | revoked.
 * Revocar/reactivar = UPDATE de status; DELETE no existe en runtime (0005).
 *
 * PROPUESTA-ratificable (R-2, informe al dueño): la lista incluye
 * person.full_name (PII) visible SOLO para quien administra membresías de SU
 * propia organización — decisión de producto estándar SaaS, pendiente de
 * ratificación del dueño (no es P-05: no toca visibilidad ST ni admisibilidad).
 */
import type { Tx } from "@vt/auth";
import { isUuid } from "./membership.repository";

/** Fila wire de GET /admin/memberships (openapi.yaml AdminMembership). */
export interface AdminMembershipDto {
  membershipId: string;
  personId: string;
  fullName: string;
  role: string;
  status: string;
  validFrom: string;
}

interface AdminRow {
  id: string;
  person_id: string;
  full_name: string;
  vt_identity_id: string;
  role: string;
  status: string;
  valid_from: Date | string;
}

const rows = (r: unknown): AdminRow[] => {
  if (Array.isArray(r)) return r as AdminRow[];
  if (r && typeof r === 'object' && 'rows' in r) return (r as any).rows;
  return [];
};
const iso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : String(v));

const toDto = (r: AdminRow): AdminMembershipDto => ({
  membershipId: String(r.id),
  personId: String(r.person_id),
  fullName: String(r.full_name),
  role: String(r.role),
  status: String(r.status),
  validFrom: iso(r.valid_from),
});

/** TODAS las membresías (activas Y revocadas) de la organización del contexto. */
export async function listMembershipsOfOrg(
  tx: Tx,
  organizationId: string,
): Promise<AdminMembershipDto[]> {
  const res = await tx.query(
    `SELECT m.id, m.vt_identity_id, m.role, m.status, m.valid_from,
            p.id AS person_id, p.full_name
       FROM membership m
       JOIN vt_identity vi ON vi.id = m.vt_identity_id
       JOIN person p ON p.id = vi.person_id
      WHERE m.organization_id = $1
      ORDER BY p.full_name, m.valid_from, m.id`,
    [organizationId],
  );
  return rows(res).map(toDto);
}

export interface MembershipRecord {
  id: string;
  vtIdentityId: string;
  role: string;
  status: string;
}

/**
 * Membresía por id DENTRO de la organización del contexto. Una membresía de
 * otra org devuelve null → 404 indistinguible de inexistente (B3 §33).
 */
export async function findMembershipInOrg(
  tx: Tx,
  organizationId: string,
  membershipId: string,
): Promise<MembershipRecord | null> {
  if (!isUuid(membershipId)) return null;
  const res = await tx.query(
    `SELECT id, vt_identity_id, role, status
       FROM membership
      WHERE id = $1 AND organization_id = $2`,
    [membershipId, organizationId],
  );
  const r = rows(res)[0];
  return r
    ? { id: String(r.id), vtIdentityId: String(r.vt_identity_id), role: String(r.role), status: String(r.status) }
    : null;
}

/** Membresía existente (cualquier status) para el UNIQUE (identidad, org, rol). */
export async function findByIdentityOrgRole(
  tx: Tx,
  organizationId: string,
  vtIdentityId: string,
  role: string,
): Promise<MembershipRecord | null> {
  const res = await tx.query(
    `SELECT id, vt_identity_id, role, status
       FROM membership
      WHERE vt_identity_id = $1 AND organization_id = $2 AND role = $3`,
    [vtIdentityId, organizationId, role],
  );
  const r = rows(res)[0];
  return r
    ? { id: String(r.id), vtIdentityId: String(r.vt_identity_id), role: String(r.role), status: String(r.status) }
    : null;
}

/** ¿Existe la identidad canónica? (vt_identity sin RLS por diseño, 0003:20). */
export async function identityExists(tx: Tx, vtIdentityId: string): Promise<boolean> {
  if (!isUuid(vtIdentityId)) return false;
  const res = await tx.query(`SELECT 1 FROM vt_identity WHERE id = $1`, [vtIdentityId]);
  return rows(res).length > 0;
}

/** INSERT de membresía ACTIVA en la organización del contexto. */
export async function insertActiveMembership(
  tx: Tx,
  organizationId: string,
  vtIdentityId: string,
  role: string,
): Promise<string> {
  const res = await tx.query(
    `INSERT INTO membership (vt_identity_id, organization_id, role, status)
     VALUES ($1, $2, $3, 'active')
     RETURNING id`,
    [vtIdentityId, organizationId, role],
  );
  return String(rows(res)[0]!.id);
}

/**
 * Cambia el status (revoke/reactivate) SOLO si la membresía es de la org del
 * contexto — el WHERE con organization_id vuelve a aplicarse en la escritura.
 * Reactivar limpia valid_until (la vista active_membership exige vigencia);
 * valid_from original se conserva como historia del alta.
 */
export async function setMembershipStatus(
  tx: Tx,
  organizationId: string,
  membershipId: string,
  status: "active" | "revoked",
): Promise<boolean> {
  const res = await tx.query(
    `UPDATE membership
        SET status = $3,
            valid_until = CASE WHEN $3 = 'active' THEN NULL ELSE valid_until END
      WHERE id = $1 AND organization_id = $2
      RETURNING id`,
    [membershipId, organizationId, status],
  );
  return rows(res).length > 0;
}

/** Opción del selector de personas (openapi.yaml PersonOption). */
export interface PersonOptionDto {
  /** uuid de vt_identity — el valor que espera POST /admin/memberships. */
  vtIdentityId: string;
  fullName: string;
}

/**
 * PROPUESTA pendiente de ratificación del dueño (CB3-2, R-2): esto es un
 * DIRECTORIO GLOBAL de personas (cruza organizaciones) para poder dar de alta
 * a alguien que aún no es miembro. Expone SOLO full_name a administradores
 * (policy membership.manage). Alternativas si el dueño lo rechaza: buscar por
 * email exacto o flujo de invitación (R-3/T-10).
 */
/** El mismo WHERE para contar y para listar. Si se separan, el total miente. */
const DONDE_CASA =
  `FROM person p
     JOIN vt_identity vi ON vi.person_id = p.id
    WHERE p.deactivated_at IS NULL
      AND p.full_name ILIKE '%' || $1 || '%'`;

/** Cuántas casan EN TOTAL, que es lo que el tope de la página no dice. */
export async function contarPersons(tx: Tx, q: string): Promise<number> {
  // Escapa comodines de LIKE: la búsqueda es literal, no un patrón del cliente.
  const literal = q.replace(/[\\%_]/g, (c) => `\\${c}`);
  const res = await tx.query(`SELECT count(*)::int AS n ${DONDE_CASA}`, [literal]);
  const fila = rows(res as unknown[])[0] as { n?: number } | undefined;
  return Number(fila?.n ?? 0);
}

export async function searchPersons(
  tx: Tx,
  q: string,
  limite: number,
  desplazamiento: number,
): Promise<PersonOptionDto[]> {
  // Escapa comodines de LIKE: la búsqueda es literal, no un patrón del cliente.
  const literal = q.replace(/[\\%_]/g, (c) => `\\${c}`);
  const res = await tx.query(
    `SELECT vi.id AS vt_identity_id, p.full_name
       ${DONDE_CASA}
      ORDER BY p.full_name
      LIMIT $2 OFFSET $3`,
    [literal, limite, desplazamiento],
  );
  return rows(res as unknown[]).map((r) => ({
    vtIdentityId: String((r as unknown as { vt_identity_id: string }).vt_identity_id),
    fullName: String((r as unknown as { full_name: string }).full_name),
  }));
}
