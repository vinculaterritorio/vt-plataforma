/**
 * Acuñar una sesión de verificación — herramienta de línea de comandos.
 *
 * Existe para poder ABRIR las pantallas en un navegador contra PostgreSQL real
 * sin encender `AUTH_DEV_LOGIN`, que es una escalada anónima: con esa variable
 * en `true` cualquiera entra sin credencial, y en esta aplicación eso encadena
 * hasta reclamar la administración de plataforma.
 *
 * La diferencia entre esto y aquello es dónde vive la puerta. `AUTH_DEV_LOGIN`
 * abre una ruta HTTP en el proceso que atiende Internet. Esto no añade
 * superficie: es un binario que hay que ejecutar con acceso a la máquina y a la
 * base, y quien ya tiene las dos cosas no necesita una sesión para nada.
 *
 * Tres cosas que sí hace, y que un `INSERT` a mano no haría:
 *
 *  - escribe por `SessionService.registerFixture`, así que la fila cae en
 *    `vt_session` con el sid hasheado igual que en el login real. Un INSERT a
 *    mano duplicaría el hash y ese duplicado ya rompió ocho suites una vez;
 *  - resuelve la membresía ACTIVA de esa persona en esa organización. Sin ella
 *    la sesión autentica pero no autoriza, y todas las pantallas salen vacías:
 *    parecería defecto de las pantallas y sería del fixture;
 *  - se niega a acuñar lo que la aplicación negaría. Una membresía revocada no
 *    da contexto por esta puerta tampoco.
 *
 * Uso:
 *     pnpm exec tsx src/tools/acunar-sesion.ts <identityId> [organizationId]
 *
 * Imprime el sid por stdout y nada más, para poder capturarlo. Lo demás va por
 * stderr.
 */
import { randomBytes } from "node:crypto";
import { SessionService, getPool } from "@vt/auth";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface OpcionesAcunar {
  /** uuid de `vt_identity`, no de `person`. */
  identityId: string;
  /** Sin organización la sesión queda autenticada y sin contexto (WF-02). */
  organizationId?: string | undefined;
  ttlSeconds?: number;
}

export interface SesionAcunada {
  sid: string;
  identityId: string;
  displayName: string;
  organizationId: string | null;
  membershipId: string | null;
  role: string | null;
}

/**
 * La misma condición que usa la aplicación para decir que una membresía vale:
 * `status = 'active'` y vigencia no vencida. Escrita aquí una vez y no repetida.
 */
const MEMBRESIA_ACTIVA = `
     SELECT m.id, m.role
       FROM membership m
      WHERE m.vt_identity_id = $1
        AND m.organization_id = $2
        AND m.status = 'active'
        AND (m.valid_until IS NULL OR m.valid_until > now())
      ORDER BY m.valid_from
      LIMIT 1`;

export async function acunarSesion(opciones: OpcionesAcunar): Promise<SesionAcunada> {
  // Primero, y antes de tocar la base: en producción esta herramienta no
  // existe. Si la comprobación fuera después, en producción ya habría
  // consultado la identidad antes de negarse.
  if (process.env.NODE_ENV === "production") {
    throw new Error("acuñar sesiones no está disponible en producción.");
  }

  const { identityId, organizationId, ttlSeconds = 12 * 60 * 60 } = opciones;

  if (!UUID_RE.test(identityId)) {
    throw new Error(`identityId no es un uuid: ${identityId}`);
  }
  if (organizationId !== undefined && !UUID_RE.test(organizationId)) {
    throw new Error(`organizationId no es un uuid: ${organizationId}`);
  }

  const persona = await getPool().query<{ full_name: string }>(
    `SELECT p.full_name
       FROM vt_identity i
       JOIN person p ON p.id = i.person_id
      WHERE i.id = $1 AND p.deactivated_at IS NULL`,
    [identityId],
  );
  if (persona.rowCount === 0) {
    throw new Error(`no hay identidad vigente ${identityId}`);
  }
  const displayName = persona.rows[0]!.full_name;

  let membershipId: string | null = null;
  let role: string | null = null;
  if (organizationId) {
    const membresia = await getPool().query<{ id: string; role: string }>(MEMBRESIA_ACTIVA, [
      identityId,
      organizationId,
    ]);
    if (membresia.rowCount === 0) {
      throw new Error(
        `no hay membresía activa de ${displayName} en la organización ${organizationId}`,
      );
    }
    membershipId = membresia.rows[0]!.id;
    role = membresia.rows[0]!.role;
  }

  // Mismo formato que emite el almacén al rotar: 64 hex.
  const sid = randomBytes(32).toString("hex");
  await new SessionService().registerFixture(
    sid,
    {
      identityId,
      organizationId: organizationId ?? undefined,
      membershipId: membershipId ?? undefined,
    },
    ttlSeconds,
  );

  return { sid, identityId, displayName, organizationId: organizationId ?? null, membershipId, role };
}
