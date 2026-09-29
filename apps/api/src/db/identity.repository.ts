/**
 * Resolución identidad IdP → identidad canónica (T-03 + T-10 / S-002).
 *
 * La sesión BFF guarda identityId = uuid de vt_identity (tabla session, 0008).
 * El `sub` del IdP se resuelve aquí contra authentication_identity (o por uuid).
 *
 * splitSub:
 *  - `provider|subject` (mock `google-oauth2|123456`) → esas partes
 *  - sub sin pipe (Google real) → provider=`google` (comentario DDL 0001:29)
 *
 * JIT (AUTH_ALLOW_JIT_PROVISIONING, default true fuera de production):
 *  primer login crea person + vt_identity + authentication_identity en UNA
 *  transacción. UNIQUE (provider, subject). Cero merge por email (ADR-045).
 *  Sin membresía: eso es R-2 (un gestor asigna organización).
 *
 * Tablas de identidad: sin RLS; la resolución ocurre ANTES de tenant.
 */
import { getPool } from "@vt/auth";
import { nombreVisibleSeguro } from "../common/sanitize";

export interface ResolvedIdentity {
  /** uuid de vt_identity — el que entra a los FKs de dominio. */
  vtIdentityId: string;
  /** person.full_name — no el claim name del id_token si ya hay fila (CB2-4). */
  displayName: string;
  personId: string;
  deactivated: boolean;
}

export interface IdTokenClaims {
  email?: string;
  name?: string;
  emailVerified?: boolean;
}

export function splitSub(sub: string): { provider: string; subject: string } {
  const i = sub.indexOf("|");
  return i > 0
    ? { provider: sub.slice(0, i), subject: sub.slice(i + 1) }
    : { provider: "google", subject: sub };
}

/*
 * Ya no se implementa aquí: había OTRA lectura del mismo interruptor en
 * `auth/oidc.config.ts` que no decía lo mismo --con `=1` una decía sí y la otra
 * no--. El porqué completo está en `auth/jit.ts`.
 *
 * Se re-exporta porque es de aquí de donde la importan sus consumidores, y
 * moverles el import no arreglaba nada: lo que estaba roto era tener dos.
 */
export { isJitProvisioningEnabled } from "../auth/jit";
import { isJitProvisioningEnabled } from "../auth/jit";

export async function resolveIdentity(subOrVtId: string): Promise<ResolvedIdentity | null> {
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (UUID_RE.test(subOrVtId)) {
    const byId = await getPool().query(
      `SELECT vi.id AS vt_identity_id, p.id AS person_id, p.full_name, p.deactivated_at
         FROM vt_identity vi
         JOIN person p ON p.id = vi.person_id
        WHERE vi.id = $1`,
      [subOrVtId],
    );
    const row = byId.rows[0];
    if (!row) return null;
    return {
      vtIdentityId: String(row.vt_identity_id),
      displayName: String(row.full_name),
      personId: String(row.person_id),
      deactivated: row.deactivated_at != null,
    };
  }
  const { provider, subject } = splitSub(subOrVtId);
  const res = await getPool().query(
    `SELECT vi.id AS vt_identity_id, p.id AS person_id, p.full_name, p.deactivated_at
       FROM authentication_identity ai
       JOIN vt_identity vi ON vi.id = ai.vt_identity_id
       JOIN person p ON p.id = vi.person_id
      WHERE ai.provider = $1 AND ai.subject = $2`,
    [provider, subject],
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    vtIdentityId: String(row.vt_identity_id),
    displayName: String(row.full_name),
    personId: String(row.person_id),
    deactivated: row.deactivated_at != null,
  };
}

/**
 * Lookup; si no hay fila y JIT está activo, provisiona. Null = no hay fila y
 * no se puede crear (JIT apagado). Nunca busca por email.
 */
export async function resolveOrProvisionIdentity(
  sub: string,
  claims: IdTokenClaims = {},
): Promise<ResolvedIdentity | null> {
  const existing = await resolveIdentity(sub);
  if (existing) return existing;
  if (!isJitProvisioningEnabled() && !(await preautorizada(claims))) return null;
  return provisionIdentity(sub, claims);
}

/**
 * ¿Alguien le abrió la puerta a este correo antes de que entrara por primera vez?
 *
 * ───────────────────────────────────────── EL DEFECTO QUE ESTO CIERRA
 *
 * `isJitProvisioningEnabled()` es FALSE POR DEFECTO EN PRODUCCIÓN, y las dos
 * tablas de preautorización --`membership_pendiente` (0060) y
 * `platform_admin_pendiente` (0052)-- existen para invitar a gente QUE TODAVÍA NO
 * TIENE IDENTIDAD. Sin esto, las dos nacían muertas justo donde importan: en
 * desarrollo NODE_ENV no es production, el JIT está encendido, la invitación se
 * materializa y todo parece funcionar; en producción la persona invitada no tiene
 * identidad, no se le crea, y el ingreso la rebota con VT_AUTH_NO_MEMBERSHIP
 * antes siquiera de mirar su invitación.
 *
 * Invitar a alguien y que no pueda entrar no es una restricción de seguridad: es
 * una función que no existe.
 *
 * ───────────────────────────────────────── POR QUÉ NO DEBILITA EL INTERRUPTOR
 *
 * El JIT apagado dice «no le abras la puerta a cualquiera que traiga un token
 * válido». Esto no lo contradice: pide que ALGUIEN DE DENTRO haya escrito ese
 * correo antes, y exige que el proveedor lo haya VERIFICADO --la misma regla que
 * gobierna la concesión misma: un correo sin verificar no prueba que la persona
 * controle esa dirección--. Sin invitación viva, se sigue devolviendo null.
 */
async function preautorizada(claims: IdTokenClaims): Promise<boolean> {
  if (claims.emailVerified !== true) return false;
  const correo = claims.email?.trim().toLowerCase();
  if (!correo) return false;
  const res = await getPool().query(
    `SELECT 1 FROM membership_pendiente
      WHERE lower(email) = $1 AND concedida_a IS NULL
      UNION ALL
     SELECT 1 FROM platform_admin_pendiente
      WHERE lower(email) = $1 AND concedida_a IS NULL
      LIMIT 1`,
    [correo],
  );
  return (res.rowCount ?? 0) > 0;
}

async function provisionIdentity(sub: string, claims: IdTokenClaims): Promise<ResolvedIdentity> {
  const { provider, subject } = splitSub(sub);
  // #219: el claim `name` lo escribe quien controla la cuenta del proveedor y
  // entra a `person.full_name` sin pasar por ningún pipe. Con marcas o U+0000
  // se guarda el respaldo: la persona no puede corregirlo aquí, así que
  // rechazar el ingreso sólo la dejaría fuera.
  const displayName = nombreVisibleSeguro(claims.name, "Cuenta vinculada");
  const email = claims.email?.trim() || null;
  const emailVerified = Boolean(claims.emailVerified);

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const person = await client.query<{ id: string }>(
      `INSERT INTO person (full_name) VALUES ($1) RETURNING id`,
      [displayName],
    );
    const personId = person.rows[0]?.id;
    if (!personId) throw new Error("JIT person insert vacío");
    const identity = await client.query<{ id: string }>(
      `INSERT INTO vt_identity (person_id) VALUES ($1) RETURNING id`,
      [personId],
    );
    const vtIdentityId = identity.rows[0]?.id;
    if (!vtIdentityId) throw new Error("JIT vt_identity insert vacío");
    await client.query(
      `INSERT INTO authentication_identity (vt_identity_id, provider, subject, email, email_verified)
       VALUES ($1, $2, $3, $4, $5)`,
      [vtIdentityId, provider, subject, email, emailVerified],
    );
    await client.query("COMMIT");
    return { vtIdentityId, displayName, personId, deactivated: false };
  } catch (err) {
    await client.query("ROLLBACK");
    // Carrera UNIQUE: otro request provisionó el mismo subject.
    const raced = await resolveIdentity(sub);
    if (raced) return raced;
    throw err;
  } finally {
    client.release();
  }
}
