/**
 * Marco de prácticas univ↔empresa — M07 (#478).
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import type { Tx } from "@vt/auth";
import { withTenantContext } from "@vt/auth";
import { leerPoliticas } from "./politicas.service";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);
const ES_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const validacion = (m: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, m);
};

export const MENSAJE_MARCO_REQUERIDO =
  "Ese cupo o esa oportunidad dirigida exige un marco de prácticas vigente entre la universidad y la empresa.";

export const MENSAJE_MERCADO_CERRADO =
  "El mercado abierto sin marco está desactivado: sólo se muestran oportunidades propias o con marco vigente.";

export type MarcoInput = {
  universityOrganizationId?: string;
  companyOrganizationId?: string;
  agreementId?: string | null;
  notes?: string | null;
  status?: string;
};

const exigirParte = (ctx: RequestContext) => {
  if (!ctx.organizationId) {
    throw new DomainError(
      ErrorCodes.AUTH_FORBIDDEN,
      "Hay que elegir una organización para gestionar marcos de prácticas.",
    );
  }
  if (ctx.organizationKind !== "universidad" && ctx.organizationKind !== "empresa") {
    throw new DomainError(
      ErrorCodes.AUTH_FORBIDDEN,
      "Sólo una universidad o una empresa registra un marco de prácticas.",
    );
  }
};

/** ¿Hay marco vigente entre univ y empresa? */
export const hayMarcoVigente = async (
  tx: Tx,
  universityOrganizationId: string,
  companyOrganizationId: string,
): Promise<boolean> => {
  const fila = rows(
    await tx.query(
      `SELECT 1 FROM internship_framework
        WHERE university_organization_id = $1
          AND company_organization_id = $2
          AND status = 'vigente'
        LIMIT 1`,
      [universityOrganizationId, companyOrganizationId],
    ),
  )[0];
  return Boolean(fila);
};

export const listarMarcos = async (tx: Tx, ctx: RequestContext): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirParte(ctx);
    return rows(
      await t.query(
        `SELECT f.*,
                u.legal_name AS university_name,
                e.legal_name AS company_name
           FROM internship_framework f
           JOIN organization u ON u.id = f.university_organization_id
           JOIN organization e ON e.id = f.company_organization_id
          ORDER BY f.updated_at DESC`,
      ),
    );
  });

export const crearMarco = async (
  tx: Tx,
  ctx: RequestContext,
  input: MarcoInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirParte(ctx);
    let univ = String(input.universityOrganizationId ?? "").trim();
    let emp = String(input.companyOrganizationId ?? "").trim();
    if (ctx.organizationKind === "universidad") {
      univ = String(ctx.organizationId);
      if (!emp || !ES_UUID.test(emp)) validacion("Indica la empresa del marco.");
    } else {
      emp = String(ctx.organizationId);
      if (!univ || !ES_UUID.test(univ)) validacion("Indica la universidad del marco.");
    }
    if (univ === emp) validacion("El marco une dos organizaciones distintas.");

    const kinds = rows(
      await t.query(
        `SELECT id, kind FROM organization WHERE id = ANY($1::uuid[])`,
        [[univ, emp]],
      ),
    );
    const kindUniv = kinds.find((k) => String(k.id) === univ)?.kind;
    const kindEmp = kinds.find((k) => String(k.id) === emp)?.kind;
    if (kindUniv !== "universidad") validacion("La universidad del marco no es válida.");
    if (kindEmp !== "empresa") validacion("La empresa del marco no es válida.");

    const status = input.status ?? "vigente";
    if (!["borrador", "vigente", "terminado"].includes(status)) {
      validacion("El estado del marco es borrador, vigente o terminado.");
    }
    const agreementId = input.agreementId?.trim() || null;
    if (agreementId && !ES_UUID.test(agreementId)) {
      validacion("El convenio enlazado no es válido.");
    }

    const creada = rows(
      await t.query(
        `INSERT INTO internship_framework
           (university_organization_id, company_organization_id, agreement_id,
            status, notes, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [univ, emp, agreementId, status, input.notes?.trim() || null, ctx.identityId],
      ),
    )[0];
    if (!creada) {
      throw new DomainError(ErrorCodes.CONFLICT, "No se pudo crear el marco de prácticas.");
    }
    const fila = rows(
      await t.query(
        `SELECT f.*,
                u.legal_name AS university_name,
                e.legal_name AS company_name
           FROM internship_framework f
           JOIN organization u ON u.id = f.university_organization_id
           JOIN organization e ON e.id = f.company_organization_id
          WHERE f.id = $1`,
        [creada.id],
      ),
    )[0];
    return fila!;
  });

export const terminarMarco = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirParte(ctx);
    const fila = rows(
      await t.query(
        `UPDATE internship_framework
            SET status = 'terminado', updated_at = now()
          WHERE id = $1
          RETURNING *`,
        [id],
      ),
    )[0];
    if (!fila) {
      throw new DomainError(ErrorCodes.NOT_FOUND, "Ese marco de prácticas no existe.");
    }
    return fila;
  });

/**
 * Si la oportunidad lleva framework_id (cupo dirigido), exige marco vigente
 * cuando la política lo pide. Sin framework_id = mercado abierto.
 */
export const exigirMarcoSiDirigida = async (
  tx: Tx,
  frameworkId: string | null | undefined,
): Promise<void> => {
  if (!frameworkId) return;
  if (!ES_UUID.test(frameworkId)) validacion("El marco indicado no es válido.");
  const politicas = await leerPoliticas(tx);
  const fila = rows(
    await tx.query(
      `SELECT id, status FROM internship_framework WHERE id = $1`,
      [frameworkId],
    ),
  )[0];
  if (!fila) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      "Ese marco de prácticas no existe o no es visible.",
    );
  }
  if (politicas.requireFrameworkForDirectedSlots && String(fila.status) !== "vigente") {
    throw new DomainError(ErrorCodes.VALIDATION_FAILED, MENSAJE_MARCO_REQUERIDO);
  }
};

/**
 * Condición extra para listados de universidad cuando el mercado abierto está OFF:
 * propias + empresas con marco vigente. Devuelve SQL con placeholders `$n` a partir
 * de `baseParams.length + 1`.
 */
export const condicionMercadoSinMarcoAbierto = async (
  tx: Tx,
  ctx: RequestContext,
  baseParams: unknown[],
  aliasOportunidad = "o",
): Promise<{ sql: string; params: unknown[] }> => {
  if (ctx.organizationKind !== "universidad" || !ctx.organizationId) {
    return { sql: "", params: [] };
  }
  const politicas = await leerPoliticas(tx);
  if (politicas.openMarketWithoutFramework) {
    return { sql: "", params: [] };
  }
  const params = [...baseParams, ctx.organizationId];
  const i = params.length;
  return {
    sql: ` AND (
      ${aliasOportunidad}.organization_id = $${i}
      OR EXISTS (
        SELECT 1 FROM internship_framework f
         WHERE f.university_organization_id = $${i}
           AND f.company_organization_id = ${aliasOportunidad}.organization_id
           AND f.status = 'vigente'
      )
    )`,
    params,
  };
};
