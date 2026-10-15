/**
 * La relación de observación del gobierno regional — #355, interina I-29 del
 * concilio del 15-10-2026 (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_355_314.md`,
 * §1), migración 0112.
 *
 * La otorga y la revoca SÓLO la administración de la plataforma: estas
 * funciones corren dentro de `enPlataforma` (alcance `plataforma` + identidad
 * en `platform_admin`), y la base lo exige por su cuenta (RLS forzada de
 * `regional_observation`). El `organizationId` es el de la RUTA, nombrado por
 * quien administra, nunca una autoridad del cliente sobre su propio contexto
 * (ADR-026).
 *
 * Lo que la base garantiza y aquí se pregunta ANTES, para responder «qué pasó
 * y qué hacer» en vez de un 500 del motor:
 *   · la organización existe (404);
 *   · es `kind = 'estado'` (409): una universidad, una empresa o la Secretaría
 *     Técnica no observan;
 *   · declara región (409): la región se FIJA en la relación, copiada de la
 *     ficha de la organización (`btrim(organization.region)`), y cambiar la
 *     ficha después no mueve la ventana (CONTRA);
 *   · no tiene otra relación vigente (409, otorgar) o sí la tiene (409, revocar);
 *   · ninguna OTRA organización observa ya esa región (409, otorgar): un solo
 *     observador por región, decisión interina del concilio (H8 del CONTRA de
 *     la pieza c, 15-10-2026). Se compara `lower(btrim(region))` y se decide
 *     bajo un candado de transacción por región, para que dos otorgamientos
 *     simultáneos a dos organismos de la misma región no pasen los dos. La
 *     base (0112) no lo impone: es una regla del servicio, y revocar la
 *     decisión es borrar esta comprobación.
 * El sello (`granted_by`, `revoked_by`) es `vt_current_identity()`: la identidad
 * de la sesión, que fija `withPlatformContext`. No viaja en el cuerpo.
 */
import { type Tx } from "@vt/auth";

export interface RelacionDeObservacion {
  regionalObservationId: string;
  organizationId: string;
  region: string;
  grantedAt: string;
  revokedAt: string | null;
}

/** Por qué no se pudo: lo traduce el controlador a 404 o 409 con su frase. */
export type MotivoDeRechazo =
  | "no_existe"
  | "no_es_del_estado"
  | "sin_region"
  | "ya_observa"
  | "region_observada"
  | "no_observa";

export class RechazoDeObservacion extends Error {
  constructor(
    readonly motivo: MotivoDeRechazo,
    readonly tipo: string | null = null,
    /** Sólo en `region_observada`: la región que ya tiene observador, para la frase. */
    readonly region: string | null = null,
  ) {
    super(motivo);
  }
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Fila = Record<string, unknown>;
const filas = (r: unknown): Fila[] =>
  (Array.isArray(r) ? r : ((r as { rows?: unknown[] } | null)?.rows ?? [])) as Fila[];

const comoRelacion = (f: Fila): RelacionDeObservacion => ({
  regionalObservationId: String(f.id),
  organizationId: String(f.observer_organization_id),
  region: String(f.region),
  grantedAt: new Date(String(f.granted_at)).toISOString(),
  revokedAt: f.revoked_at == null ? null : new Date(String(f.revoked_at)).toISOString(),
});

/** La organización, si existe: su tipo y su región declarada (sin espacios de borde). */
async function laOrganizacion(tx: Tx, organizationId: string) {
  if (!ES_UUID.test(organizationId)) throw new RechazoDeObservacion("no_existe");
  const org = filas(
    await tx.query(`SELECT kind, NULLIF(btrim(region), '') AS region FROM organization WHERE id = $1`, [
      organizationId,
    ]),
  )[0];
  if (!org) throw new RechazoDeObservacion("no_existe");
  return { tipo: String(org.kind), region: org.region == null ? null : String(org.region) };
}

const vigente = async (tx: Tx, organizationId: string): Promise<Fila | undefined> =>
  filas(
    await tx.query(
      `SELECT id, observer_organization_id, region, granted_at, revoked_at
         FROM regional_observation
        WHERE observer_organization_id = $1 AND revoked_at IS NULL`,
      [organizationId],
    ),
  )[0];

/** El código SQLSTATE de un error de pg, si lo es. */
const sqlstate = (e: unknown): string | undefined =>
  typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : undefined;

/**
 * Otorga la relación: la organización pasa a observar la región que declara.
 * Corre con el alcance de plataforma ya declarado.
 */
export async function otorgarObservacion(tx: Tx, organizationId: string): Promise<RelacionDeObservacion> {
  const org = await laOrganizacion(tx, organizationId);
  if (org.tipo !== "estado") throw new RechazoDeObservacion("no_es_del_estado", org.tipo);
  if (org.region === null) throw new RechazoDeObservacion("sin_region");
  if (await vigente(tx, organizationId)) throw new RechazoDeObservacion("ya_observa");
  /*
   * Un solo observador por región. El candado es por región normalizada y
   * dura hasta el fin de la transacción: el segundo otorgamiento simultáneo
   * espera aquí y, al seguir, ve la relación del primero.
   */
  await tx.query(`SELECT pg_advisory_xact_lock(hashtext('vt.regional_observation:' || lower(btrim($1::text))))`, [
    org.region,
  ]);
  const otra = filas(
    await tx.query(
      `SELECT region FROM regional_observation
        WHERE revoked_at IS NULL
          AND lower(btrim(region)) = lower(btrim($1::text))
          AND observer_organization_id <> $2`,
      [org.region, organizationId],
    ),
  )[0];
  if (otra) throw new RechazoDeObservacion("region_observada", null, String(otra.region));
  try {
    const fila = filas(
      await tx.query(
        `INSERT INTO regional_observation (observer_organization_id, region, granted_by)
         SELECT o.id, btrim(o.region), vt_current_identity()
           FROM organization o
          WHERE o.id = $1
         RETURNING id, observer_organization_id, region, granted_at, revoked_at`,
        [organizationId],
      ),
    )[0];
    if (!fila) throw new RechazoDeObservacion("no_existe");
    return comoRelacion(fila);
  } catch (e) {
    // Dos administraciones a la vez: la segunda choca con el índice de una vigente.
    if (sqlstate(e) === "23505") throw new RechazoDeObservacion("ya_observa");
    throw e;
  }
}

/**
 * Lo que la ficha de administración necesita para pintar la sección (#355,
 * pieza c): la relación VIGENTE, si la hay, y la región que se fijaría al
 * otorgarla (`btrim(organization.region)`, la misma que copia
 * `otorgarObservacion`). No es la región que enseña la ficha pública, que la
 * resuelve el catálogo por comuna: si la pantalla usara ésa, ofrecería otorgar
 * a una organización que el API rechaza con «no declara región».
 * Sólo identificadores, región y fechas; quién otorgó no viaja.
 */
export interface EstadoDeObservacion {
  current: RelacionDeObservacion | null;
  declaredRegion: string | null;
}

export async function leerObservacion(tx: Tx, organizationId: string): Promise<EstadoDeObservacion> {
  const org = await laOrganizacion(tx, organizationId);
  const actual = await vigente(tx, organizationId);
  return { current: actual ? comoRelacion(actual) : null, declaredRegion: org.region };
}

/** Revoca la relación vigente. No se borra: queda la historia. */
export async function revocarObservacion(tx: Tx, organizationId: string): Promise<RelacionDeObservacion> {
  await laOrganizacion(tx, organizationId);
  const actual = await vigente(tx, organizationId);
  if (!actual) throw new RechazoDeObservacion("no_observa");
  const fila = filas(
    await tx.query(
      `UPDATE regional_observation
          SET revoked_at = now(), revoked_by = vt_current_identity()
        WHERE id = $1 AND revoked_at IS NULL
       RETURNING id, observer_organization_id, region, granted_at, revoked_at`,
      [actual.id],
    ),
  )[0];
  // Otra administración la revocó entre la lectura y la escritura.
  if (!fila) throw new RechazoDeObservacion("no_observa");
  return comoRelacion(fila);
}
