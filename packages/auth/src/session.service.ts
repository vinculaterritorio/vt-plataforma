/**
 * SessionService — sesión BFF vt_sid DURABLE en PostgreSQL (R-4/T-10).
 * Tabla `session` (migración 0008_session_store): infraestructura de auth PRE-contexto,
 * sin RLS (patrón 0003:20, igual que las tablas de identidad).
 *
 * vt_sid es un UUID aleatorio que mapea a la fila server-side.
 * Cookie: Secure (HTTPS en prod), HttpOnly, SameSite=Lax (ADR-026).
 *
 * Minimización (CB-2): la tabla NO guarda email ni display_name. El
 * displayName se resuelve de person.full_name en cada lectura; ningún claim
 * del IdP se persiste. identityId es SIEMPRE el uuid canónico de vt_identity
 * (S-002/T-10 — cierra CB2-3; el FK lo garantiza físicamente).
 *
 * La sesión sobrevive reinicios del proceso; el Map in-memory murió.
 */

import { randomUUID } from "crypto";
import { getPool } from "./db";
import type { Tx } from "./db-context";

export interface VTSession {
  /** uuid canónico de vt_identity (FK físico en la tabla session). */
  identityId: string;
  /** person.full_name, resuelto al leer — jamás persistido en session. */
  displayName: string;
  organizationId?: string | undefined; // Contextual, no canónico
  membershipId?: string | undefined;
  role?: string | undefined;
  lastOrganizationId?: string | undefined; // B-04: último contexto usado
  createdAt: number;
  expiresAt: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Exact cookie name and complete opaque UUID; reject ambiguous duplicates. */
export function readSessionCookie(cookie: string | undefined): string | undefined {
  const values = (cookie ?? "").split(";").map((part) => part.trim())
    .filter((part) => part.startsWith("vt_sid="))
    .map((part) => part.slice("vt_sid=".length));
  return values.length === 1 && UUID_RE.test(values[0]!) ? values[0] : undefined;
}

interface SessionRow {
  vt_identity_id: string;
  full_name: string;
  organization_id: string | null;
  membership_id: string | null;
  role: string | null;
  created_at: Date;
  expires_at: Date;
  deactivated_at: Date | null;
  last_organization_id?: string | null; // B-04
}

const toSession = (r: SessionRow): VTSession => ({
  identityId: String(r.vt_identity_id),
  displayName: String(r.full_name ?? ""),
  organizationId: r.organization_id ? String(r.organization_id) : undefined,
  membershipId: r.membership_id ? String(r.membership_id) : undefined,
  role: r.role ? String(r.role) : undefined,
  lastOrganizationId: r.last_organization_id ? String(r.last_organization_id) : undefined, // B-04
  createdAt: new Date(r.created_at).getTime(),
  expiresAt: new Date(r.expires_at).getTime(),
});

export class SessionService {
  /**
   * Crea sesión nueva para una identidad canónica YA provisionada (S-002).
   * Retorna el vt_sid (cookie value).
   */
  async createSession(vtIdentityId: string, ttlSeconds: number = 3600): Promise<string> {
    const vt_sid = randomUUID();
    await getPool().query(
      `INSERT INTO session (sid, vt_identity_id, expires_at)
       VALUES ($1, $2, now() + make_interval(secs => $3))`,
      [vt_sid, vtIdentityId, ttlSeconds],
    );
    return vt_sid;
  }

  /**
   * Recupera sesión o undefined si no existe/expirada.
   * Expirada → se borra (perezoso) y se responde undefined.
   * B-04: incluye last_organization_id del último contexto usado por la identidad.
   */
  async getSession(vt_sid: string): Promise<VTSession | undefined> {
    if (!UUID_RE.test(vt_sid)) return undefined; // cookie malformada ≠ error 500
    const res = await getPool().query(
      `SELECT s.vt_identity_id,
              CASE WHEN s.membership_id IS NULL THEN s.organization_id
                   ELSE m.organization_id END AS organization_id,
              m.id AS membership_id, m.role,
              s.created_at, s.expires_at, p.full_name, p.deactivated_at,
              -- B-04: obtener último contexto usado de este usuario
              (SELECT last_organization_id FROM membership
                WHERE vt_identity_id = s.vt_identity_id
                  AND last_organization_id IS NOT NULL
                ORDER BY last_used_at DESC NULLS LAST
                LIMIT 1) AS last_organization_id
         FROM session s
         JOIN vt_identity vi ON vi.id = s.vt_identity_id
         JOIN person p ON p.id = vi.person_id
         LEFT JOIN active_membership m ON m.id = s.membership_id
                                      AND m.vt_identity_id = s.vt_identity_id
        WHERE s.sid = $1`,
      [vt_sid],
    );
    const row = res.rows[0] as SessionRow | undefined;
    if (!row) return undefined;
    if (row.deactivated_at != null) {
      await getPool().query("DELETE FROM session WHERE sid = $1", [vt_sid]);
      return undefined;
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      await getPool().query("DELETE FROM session WHERE sid = $1", [vt_sid]);
      return undefined;
    }
    // Traza de uso; sin efecto funcional (no renueva expiración).
    await getPool().query("UPDATE session SET last_seen_at = now() WHERE sid = $1", [vt_sid]);
    return toSession(row);
  }

  /**
   * Agrega contexto a sesión existente (cuando la persona activa un contexto).
   * ADR-026: organizationId nunca viaja del cliente como autoridad — el caller
   * (ContextController) lo deriva de active_membership server-side.
   * B-04: actualiza last_organization_id en membership para persistencia del contexto.
   */
  async setContext(
    vt_sid: string,
    organizationId: string,
    membershipId: string,
    role: string,
    tx?: Tx,
  ): Promise<boolean> {
    if (!UUID_RE.test(vt_sid)) return false;
    const sql = `UPDATE session s
          SET organization_id = m.organization_id, membership_id = m.id, role = m.role
         FROM membership m
        WHERE s.sid = $1 AND s.expires_at > now()
          AND m.id = $3 AND m.organization_id = $2 AND m.role = $4
          AND m.vt_identity_id = s.vt_identity_id
          AND m.status = 'active' AND m.valid_from <= now()
          AND (m.valid_until IS NULL OR m.valid_until > now())
        RETURNING s.sid`;
    const params = [vt_sid, organizationId, membershipId, role];

    // withTx (db.ts) entrega Tx.query → filas[]; Pool.query → QueryResult.rowCount.
    // Fail-closed: forma inesperada o ≠ 1 fila actualizada → false (403 en activate).
    let hit = 0;
    if (tx) {
      const rows = await tx.query(sql, params);
      hit = Array.isArray(rows) ? rows.length : 0;
    } else {
      const res = await getPool().query(sql, params);
      hit = res.rowCount ?? 0;
    }
    if (hit !== 1) return false;

    // B-04: persist last_organization_id y timestamp (migración 0012)
    // solo en la membresía activada.
    const updateLastOrgSql = `
      UPDATE membership
      SET last_organization_id = $2, last_used_at = now()
      WHERE id = $1
    `;
    if (tx) {
      await tx.query(updateLastOrgSql, [membershipId, organizationId]);
    } else {
      await getPool().query(updateLastOrgSql, [membershipId, organizationId]);
    }
    return true;
  }

  /**
   * Act-as de plataforma: org validada en servidor, sin inventar membership.role.
   * membership_id y role quedan NULL (ADR-026: organizationId no viene del cliente
   * como autoridad; el caller ya resolvió que la org existe y el actor es platform_admin).
   */
  async setActingOrganization(vt_sid: string, organizationId: string): Promise<boolean> {
    if (!UUID_RE.test(vt_sid) || !UUID_RE.test(organizationId)) return false;
    const res = await getPool().query(
      `UPDATE session
          SET organization_id = $2, membership_id = NULL, role = NULL
        WHERE sid = $1 AND expires_at > now()
        RETURNING sid`,
      [vt_sid, organizationId],
    );
    return res.rowCount === 1;
  }

  /** Invalida sesión (logout). */
  async destroySession(vt_sid: string): Promise<boolean> {
    if (!UUID_RE.test(vt_sid)) return false;
    const res = await getPool().query("DELETE FROM session WHERE sid = $1", [vt_sid]);
    return (res.rowCount ?? 0) > 0;
  }

  /**
   * SOLO tests/dev (CB2-5/CB3-4): registra una sesión pre-hecha con sid fijo.
   * identityId DEBE ser un uuid de vt_identity existente (FK física) — los
   * fixtures usan los del seed (…031/032/033). UPSERT: re-ejecutar una suite
   * con el mismo sid resetea la fila (incluido contexto → NULL si no viene).
   */
  async registerFixture(
    vt_sid: string,
    session: Partial<VTSession> & { identityId: string },
    ttlSeconds: number = 3600,
  ): Promise<void> {
    if (process.env.NODE_ENV === "production") {
      throw new Error("registerFixture no está disponible en producción.");
    }
    await getPool().query(
      `INSERT INTO session (sid, vt_identity_id, organization_id, membership_id, role, expires_at)
       VALUES ($1, $2, $3, $4, $5, now() + make_interval(secs => $6))
       ON CONFLICT (sid) DO UPDATE SET
         vt_identity_id  = EXCLUDED.vt_identity_id,
         organization_id = EXCLUDED.organization_id,
         membership_id   = EXCLUDED.membership_id,
         role            = EXCLUDED.role,
         expires_at      = EXCLUDED.expires_at,
         last_seen_at    = NULL`,
      [
        vt_sid,
        session.identityId,
        session.organizationId ?? null,
        session.membershipId ?? null,
        session.role ?? null,
        ttlSeconds,
      ],
    );
  }
}
