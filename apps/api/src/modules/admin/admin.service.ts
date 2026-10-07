/**
 * AdminService — Ciclo 2, módulo ADMIN
 * Encapsula la lógica de administración: métricas, organizaciones, membresías.
 * Requisitos: openapi.yaml /admin/*, /indicators/*
 * Auditoría: registra en audit_event bajo withTenantContext (RLS).
 */

import type { RequestContext } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { K_SMALL_N, celdaPublicable, umbralSmallN } from "../../common/small-n";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => {
  if (Array.isArray(r)) return r as Row[];
  if (r && typeof r === 'object' && 'rows' in r) return (r as any).rows;
  return [];
};
const n = (v: unknown): number => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

/**
 * Qué ES cada conteo de `/admin/metrics`, dicho en la propia respuesta (#315).
 *
 * Los cuatro se parecen a M-01…M-04 de `data/metricas.md` y no lo son: no
 * tienen ventana ni exclusiones. La pantalla llegó a rotular `totalUsers` como
 * «Usuarios activos» (28 identidades con membresía frente a 3 personas con
 * sesión en 30 días, medido en la base de desarrollo). Cada texto describe la
 * consulta que hay debajo, en `calculatePlatformMetrics`: si la consulta
 * cambia, cambia el texto.
 *
 * Convertirlos en métricas —con ventana, exclusiones y firma— es decisión del
 * dueño (P-03). Esto no la toma: sólo impide que el conteo se lea como métrica.
 *
 * DOS LECTORES, DOS SITIOS. Los cuatro textos se PINTAN: son el pie de cada
 * tarjeta del panel de plataforma. Dicen qué cuenta la cifra en español llano
 * —universo, que no hay límite de fechas y qué entra que se supondría fuera— y
 * no llevan códigos del diccionario, nombres de tabla ni jerga (lo comprueba
 * `admin-cifras-plataforma.test.ts`). La distinción con los indicadores va
 * aparte, en `noEquivaleA`, para quien audita; ninguna pantalla lo pinta:
 *
 *   totalNeeds         ≠ M-03 «Necesidades registradas»: M-03 cuenta las creadas
 *                        en una ventana (mes / acumulado) y deja por decidir si
 *                        excluye las archivadas.
 *   totalChallenges    ≠ M-04 «Desafíos creados»: M-04 lleva ventana.
 *   totalUsers         ≠ M-02 «Usuarios activos (MAU)»: M-02 cuenta quien tuvo
 *                        sesión en 30 días móviles y excluye cuentas de prueba.
 *   totalOrganizations ≠ M-01 «Organizaciones activas»: M-01 exige al menos una
 *                        membresía activa y excluye las organizaciones de prueba.
 *
 * `totalUsers` cuenta `vt_identity` distintas, no personas: quien entra con dos
 * proveedores tiene dos (no se fusiona por correo, S-002). El texto dice
 * «cuentas de persona» por eso.
 */
export const DEFINICION_CONTEOS_PLATAFORMA = {
  naturaleza: "conteo_bruto",
  ventana: "ninguna",
  exclusiones: "ninguna",
  totalNeeds:
    "Necesidades de todas las organizaciones desde el inicio, sin límite de fechas y en cualquier estado: también las archivadas y las de organizaciones de prueba.",
  totalChallenges:
    "Desafíos de todas las organizaciones desde el inicio, sin límite de fechas y en cualquier estado: también los borradores, los cerrados y los de organizaciones de prueba.",
  totalUsers:
    "Cuentas de persona con alguna membresía, sumando todas las organizaciones desde el inicio; cada cuenta vale por una aunque tenga varias membresías. Entran las membresías suspendidas, revocadas y vencidas, y las cuentas de prueba. No indica cuántas personas han entrado o usado la plataforma.",
  totalOrganizations:
    "Todas las organizaciones registradas en la plataforma desde el inicio, tengan o no personas con membresía activa. Incluye las de prueba.",
  /** Indicador de `data/metricas.md` al que cada conteo se parece SIN serlo. Para auditoría; no se pinta. */
  noEquivaleA: {
    totalNeeds: "M-03",
    totalChallenges: "M-04",
    totalUsers: "M-02",
    totalOrganizations: "M-01",
  },
} as const;

/** Conteos brutos de plataforma (solo PLATFORM_ADMIN). No son métricas M-xx. */
export interface PlatformMetrics {
  totalNeeds: number;
  totalChallenges: number;
  totalUsers: number;
  totalOrganizations: number;
  definicion: typeof DEFINICION_CONTEOS_PLATAFORMA;
}

/**
 * Fila de organización para admin. Los dos recuentos llevan umbral small-N
 * (#282): `null` es «no se muestra», nunca cero.
 */
export interface AdminOrgDto {
  organizationId: string;
  organizationName: string;
  kind: string;
  totalMembers: number | null;
  totalNeeds: number | null;
}

/**
 * Qué ES la tabla de organizaciones de la administración de plataforma, dicho
 * en la propia respuesta — #282 (P-16).
 *
 * DECISIÓN DEL DUEÑO del 06-10-2026, #282 (opción A; consta en la issue y en
 * `gobernanza/DECISIONES_DUENO_2026-10-06.md`): «sí entra: suprimir celdas por
 * debajo de 5 también ahí. Coste: la administración no ve recuentos pequeños
 * reales». La tabla compara organizaciones —miembros activos y necesidades de
 * cada una— y P-16 fija k = 5 para «toda vista comparativa interinstitucional».
 *
 * Del 02-10 al 06-10 rigió una interina del supervisor que NO aplicaba el
 * umbral y rotulaba la tabla como dato operativo. El dueño decidió lo
 * contrario; el rótulo se conserva, ahora diciendo que el umbral SÍ se aplica:
 *
 *   · `totalMembers` y `totalNeeds` pasan por `celdaPublicable`: bajo k, null;
 *   · `null` es «no se muestra», nunca 0: cero y «menos de k» se contestan
 *     igual, porque distinguirlos ya es un conteo;
 *   · la respuesta sigue rotulada como dato operativo no publicable, y ninguna
 *     otra ruta ni exportación reutiliza `listOrganizationsAdmin` (prueba en
 *     `admin-tabla-operativa.test.ts`).
 *
 * LO QUE ESTO NO CIERRA, ACEPTADO POR EL DUEÑO el 07-10-2026 (en sesión;
 * consta en #341 y en L-186). No lleva supresión COMPLEMENTARIA, y el
 * total de necesidades de la plataforma se conoce por `/admin/metrics`, que ve
 * la misma audiencia: restando las publicadas se obtiene la SUMA de las
 * escondidas, y con una sola escondida, su valor exacto. No se añadió porque
 * la decisión dice «suprimir celdas por debajo de 5» y porque, medido el
 * 07-10-2026 sobre las bases locales `vt` y `vt_dev`, el complemento escondía
 * la columna ENTERA (una sola organización sobre k y las demás sumando menos
 * de k): la tabla dejaba de servir para operar. El dueño aceptó este hueco.
 *
 * Y un segundo canal, más directo (QA, 07-10-2026): `auditMemberships`, más
 * abajo, entrega una fila por membresía con su organización y su estado, a la
 * misma audiencia y en la misma pantalla. Contar las activas de una
 * organización da el `totalMembers` que esta tabla calla, sin restar nada.
 * El dueño aceptó también este canal: la lista se queda como está. Ambos
 * quedan dentro de `platform.admin`; ninguno sale a otra audiencia.
 *
 * `k` es aquí el decidido (5) y el aviso lo nombra; si `VT_SMALL_N_THRESHOLD`
 * endurece el umbral, se suprime más de lo que el rótulo dice, nunca menos.
 */
export const CLASIFICACION_TABLA_DE_PLATAFORMA = {
  naturaleza: "dato_operativo",
  publicable: false,
  umbralSmallN: "aplicado",
  k: K_SMALL_N,
  audiencia: "platform.admin",
  aviso:
    "Dato operativo de la administración de plataforma. Los recuentos por organización llevan el umbral de privacidad: un valor de menos de 5 no se muestra, y eso no significa cero. No es publicable: no debe copiarse a informes, exportaciones ni vistas comparativas.",
  decision: "dueno-2026-10-06-#282",
} as const;

/** Paginación estándar. */
export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
  };
}

/**
 * Cuenta filas de plataforma (sin tenant). Son conteos brutos, no las métricas
 * del diccionario: ver `DEFINICION_CONTEOS_PLATAFORMA`.
 * Acceso: PLATFORM_ADMIN solamente.
 */
export async function calculatePlatformMetrics(tx: Tx): Promise<PlatformMetrics> {
  // `need` y `challenge` tienen FORCE RLS por organización: contadas sin contexto
  // daban 0 (#286, H-71-08; lo destapó el e2e de roles de #234). Se cuenta
  // organización por organización con el inquilino fijado sólo en esta
  // transacción (set_config(..., true), LEARN-007), sin saltarse la RLS, y
  // filtrando por organization_id para no sumar dos veces una fila compartida.
  const orgIds = rows(await tx.query(`SELECT id FROM organization`)).map((o) => String(o.id));
  let needs = 0;
  let challenges = 0;
  for (const orgId of orgIds) {
    await tx.query(`SELECT set_config('vt.organization_id', $1, true)`, [orgId]);
    needs += n(rows(await tx.query(`SELECT COUNT(*)::int AS n FROM need WHERE organization_id = $1`, [orgId]))[0]?.n);
    challenges += n(rows(await tx.query(`SELECT COUNT(*)::int AS n FROM challenge WHERE organization_id = $1`, [orgId]))[0]?.n);
  }
  await tx.query(`SELECT set_config('vt.organization_id', '', true)`);
  const userCount = rows(await tx.query(`SELECT COUNT(DISTINCT vt_identity_id)::int AS n FROM membership`))[0];

  return {
    totalNeeds: needs,
    totalChallenges: challenges,
    totalUsers: n(userCount?.n),
    totalOrganizations: orgIds.length,
    definicion: DEFINICION_CONTEOS_PLATAFORMA,
  };
}

/**
 * Lista organizaciones (solo PLATFORM_ADMIN).
 * Opcional: paginación.
 */
export async function listOrganizationsAdmin(
  tx: Tx,
  page: number = 1,
  limit: number = 10,
): Promise<PaginatedResponse<AdminOrgDto> & { clasificacion: typeof CLASIFICACION_TABLA_DE_PLATAFORMA }> {
  if (page < 1) page = 1;
  if (limit < 1 || limit > 100) limit = 10;

  const offset = (page - 1) * limit;

  const totalRes = rows(await tx.query(`SELECT COUNT(*)::int AS n FROM organization`))[0];
  const total = n(totalRes?.n);

  const orgsRes = await tx.query(
    `SELECT
       o.id,
       o.legal_name,
       o.kind,
       COUNT(DISTINCT m.id) FILTER (WHERE m.status = 'active')::int AS total_members
     FROM organization o
     LEFT JOIN membership m ON m.organization_id = o.id
     GROUP BY o.id
     ORDER BY o.legal_name
     LIMIT $1 OFFSET $2`,
    [limit, offset],
  );

  // `need` lleva FORCE RLS por organización: unida aquí sin inquilino, cada fila
  // salía con 0 necesidades aunque las tuviera (#286, H-71-08; medido el
  // 01-10-2026: suma 0 con 55 en la base). Mismo arreglo que
  // `calculatePlatformMetrics`: se cuenta organización por organización con el
  // inquilino fijado sólo en esta transacción, sin saltarse la RLS.
  const crudas: { organizationId: string; organizationName: string; kind: string; miembros: number; necesidades: number }[] = [];
  for (const r of rows(orgsRes)) {
    const orgId = String(r.id);
    await tx.query(`SELECT set_config('vt.organization_id', $1, true)`, [orgId]);
    const needs = rows(
      await tx.query(`SELECT COUNT(*)::int AS n FROM need WHERE organization_id = $1`, [orgId]),
    )[0];
    crudas.push({
      organizationId: orgId,
      organizationName: String(r.legal_name),
      kind: String(r.kind),
      miembros: n(r.total_members),
      necesidades: n(needs?.n),
    });
  }
  await tx.query(`SELECT set_config('vt.organization_id', '', true)`);

  // #282 (dueño, 06-10-2026): bajo k, null. Sin complemento; ver la cabecera
  // de `CLASIFICACION_TABLA_DE_PLATAFORMA`.
  const k = umbralSmallN(process.env);
  const data: AdminOrgDto[] = crudas.map((c) => ({
    organizationId: c.organizationId,
    organizationName: c.organizationName,
    kind: c.kind,
    totalMembers: celdaPublicable(c.miembros, k),
    totalNeeds: celdaPublicable(c.necesidades, k),
  }));

  return {
    data,
    meta: { total, page, limit },
    clasificacion: CLASIFICACION_TABLA_DE_PLATAFORMA,
  };
}

/**
 * Auditoría de membresías de todas las organizaciones (solo PLATFORM_ADMIN).
 * Lista todas las membresías con detalles de auditoría.
 */
export async function auditMemberships(
  tx: Tx,
  page: number = 1,
  limit: number = 10,
): Promise<PaginatedResponse<Record<string, unknown>>> {
  if (page < 1) page = 1;
  if (limit < 1 || limit > 100) limit = 10;

  const offset = (page - 1) * limit;

  const totalRes = rows(await tx.query(`SELECT COUNT(*)::int AS n FROM membership`))[0];
  const total = n(totalRes?.n);

  const membershipsRes = await tx.query(
    `SELECT
       m.id,
       m.vt_identity_id,
       m.organization_id,
       o.legal_name,
       p.full_name,
       m.role,
       m.status,
       m.valid_from,
       m.valid_until
     FROM membership m
     JOIN organization o ON o.id = m.organization_id
     JOIN vt_identity vi ON vi.id = m.vt_identity_id
     JOIN person p ON p.id = vi.person_id
     ORDER BY m.valid_from DESC
     LIMIT $1 OFFSET $2`,
    [limit, offset],
  );

  const data = rows(membershipsRes).map((r) => ({
    membershipId: String(r.id),
    vtIdentityId: String(r.vt_identity_id),
    organizationId: String(r.organization_id),
    organizationName: String(r.legal_name),
    fullName: String(r.full_name),
    role: String(r.role),
    status: String(r.status),
    validFrom: r.valid_from instanceof Date ? r.valid_from.toISOString() : String(r.valid_from),
    validUntil: r.valid_until
      ? r.valid_until instanceof Date
        ? r.valid_until.toISOString()
        : String(r.valid_until)
      : null,
  }));

  return {
    data,
    meta: { total, page, limit },
  };
}

/**
 * Contar membresías activas por organización (para /indicators).
 * Bajo RLS del contexto.
 */
export async function countActiveMemberships(tx: Tx, ctx: RequestContext): Promise<number> {
  return withTenantContext(tx, ctx, async (t) => {
    const res = rows(
      await t.query(
        `SELECT COUNT(DISTINCT m.id)::int AS n
         FROM membership m
         WHERE m.status = 'active' AND m.organization_id = $1`,
        [ctx.organizationId],
      ),
    )[0];
    return n(res?.n);
  });
}

/**
 * Contar necesidades activas por organización (para /indicators).
 * Bajo RLS del contexto.
 */
export async function countActiveNeeds(tx: Tx, ctx: RequestContext): Promise<number> {
  return withTenantContext(tx, ctx, async (t) => {
    const res = rows(
      await t.query(
        `SELECT COUNT(*)::int AS n
         FROM need
         WHERE organization_id = $1 AND status != 'archived'`,
        [ctx.organizationId],
      ),
    )[0];
    return n(res?.n);
  });
}
