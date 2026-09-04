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

import { createHash, randomUUID } from "crypto";

/** Mismo hash que apps/api/src/auth/pkce.ts: vt_session guarda el sid hasheado. */
function hashSid(sid: string): string {
  return createHash("sha256").update(sid, "utf8").digest("hex");
}
import { getPool } from "./db";

export interface VTSession {
  /** uuid canónico de vt_identity (FK físico en la tabla session). */
  identityId: string;
  /** person.full_name, resuelto al leer — jamás persistido en session. */
  displayName: string;
  organizationId?: string | undefined; // Contextual, no canónico
  membershipId?: string | undefined;
  role?: string | undefined;
  createdAt: number;
  expiresAt: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface SessionRow {
  vt_identity_id: string;
  full_name: string;
  organization_id: string | null;
  membership_id: string | null;
  role: string | null;
  created_at: Date;
  expires_at: Date;
  deactivated_at: Date | null;
}

const toSession = (r: SessionRow): VTSession => ({
  identityId: String(r.vt_identity_id),
  displayName: String(r.full_name ?? ""),
  organizationId: r.organization_id ? String(r.organization_id) : undefined,
  membershipId: r.membership_id ? String(r.membership_id) : undefined,
  role: r.role ? String(r.role) : undefined,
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
   */
  async getSession(vt_sid: string): Promise<VTSession | undefined> {
    if (!UUID_RE.test(vt_sid)) return undefined; // cookie malformada ≠ error 500
    const res = await getPool().query(
      `SELECT s.vt_identity_id, s.organization_id, s.membership_id, s.role,
              s.created_at, s.expires_at, p.full_name, p.deactivated_at
         FROM session s
         JOIN vt_identity vi ON vi.id = s.vt_identity_id
         JOIN person p ON p.id = vi.person_id
        WHERE s.sid = $1`,
      [vt_sid],
    );
    const row = res.rows[0] as SessionRow | undefined;
    if (!row) return undefined;
    if (row.deactivated_at != null) {
      await getPool().query("DELETE FROM session WHERE sid = $1", [vt_sid]);
      return undefined;
    }
    if (new Date(row.expires_at).getTime() < Date.now()) {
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
   */
  async setContext(
    vt_sid: string,
    organizationId: string,
    membershipId: string,
    role: string,
  ): Promise<boolean> {
    if (!UUID_RE.test(vt_sid)) return false;
    const res = await getPool().query(
      `UPDATE session
          SET organization_id = $2, membership_id = $3, role = $4
        WHERE sid = $1 AND expires_at > now()
        RETURNING sid`,
      [vt_sid, organizationId, membershipId, role],
    );
    return res.rowCount === 1;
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
   *
   * Escribe en `vt_session`, que es la tabla que lee `RequestContextMiddleware`
   * a través de `sessionStore`. Antes escribía en `session`, y como el camino
   * que autentica nunca mira esa tabla, toda petición de las suites end-to-end
   * respondía 401: ocho suites en rojo por una sola causa, con síntomas que
   * apuntaban a límites de campo y a RLS en vez de al fixture.
   *
   * `vt_session` guarda el sid HASHEADO, así que aquí se hashea igual que en
   * apps/api/src/auth/pkce.ts: sha256 sobre utf8, en hexadecimal. Las dos
   * mitades no comparten módulo —packages/auth no puede importar de apps/api—,
   * y por eso hay un round-trip en apps/api/src/auth/fixture-session.test.ts
   * que falla si el hash deja de coincidir.
   *
   * `role` no se guarda: en `vt_session` sale del JOIN con membership. Un
   * fixture que pase `role` sin `membershipId` no tendrá rol, que es la misma
   * regla que aplica en producción.
   *
   * identityId DEBE ser un uuid de vt_identity existente (FK físico) — los
   * fixtures usan los del seed (…031/032/033). El UPSERT es por `sid_hash`:
   * re-ejecutar una suite con el mismo sid resetea la fila, incluido el
   * contexto a NULL si no viene, y revive una sesión revocada.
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
      `INSERT INTO vt_session
         (sid_hash, vt_identity_id, active_membership_id, organization_id,
          idle_expires_at, absolute_expires_at)
       VALUES ($1, $2, $3, $4,
               now() + make_interval(secs => $5),
               now() + make_interval(secs => $5))
       ON CONFLICT (sid_hash) DO UPDATE SET
         vt_identity_id       = EXCLUDED.vt_identity_id,
         active_membership_id = EXCLUDED.active_membership_id,
         organization_id      = EXCLUDED.organization_id,
         idle_expires_at      = EXCLUDED.idle_expires_at,
         absolute_expires_at  = EXCLUDED.absolute_expires_at,
         last_seen_at         = now(),
         revoked_at           = NULL,
         revoked_reason       = NULL`,
      [
        hashSid(vt_sid),
        session.identityId,
        session.membershipId ?? null,
        session.organizationId ?? null,
        ttlSeconds,
      ],
    );
  }
}
