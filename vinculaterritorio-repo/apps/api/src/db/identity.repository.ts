/**
 * Resolución identidad IdP → identidad canónica (T-03).
 *
 * La sesión BFF guarda como identityId el `sub` del IdP (deuda CB2-3: el
 * provisioning canónico con uuid en el wire es T-10). Aquí se resuelve ese sub
 * contra `authentication_identity` (DDL 0001) para obtener el uuid de
 * `vt_identity` que exigen los FKs de dominio (need.created_by,
 * audit_event.actor_identity) y el `full_name` de `person` para display.
 *
 * SEED FIXTURE (no es lógica S-002; prohibido merge por email, ADR-045):
 * el sub del mock OIDC "google-oauth2|123456" se divide en el primer '|'
 * → provider='google-oauth2', subject='123456'. Rodrigo/Carla: google-oauth2|rodrigo y |carla.
 *
 * Tablas de identidad: sin RLS (0003 les da SELECT a vt_app_runtime); la
 * resolución ocurre ANTES de existir contexto de tenant, por diseño.
 */
import { getPool } from "@vt/auth";

export interface ResolvedIdentity {
  /** uuid de vt_identity — el que entra a los FKs de dominio. */
  vtIdentityId: string;
  /** person.full_name — displayName del seed, no del id_token (CB2-4). */
  displayName: string;
}

function splitSub(sub: string): { provider: string; subject: string } {
  const i = sub.indexOf("|");
  return i > 0
    ? { provider: sub.slice(0, i), subject: sub.slice(i + 1) }
    : { provider: "mock-oidc", subject: sub };
}

export async function resolveIdentity(sub: string): Promise<ResolvedIdentity | null> {
  const { provider, subject } = splitSub(sub);
  const res = await getPool().query(
    `SELECT vi.id AS vt_identity_id, p.full_name
       FROM authentication_identity ai
       JOIN vt_identity vi ON vi.id = ai.vt_identity_id
       JOIN person p ON p.id = vi.person_id
      WHERE ai.provider = $1 AND ai.subject = $2`,
    [provider, subject],
  );
  const row = res.rows[0];
  if (!row) return null;
  return { vtIdentityId: String(row.vt_identity_id), displayName: String(row.full_name) };
}
