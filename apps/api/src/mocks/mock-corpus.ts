/**
 * Corpus territorial C1 Ñuble/Biobío — UUIDs deterministas del seed (data/roles.md §3).
 *
 * Y VT-TST-DAT-001 (P0), «usar prioritariamente datos sintéticos o controlados en
 * pruebas no productivas»: este corpus es esa decisión. Personas, organizaciones
 * y membresías inventadas, con identificadores deterministas para que una prueba
 * pueda afirmar sobre ellos. En el repositorio no hay un solo dato de persona
 * real.
 * T-03: el runtime YA NO lee membresías de aquí — la fuente es PostgreSQL
 * (db/seed-dev.sql + vista active_membership). Este archivo queda como fuente
 * única de UUIDs para seed y tests, y como forma wire ContextOption.
 *
 * Convención UUID: 00000000-0000-4000-8000-0000000000NN
 *   NN 01..06 = organizaciones · NN 11..17 = membresías (ver db/seed-dev.sql
 *   para person 21..23 · vt_identity 31..33 · authentication_identity 41..43 ·
 *   needs del arnés 51..52).
 *
 * Roles: SOLO el catálogo canónico de data/roles.md §1
 *   gestor_institucional | gestor_regional | representante_empresarial
 * (contrato de no-regresión roles.md §4: jamás "admin"/"member").
 */

export type CatalogRole =
  | "gestor_institucional"
  | "gestor_regional"
  | "representante_empresarial";

/** Forma wire ContextOption (openapi.yaml components/schemas/ContextOption). */
export interface ContextOptionDto {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  /** `organization.kind` (#333): universidad | empresa | estado | operador. */
  organizationKind?: string;
  role: string;
  /** Brecha B-01: aún no hay entidad ecosystem → siempre null. */
  ecosystemId: string | null;
  ecosystemName: string | null;
}

// Organizaciones (roles.md §3, db/seed-dev.sql)
export const ORG_UNACH = "00000000-0000-4000-8000-000000000001"; // Universidad Adventista de Chile
export const ORG_ST_NUBLE = "00000000-0000-4000-8000-000000000002"; // Secretaría Técnica Ñuble
export const ORG_ANDES_SPA = "00000000-0000-4000-8000-000000000003"; // Consultora Andes SpA
export const ORG_AGRICOLA_LAS_VEGAS = "00000000-0000-4000-8000-000000000004"; // Agrícola Las Vegas Ltda.
export const ORG_UBB = "00000000-0000-4000-8000-000000000005"; // Universidad del Biobío
/** #005 (T001): organización TERRITORIAL del corpus, sobre la comuna real CUT 16101 (Chillán). */
export const ORG_TERRITORIAL_CHILLAN = "00000000-0000-4000-8000-000000000006"; // Corporación Territorial de Chillán

// Membresías (roles.md §3, db/seed-dev.sql). María multi-membresía (WF-02);
// la de Consultora Andes está REVOKED (fixture 403 VT_CONTEXT_INVALID).
//
// #333 (migración 0085, decisión interina I-4: rol y tipo de organización van
// atados). CUMPLEN la regla: …011 (gestor_institucional en una universidad),
// …012 (gestor_regional en un operador), …014 (representante_empresarial en
// una empresa) y …015 (gestor_institucional en una universidad).
//
// NO la cumplen, y el seed las planta a propósito como filas ANTERIORES a la
// regla (ver el bloque «Filas anteriores a la regla» de db/seed-dev.sql):
//   · …013  gestor_institucional REVOCADA en Consultora Andes, una empresa;
//   · …016  representante_empresarial ACTIVA en la UnACh, una universidad.
// Sirven para probar qué pasa con ese legado. Con …016 ya NO se registra una
// necesidad: quien necesite a alguien que registre usa a Rodrigo (…014).
export const MEMBERSHIP_MARIA_UNACH = "00000000-0000-4000-8000-000000000011";
export const MEMBERSHIP_MARIA_ST_NUBLE = "00000000-0000-4000-8000-000000000012";
export const MEMBERSHIP_MARIA_ANDES_REVOKED = "00000000-0000-4000-8000-000000000013";
export const MEMBERSHIP_RODRIGO_AGRICOLA = "00000000-0000-4000-8000-000000000014";
export const MEMBERSHIP_CARLA_UBB = "00000000-0000-4000-8000-000000000015";
/** ANTERIOR a la regla de #333: no registra necesidades, no se reactiva ni se traspasa. */
export const MEMBERSHIP_MARIA_UNACH_REPRESENTANTE = "00000000-0000-4000-8000-000000000016";
/** #005 (T001): gestor_regional en la organización territorial …006 — registra por el canal. */
export const MEMBERSHIP_CARLA_CHILLAN = "00000000-0000-4000-8000-000000000017";

// Needs literales del arnés (mem-db.ts:65-67 → db/seed-dev.sql)
/** ANTERIOR a la regla de #333: es de una universidad. Se lee y se edita; no se puede crear otra así. */
export const NEED_FRAMBUESA_UNACH = "00000000-0000-4000-8000-000000000051";
export const NEED_MIEL_AGRICOLA = "00000000-0000-4000-8000-000000000052";

/**
 * Sub del mock OIDC local (:9090). En el seed se divide en el primer '|'
 * según DDL 0001: provider='google-oauth2', subject=... (fixture, no S-002).
 * NOTA T-10 (CB2-3): el identityId del wire es hoy este sub.
 */
export const MARIA_SUB = "google-oauth2|123456";
export const RODRIGO_SUB = "google-oauth2|rodrigo";
export const CARLA_SUB = "google-oauth2|carla";

/** uuid de vt_identity (seed 031..033). La sesión PG (0008) exige este id, no el sub. */
export const MARIA_VT_IDENTITY = "00000000-0000-4000-8000-000000000031";
export const RODRIGO_VT_IDENTITY = "00000000-0000-4000-8000-000000000032";
export const CARLA_VT_IDENTITY = "00000000-0000-4000-8000-000000000033";
