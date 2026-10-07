/**
 * Capacidad de plataforma — no es membership.role (roles.md §1).
 */
import { getPool } from "@vt/auth";
import type { Tx } from "@vt/auth";
import { DomainError, ErrorCodes } from "@vt/contracts";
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

/**
 * Por qué vía se obtuvo la capacidad (`platform_admin.origen`, 0076). Catálogo
 * cerrado y el mismo que el CHECK de la base: una vía nueva es una migración.
 */
export const ORIGEN_PENDIENTE = "pendiente";
export const ORIGEN_RECLAMO = "reclamo";
export type OrigenDePlataforma = typeof ORIGEN_PENDIENTE | typeof ORIGEN_RECLAMO;

/** El código que lleva el evento por cada vía (`auth_event.outcome_code`). */
export const CODIGO_OTORGADA_POR_PENDIENTE = "VT_PLATFORM_GRANT_PENDIENTE";
export const CODIGO_OTORGADA_POR_RECLAMO = "VT_PLATFORM_GRANT_RECLAMO";

/** Lo mínimo de un cliente de pg con una transacción abierta. */
interface ClienteEnTransaccion {
  query(texto: string, valores?: unknown[]): Promise<unknown>;
}

/**
 * `PlatformAdminGranted` — el evento de un otorgamiento de plataforma (#295,
 * H-295-01, migración 0076).
 *
 * Va en `auth_event` y no en `audit_event`: la capacidad de plataforma no
 * pertenece a ninguna organización y `audit_event` exige una (NOT NULL, FORCE
 * RLS). Lleva a quién, quién y la vía: identificadores y un código, nunca el
 * correo (data/privacidad.md §2).
 *
 * Se escribe CON EL CLIENTE de la concesión, dentro de su transacción, y por
 * eso no pasa por `registrarAuthEvent`, que usa otra conexión y nunca rechaza.
 * Aquí es al revés a propósito: si la constancia no entra, la capacidad tampoco.
 * Un otorgamiento de plataforma sin rastro es justo lo que H-295-01 cierra.
 *
 * `actor` es NULL sólo cuando no hay registro de quién: un pendiente anterior a
 * la 0076 o registrado sin actor. El evento se escribe igual.
 */
async function registrarOtorgamiento(
  client: ClienteEnTransaccion,
  vtIdentityId: string,
  actor: string | null,
  origen: OrigenDePlataforma,
): Promise<void> {
  await client.query(
    `INSERT INTO auth_event (event_type, vt_identity_id, actor_identity, outcome_code)
     VALUES ('PlatformAdminGranted', $1, $2, $3)`,
    [
      vtIdentityId,
      actor,
      origen === ORIGEN_RECLAMO ? CODIGO_OTORGADA_POR_RECLAMO : CODIGO_OTORGADA_POR_PENDIENTE,
    ],
  );
}

/** Candado de sesión para el claim (evita carrera entre dos identidades). */
const CLAIM_LOCK_KEY = 160916;

/**
 * El reclamo del primer administrador: sólo con la tabla vacía.
 *
 * Desde la 0076 deja `origen = 'reclamo'`, `granted_by` = la propia identidad y
 * el evento, en una transacción. El actor es ella misma y no NULL porque el
 * reclamo ES un acto suyo —nadie se lo otorga—, y así NULL en `granted_by`
 * significa una sola cosa: «no hay registro de quién». La base lo exige
 * (`platform_admin_reclamo_es_propio`).
 */
export async function claimPlatformAdmin(vtIdentityId: string): Promise<boolean> {
  if (!isUuid(vtIdentityId)) return false;
  const client = await getPool().connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [CLAIM_LOCK_KEY]);
    try {
      await client.query("BEGIN");
      const res = await client.query(
        `INSERT INTO platform_admin (vt_identity_id, granted_by, origen)
         SELECT $1::uuid, $1::uuid, $2
          WHERE NOT EXISTS (SELECT 1 FROM platform_admin)
         RETURNING vt_identity_id`,
        [vtIdentityId, ORIGEN_RECLAMO],
      );
      const reclamado = (res.rowCount ?? 0) > 0;
      if (reclamado) {
        await registrarOtorgamiento(client, vtIdentityId, vtIdentityId, ORIGEN_RECLAMO);
      }
      await client.query("COMMIT");
      return reclamado;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    }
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
 * Desde la 0076 (#295, H-295-01), y en la MISMA transacción: quien registró el
 * pendiente (`registrada_por`) pasa a `platform_admin.granted_by`, el origen
 * queda en `pendiente` y se escribe `PlatformAdminGranted`. Un pendiente sin
 * actor —anterior a la 0076— concede igual, con `granted_by` NULL y su evento.
 *
 * Si la identidad YA tenía la capacidad, el pendiente se consume y no hay ni
 * fila nueva ni evento: no se otorgó nada, y la fila vigente conserva quién se
 * la dio de verdad.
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
      `SELECT registrada_por FROM platform_admin_pendiente
        WHERE email = $1 AND concedida_a IS NULL
        FOR UPDATE`,
      [correo],
    );
    if ((pendiente.rowCount ?? 0) === 0) {
      await client.query("ROLLBACK");
      return false;
    }
    const registradaPor: unknown = pendiente.rows[0]?.registrada_por;
    const otorgadaPor = registradaPor == null ? null : String(registradaPor);
    const concedida = await client.query(
      `INSERT INTO platform_admin (vt_identity_id, granted_by, origen) VALUES ($1, $2, $3)
       ON CONFLICT (vt_identity_id) DO NOTHING
       RETURNING vt_identity_id`,
      [vtIdentityId, otorgadaPor, ORIGEN_PENDIENTE],
    );
    if ((concedida.rowCount ?? 0) > 0) {
      await registrarOtorgamiento(client, vtIdentityId, otorgadaPor, ORIGEN_PENDIENTE);
    }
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

/**
 * ¿Hay un otorgamiento de plataforma VIVO para este correo? — #267.
 *
 * Para decidir, cuando `concederPlataformaPendiente` falla, si hay algo de lo
 * que dejar constancia y avisar: a quien no tenía ninguno no se le habla de un
 * permiso de plataforma. Mismas condiciones que la concesión (sin correo
 * verificado no iba a conceder nada). Lee FUERA de la transacción que falló
 * —esa ya se deshizo— y sin `FOR UPDATE`: sólo mira, no consume. Puede
 * rechazar: quien la llama trata ese caso como «no se pudo comprobar».
 */
export async function otorgamientoPlataformaVivo(
  email: string | null | undefined,
  emailVerified: boolean,
): Promise<boolean> {
  if (!emailVerified) return false;
  const correo = email?.trim().toLowerCase();
  if (!correo) return false;
  const res = await getPool().query(
    `SELECT 1 FROM platform_admin_pendiente WHERE email = $1 AND concedida_a IS NULL`,
    [correo],
  );
  return (res.rowCount ?? 0) > 0;
}

export const ORG_KINDS =["universidad", "empresa", "estado", "operador"] as const;
export type OrgKind = (typeof ORG_KINDS)[number];

export function isOrgKind(value: string): value is OrgKind {
  return (ORG_KINDS as readonly string[]).includes(value);
}

/** Una membresia vigente de la persona, con la organizacion resuelta. */
export interface PlatformPersonMembership {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  /** 'universidad' | 'empresa' | 'estado' | 'operador'. El TIPO, no la organizacion. */
  organizationKind: string;
  role: string;
}

export interface PlatformPerson {
  personId: string;
  vtIdentityId: string;
  fullName: string;
  deactivated: boolean;
  /**
   * El correo con el que entra, tal como lo entrego el proveedor.
   *
   * NO es un campo nuevo: vive en `authentication_identity.email` desde la
   * migracion 0001, lo escribe el intercambio OIDC y hasta hoy no lo leia
   * ninguna pantalla. No se duplica en `person`: la persona puede vincular
   * varios mecanismos de acceso y el correo pertenece a cada mecanismo, no a
   * ella.
   *
   * `null` cuando el proveedor no lo entrego. No se inventa un marcador.
   *
   * Se muestra para DISTINGUIR a una persona de otra con nombre parecido.
   * Nunca se usa para autorizar: la autoridad es `vt_identity.id` (VT-DAT-014).
   */
  email: string | null;
  /** Vacio = «sin organizacion», que es un estado valido y transitorio. */
  memberships: PlatformPersonMembership[];
}

export async function listPersonsAll(tx: Tx): Promise<PlatformPerson[]> {
  const res = await tx.query(
    /*
     * El correo sale de un LATERAL y no de un JOIN a secas: una identidad puede
     * tener varios mecanismos vinculados (Google hoy, SAML institucional
     * manana) y un JOIN multiplicaria las filas de personas. Se prefiere el
     * verificado y, entre iguales, el vinculado mas recientemente.
     */
    `SELECT p.id AS person_id,
            vi.id AS vt_identity_id,
            p.full_name,
            p.deactivated_at,
            ai.email
       FROM person p
       JOIN vt_identity vi ON vi.person_id = p.id
       LEFT JOIN LATERAL (
         SELECT a.email
           FROM authentication_identity a
          WHERE a.vt_identity_id = vi.id
            AND a.email IS NOT NULL
          ORDER BY a.email_verified DESC, a.linked_at DESC
          LIMIT 1
       ) ai ON true
      ORDER BY p.full_name, p.id`,
    [],
  );
  const personas = (Array.isArray(res) ? res : []).map((r) => ({
    personId: String(r.person_id),
    vtIdentityId: String(r.vt_identity_id),
    fullName: String(r.full_name),
    deactivated: r.deactivated_at != null,
    email: r.email == null ? null : String(r.email),
    memberships: [] as PlatformPersonMembership[],
  }));

  if (personas.length === 0) return personas;

  /*
   * Las membresias en UNA consulta y no una por persona: con doscientas
   * personas eso serian doscientas idas y vueltas para pintar una tabla.
   * `active_membership` es la vista que ya filtra vigencia (migracion 0001);
   * usarla aqui evita repetir su logica y que las dos se separen.
   */
  const mem = await tx.query(
    `SELECT m.id, m.vt_identity_id, m.organization_id, m.role,
            o.legal_name, o.kind
       FROM active_membership m
       JOIN organization o ON o.id = m.organization_id
      WHERE m.vt_identity_id = ANY($1::uuid[])
      ORDER BY o.legal_name, m.role`,
    [personas.map((p) => p.vtIdentityId)],
  );
  const porIdentidad = new Map<string, PlatformPersonMembership[]>();
  for (const r of Array.isArray(mem) ? mem : []) {
    const lista = porIdentidad.get(String(r.vt_identity_id)) ?? [];
    lista.push({
      membershipId: String(r.id),
      organizationId: String(r.organization_id),
      organizationName: String(r.legal_name),
      organizationKind: String(r.kind),
      role: String(r.role),
    });
    porIdentidad.set(String(r.vt_identity_id), lista);
  }
  for (const p of personas) {
    p.memberships = porIdentidad.get(p.vtIdentityId) ?? [];
  }
  return personas;
}

/** La identidad canonica de una persona, o `null` si la persona no existe. */
export async function identidadDePersona(
  tx: Tx,
  personId: string,
): Promise<string | null> {
  if (!isUuid(personId)) return null;
  const res = await tx.query(
    `SELECT vi.id FROM vt_identity vi WHERE vi.person_id = $1`,
    [personId],
  );
  const filas = Array.isArray(res) ? res : [];
  return filas.length > 0 ? String(filas[0].id) : null;
}

export type ResultadoAsignacion = "creada" | "reactivada" | "ya_existia";

/**
 * Da a una persona una membresia en una organizacion existente.
 *
 * NO toca ninguna otra membresia: el dominio admite varias por persona
 * —`membership_unique (vt_identity_id, organization_id, role)`— y asignar una
 * organizacion nueva no es mudarse de casa, es tener dos llaves.
 *
 * Idempotente por construccion, apoyandose en esa MISMA restriccion y no en un
 * mecanismo paralelo: dos clics seguidos, o dos pestanas, devuelven
 * `ya_existia` en vez de plantar una fila gemela. Una revocada del mismo trio
 * se REACTIVA —misma fila— porque borrar y volver a crear perderia que estuvo
 * revocada, que es justo lo que alguien querria auditar despues.
 */
export async function asignarMembresia(
  tx: Tx,
  vtIdentityId: string,
  organizationId: string,
  role: string,
): Promise<{ membershipId: string; resultado: ResultadoAsignacion }> {
  const existente = await tx.query(
    `SELECT id, status FROM membership
      WHERE vt_identity_id = $1 AND organization_id = $2 AND role = $3`,
    [vtIdentityId, organizationId, role],
  );
  const filas = Array.isArray(existente) ? existente : [];
  if (filas.length > 0) {
    const id = String(filas[0].id);
    if (String(filas[0].status) === "active") {
      return { membershipId: id, resultado: "ya_existia" };
    }
    await tx.query(
      `UPDATE membership
          SET status = 'active', valid_from = now(), valid_until = NULL
        WHERE id = $1`,
      [id],
    );
    return { membershipId: id, resultado: "reactivada" };
  }

  const creada = await tx.query(
    `INSERT INTO membership (vt_identity_id, organization_id, role, status, valid_from)
     VALUES ($1, $2, $3, 'active', now())
     RETURNING id`,
    [vtIdentityId, organizationId, role],
  );
  const nuevas = Array.isArray(creada) ? creada : [];
  return { membershipId: String(nuevas[0].id), resultado: "creada" };
}

/**
 * ¿Existe esa persona? `person` no lleva RLS: es el plano de identidad, y esta
 * pregunta sólo la hace quien administra la plataforma. Un id que no es uuid no
 * puede existir, y se responde aquí en vez de dejar que el motor lo diga (22P02).
 */
export async function personaExiste(tx: Tx, personId: string): Promise<boolean> {
  if (!isUuid(personId)) return false;
  const res = await tx.query(`SELECT 1 FROM person WHERE id = $1`, [personId]);
  return (Array.isArray(res) ? res : []).length > 0;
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
  /** Comuna oficial (CUT), si la declaró. `null` mientras no se sepa. */
  comunaCut?: string | null;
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

/**
 * ¿Existe esa comuna? Se pregunta ANTES de insertar.
 *
 * La clave foránea la cazaría igual, pero saldría como «Error interno del
 * servidor», que le dice a quien rellena el formulario que el producto está roto
 * en vez de que se equivocó de código.
 */
export async function existeComuna(tx: Tx, cut: string): Promise<boolean> {
  const res = await tx.query(`SELECT 1 FROM comuna WHERE cut = $1`, [cut]);
  return (Array.isArray(res) ? res : ((res as { rows?: unknown[] }).rows ?? [])).length > 0;
}

/**
 * El catálogo territorial entero: 346 filas que no cambian.
 *
 * Existe para la carga masiva, que necesita las dos cosas que `existeComuna` no
 * puede dar: resolver un NOMBRE a su código, y saber si ese nombre es ambiguo.
 * Y de paso deja de hacer una consulta por fila para leer una tabla diminuta.
 */
export async function todasLasComunas(
  tx: Tx,
): Promise<{ cut: string; nombre: string }[]> {
  const res = await tx.query(`SELECT cut, nombre FROM comuna ORDER BY cut`);
  const filas = (Array.isArray(res) ? res : ((res as { rows?: unknown[] }).rows ?? [])) as {
    cut: string;
    nombre: string;
  }[];
  return filas.map((f) => ({ cut: String(f.cut), nombre: String(f.nombre) }));
}

/**
 * Todos los nombres legales que ya existen, con su identificador.
 *
 * Se traen ENTEROS y se normalizan en JavaScript con la MISMA función que usa la
 * ingesta, en vez de normalizar en SQL. Dos normalizaciones —una en la base y otra
 * en el código— se desincronizan, y el día que lo hagan la carga creará duplicados
 * que el informe jurará que no existen.
 *
 * Cuesta una consulta que devuelve una fila por organización. Es aceptable porque
 * esto corre en una importación, no en una pantalla: la alternativa —una consulta
 * por cada fila del archivo— son mil viajes a la base para cargar mil filas.
 */
export async function nombresDeOrganizaciones(
  tx: Tx,
): Promise<{ organizationId: string; legalName: string }[]> {
  const res = await tx.query(`SELECT id, legal_name FROM organization`, []);
  return (Array.isArray(res) ? res : []).map((r) => ({
    organizationId: String(r.id),
    legalName: String(r.legal_name),
  }));
}

export async function createOrganization(
  tx: Tx,
  input: { legalName: string; kind: OrgKind; comunaCut?: string | null },
): Promise<OrgOption> {
  const legalName = input.legalName.trim();
  // Todas las altas usan el mismo bloqueo transaccional: también los archivos
  // con varias filas, sin invertir el orden de adquisición entre importaciones.
  // La comprobación posterior ve el alta concurrente ya confirmada.
  await tx.query(
    `SELECT pg_advisory_xact_lock(hashtextextended('vt.organization.create', 0))`,
    [],
  );
  const existing = await tx.query(
    `SELECT id FROM organization WHERE legal_name = $1 AND kind = $2`,
    [legalName, input.kind],
  );
  if (Array.isArray(existing) && existing.length > 0) {
    throw new DomainError(
      ErrorCodes.CONFLICT,
      "Ya existe una organización con ese nombre y tipo. Consulta su ficha antes de crear otra.",
    );
  }
  const res = await tx.query(
    `INSERT INTO organization (legal_name, kind, comuna_cut)
     VALUES ($1, $2, $3)
     RETURNING id, legal_name, kind, comuna_cut`,
    [legalName, input.kind, input.comunaCut ?? null],
  );
  const r = (Array.isArray(res) ? res : [])[0] as
    | { id: string; legal_name: string; kind: string; comuna_cut: string | null }
    | undefined;
  if (!r) throw new Error("organization INSERT vacío");
  return {
    organizationId: String(r.id),
    legalName: String(r.legal_name),
    kind: String(r.kind),
    comunaCut: r.comuna_cut ?? null,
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
  /**
   * El codigo territorial. NO estaba, y su ausencia era un agujero silencioso:
   * una organizacion creada sin comuna no podia recibirla nunca --ni por la ruta
   * de plataforma ni por ninguna otra-- y se quedaba en «sin ubicar» del mapa
   * nacional para siempre, sin manera de arreglarlo salvo borrarla y rehacerla.
   */
  comunaCut?: string | null;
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
    comunaCut: "comuna_cut",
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
