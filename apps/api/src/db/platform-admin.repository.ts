/**
 * Capacidad de plataforma — no es membership.role (roles.md §1).
 */
import { getPool } from "@vt/auth";
import type { Tx } from "@vt/auth";
import { isUuid } from "./membership.repository";

export async function isPlatformAdmin(vtIdentityId: string): Promise<boolean> {
  if (!isUuid(vtIdentityId)) return false;
  // La persona deshabilitada NO conserva la capacidad. Deshabilitar es la unica
  // palanca de revocacion que ofrece el panel, y sin este JOIN no hacia nada:
  // medido, un administrador de plataforma deshabilitado seguia listando
  // organizaciones y el directorio completo de personas. claim() ya comprobaba
  // identity.deactivated (platform-admin.controller.ts:77-85); los dos caminos
  // por fin dicen lo mismo.
  const res = await getPool().query(
    `SELECT 1 FROM platform_admin pa
       JOIN vt_identity vi ON vi.id = pa.vt_identity_id
       JOIN person p ON p.id = vi.person_id
      WHERE pa.vt_identity_id = $1 AND p.deactivated_at IS NULL`,
    [vtIdentityId],
  );
  return (res.rowCount ?? 0) > 0;
}

export async function countPlatformAdmins(): Promise<number> {
  const res = await getPool().query(`SELECT count(*)::int AS n FROM platform_admin`);
  return Number(res.rows[0]?.n ?? 0);
}

/** Candado de sesión para el claim (evita carrera entre dos identidades). */
const CLAIM_LOCK_KEY = 160916;

export async function claimPlatformAdmin(vtIdentityId: string): Promise<boolean> {
  if (!isUuid(vtIdentityId)) return false;
  const client = await getPool().connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [CLAIM_LOCK_KEY]);
    const res = await client.query(
      `INSERT INTO platform_admin (vt_identity_id)
       SELECT $1
        WHERE NOT EXISTS (SELECT 1 FROM platform_admin)
       RETURNING vt_identity_id`,
      [vtIdentityId],
    );
    return (res.rowCount ?? 0) > 0;
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock($1)", [CLAIM_LOCK_KEY]);
    } finally {
      client.release();
    }
  }
}

/**
 * Otorgamiento pendiente de capacidad de plataforma (0052).
 *
 * Operación registra un correo en `platform_admin_pendiente` (rol migrador; los
 * correos no viven en el código). En el login, si el IdP afirma ese correo
 * VERIFICADO, la identidad ya resuelta recibe la capacidad y la fila queda
 * consumida con quién y cuándo. Sin verificación no se otorga nada: un correo
 * sin verificar no prueba que la persona controle esa dirección.
 *
 * Devuelve true solo si ESTA llamada consumió un otorgamiento.
 */
export async function concederPlataformaPendiente(
  vtIdentityId: string,
  email: string | null | undefined,
  emailVerified: boolean,
): Promise<boolean> {
  if (!isUuid(vtIdentityId) || !emailVerified) return false;
  const correo = email?.trim().toLowerCase();
  if (!correo) return false;
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const pendiente = await client.query(
      `SELECT email FROM platform_admin_pendiente
        WHERE email = $1 AND concedida_a IS NULL
        FOR UPDATE`,
      [correo],
    );
    if ((pendiente.rowCount ?? 0) === 0) {
      await client.query("ROLLBACK");
      return false;
    }
    await client.query(
      `INSERT INTO platform_admin (vt_identity_id) VALUES ($1)
       ON CONFLICT (vt_identity_id) DO NOTHING`,
      [vtIdentityId],
    );
    await client.query(
      `UPDATE platform_admin_pendiente
          SET concedida_a = $2, concedida_en = now()
        WHERE email = $1`,
      [correo, vtIdentityId],
    );
    await client.query("COMMIT");
    return true;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export const ORG_KINDS = ["universidad", "empresa", "estado", "operador"] as const;
export type OrgKind = (typeof ORG_KINDS)[number];

export function isOrgKind(value: string): value is OrgKind {
  return (ORG_KINDS as readonly string[]).includes(value);
}

export interface PlatformPerson {
  personId: string;
  vtIdentityId: string;
  fullName: string;
  deactivated: boolean;
}

export async function listPersonsAll(tx: Tx): Promise<PlatformPerson[]> {
  const res = await tx.query(
    `SELECT p.id AS person_id, vi.id AS vt_identity_id, p.full_name, p.deactivated_at
       FROM person p
       JOIN vt_identity vi ON vi.person_id = p.id
      ORDER BY p.full_name, p.id`,
    [],
  );
  return (Array.isArray(res) ? res : []).map((r) => ({
    personId: String(r.person_id),
    vtIdentityId: String(r.vt_identity_id),
    fullName: String(r.full_name),
    deactivated: r.deactivated_at != null,
  }));
}

export async function setPersonDeactivated(
  tx: Tx,
  personId: string,
  deactivated: boolean,
): Promise<boolean> {
  if (!isUuid(personId)) return false;
  const res = await tx.query(
    deactivated
      ? `UPDATE person SET deactivated_at = now() WHERE id = $1 AND deactivated_at IS NULL RETURNING id`
      : `UPDATE person SET deactivated_at = NULL WHERE id = $1 AND deactivated_at IS NOT NULL RETURNING id`,
    [personId],
  );
  return (Array.isArray(res) ? res : []).length > 0;
}

export interface OrgOption {
  organizationId: string;
  legalName: string;
  kind: string;
}

export async function listOrganizations(tx: Tx): Promise<OrgOption[]> {
  const res = await tx.query(
    `SELECT id, legal_name, kind FROM organization ORDER BY legal_name`,
    [],
  );
  return (Array.isArray(res) ? res : []).map((r) => ({
    organizationId: String(r.id),
    legalName: String(r.legal_name),
    kind: String(r.kind),
  }));
}

export async function createOrganization(
  tx: Tx,
  input: { legalName: string; kind: OrgKind },
): Promise<OrgOption> {
  const res = await tx.query(
    `INSERT INTO organization (legal_name, kind)
     VALUES ($1, $2)
     RETURNING id, legal_name, kind`,
    [input.legalName, input.kind],
  );
  const r = (Array.isArray(res) ? res : [])[0] as
    | { id: string; legal_name: string; kind: string }
    | undefined;
  if (!r) throw new Error("organization INSERT vacío");
  return {
    organizationId: String(r.id),
    legalName: String(r.legal_name),
    kind: String(r.kind),
  };
}

/** Los campos de la ficha que se pueden editar. `undefined` = no se toca. */
export interface FichaOrganizacion {
  legalName?: string;
  kind?: OrgKind;
  abbreviation?: string | null;
  region?: string | null;
  email?: string | null;
  website?: string | null;
  description?: string | null;
}

/**
 * Actualiza la ficha. Devuelve `null` si esa organización no existe, para que
 * quien llama responda 404 en vez de inventarse un éxito sobre cero filas.
 *
 * El SET se construye con las claves PERMITIDAS, nunca con las que llegan del
 * cliente: una lista blanca y no una lista negra. Los valores siempre van como
 * parámetros. `updated_at` lo pone el servidor, no el cliente.
 */
export async function updateOrganization(
  tx: Tx,
  organizationId: string,
  ficha: FichaOrganizacion,
): Promise<{ organizationId: string; legalName: string; kind: string } | null> {
  if (!isUuid(organizationId)) return null;

  const COLUMNAS: Record<keyof FichaOrganizacion, string> = {
    legalName: "legal_name",
    kind: "kind",
    abbreviation: "abbreviation",
    region: "region",
    email: "email",
    website: "website",
    description: "description",
  };

  const asignaciones: string[] = [];
  const valores: unknown[] = [];
  for (const clave of Object.keys(COLUMNAS) as (keyof FichaOrganizacion)[]) {
    const valor = ficha[clave];
    if (valor === undefined) continue;
    valores.push(valor);
    asignaciones.push(`${COLUMNAS[clave]} = $${valores.length}`);
  }

  // Sin nada que cambiar no se escribe: un UPDATE vacío tocaría `updated_at` y
  // dejaría en la bitácora un cambio que no ocurrió.
  if (asignaciones.length === 0) {
    const res = await tx.query(
      `SELECT id, legal_name, kind FROM organization WHERE id = $1`,
      [organizationId],
    );
    const r = (Array.isArray(res) ? res : [])[0] as
      | { id: string; legal_name: string; kind: string }
      | undefined;
    return r
      ? { organizationId: String(r.id), legalName: String(r.legal_name), kind: String(r.kind) }
      : null;
  }

  valores.push(organizationId);
  const res = await tx.query(
    `UPDATE organization
        SET ${asignaciones.join(", ")}, updated_at = NOW()
      WHERE id = $${valores.length}
      RETURNING id, legal_name, kind`,
    valores,
  );
  const r = (Array.isArray(res) ? res : [])[0] as
    | { id: string; legal_name: string; kind: string }
    | undefined;
  return r
    ? { organizationId: String(r.id), legalName: String(r.legal_name), kind: String(r.kind) }
    : null;
}

export async function organizationExists(tx: Tx, organizationId: string): Promise<boolean> {
  if (!isUuid(organizationId)) return false;
  const res = await tx.query(`SELECT 1 FROM organization WHERE id = $1`, [organizationId]);
  return (Array.isArray(res) ? res : []).length > 0;
}

export async function findOrganization(organizationId: string): Promise<OrgOption | null> {
  if (!isUuid(organizationId)) return null;
  const res = await getPool().query(
    `SELECT id, legal_name, kind FROM organization WHERE id = $1`,
    [organizationId],
  );
  const r = res.rows[0];
  return r
    ? { organizationId: String(r.id), legalName: String(r.legal_name), kind: String(r.kind) }
    : null;
}

export async function updateMembershipRole(
  tx: Tx,
  organizationId: string,
  membershipId: string,
  role: string,
): Promise<boolean> {
  if (!isUuid(membershipId)) return false;
  const res = await tx.query(
    `UPDATE membership SET role = $3
      WHERE id = $1 AND organization_id = $2
      RETURNING id`,
    [membershipId, organizationId, role],
  );
  return (Array.isArray(res) ? res : []).length > 0;
}

/**
 * Cuántas sesiones hay vivas ahora mismo. Para la postura de seguridad
 * (`GET /admin/security`).
 *
 * Es un CONTEO y nunca será un listado. Un listado de sesiones diría quién está
 * conectado, desde qué organización y con qué sid: las tres cosas juntas son un
 * mapa de vigilancia sobre las personas y, en el caso del sid, la propia llave
 * —la cookie es el sid y aquí sólo vive su SHA-256 justamente para que una copia
 * de la base no permita suplantar a nadie (0004_bff_session_google.sql)—. Quien
 * necesite investigar una sesión concreta tiene la bitácora `auth_event`, que
 * guarda identificadores internos y códigos, no personas.
 *
 * «Viva» es lo mismo que exige el middleware para aceptar la cookie: no revocada
 * y dentro de sus dos vencimientos. Contar sólo `revoked_at IS NULL` daría un
 * número mayor que el de sesiones que de verdad abren una puerta.
 */
export async function contarSesionesAbiertas(): Promise<number> {
  const res = await getPool().query(
    `SELECT count(*)::int AS n
       FROM vt_session
      WHERE revoked_at IS NULL
        AND idle_expires_at > now()
        AND absolute_expires_at > now()`,
  );
  return Number(res.rows[0]?.n ?? 0);
}
