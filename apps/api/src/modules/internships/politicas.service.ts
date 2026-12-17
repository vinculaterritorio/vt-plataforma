/**
 * Políticas M07 (#477) — fila única `internship_policy`.
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import type { Tx } from "@vt/auth";

export type InternshipPolicy = {
  allowUniversityApply: boolean;
  allowCompanyRegister: boolean;
  allowStudentApply: boolean;
  openMarketWithoutFramework: boolean;
  requireFrameworkForDirectedSlots: boolean;
  updatedAt: string | null;
};

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

const instanteIso = (v: unknown): string | null => {
  if (v == null || v === "") return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "string") {
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : new Date(t).toISOString();
  }
  return null;
};

const comoPolitica = (f: Row): InternshipPolicy => ({
  allowUniversityApply: Boolean(f.allow_university_apply),
  allowCompanyRegister: Boolean(f.allow_company_register),
  allowStudentApply: Boolean(f.allow_student_apply),
  openMarketWithoutFramework: Boolean(f.open_market_without_framework),
  requireFrameworkForDirectedSlots: Boolean(f.require_framework_for_directed_slots),
  updatedAt: instanteIso(f.updated_at),
});

/** Lectura: flags del producto (cualquier tx del runtime). */
export const leerPoliticas = async (tx: Tx): Promise<InternshipPolicy> => {
  const fila = rows(await tx.query(`SELECT * FROM internship_policy WHERE id = 1`))[0];
  if (!fila) {
    throw new DomainError(
      ErrorCodes.CONFLICT,
      "Faltan las políticas de prácticas: aplica la migración 0137.",
    );
  }
  return comoPolitica(fila);
};

export type PoliticaPatch = Partial<{
  allowUniversityApply: boolean;
  allowCompanyRegister: boolean;
  allowStudentApply: boolean;
  openMarketWithoutFramework: boolean;
  requireFrameworkForDirectedSlots: boolean;
}>;

/** Escritura: llamar dentro de `enPlataforma` (RLS exige platform_admin). */
export const actualizarPoliticas = async (
  tx: Tx,
  ctx: RequestContext,
  patch: PoliticaPatch,
): Promise<InternshipPolicy> => {
  if (!ctx.platformAdmin) {
    throw new DomainError(
      ErrorCodes.AUTH_FORBIDDEN,
      "Sólo quien administra la plataforma puede cambiar las políticas de prácticas.",
    );
  }
  const actual = await leerPoliticas(tx);
  const next = {
    allowUniversityApply: patch.allowUniversityApply ?? actual.allowUniversityApply,
    allowCompanyRegister: patch.allowCompanyRegister ?? actual.allowCompanyRegister,
    allowStudentApply: patch.allowStudentApply ?? actual.allowStudentApply,
    openMarketWithoutFramework:
      patch.openMarketWithoutFramework ?? actual.openMarketWithoutFramework,
    requireFrameworkForDirectedSlots:
      patch.requireFrameworkForDirectedSlots ?? actual.requireFrameworkForDirectedSlots,
  };
  const fila = rows(
    await tx.query(
      `UPDATE internship_policy
          SET allow_university_apply = $1,
              allow_company_register = $2,
              allow_student_apply = $3,
              open_market_without_framework = $4,
              require_framework_for_directed_slots = $5,
              updated_at = now(),
              updated_by = $6
        WHERE id = 1
        RETURNING *`,
      [
        next.allowUniversityApply,
        next.allowCompanyRegister,
        next.allowStudentApply,
        next.openMarketWithoutFramework,
        next.requireFrameworkForDirectedSlots,
        ctx.identityId,
      ],
    ),
  )[0];
  if (!fila) {
    throw new DomainError(
      ErrorCodes.AUTH_FORBIDDEN,
      "No se pudieron guardar las políticas de prácticas.",
    );
  }
  return comoPolitica(fila);
};

export const MENSAJE_CANAL_UNIVERSIDAD_APAGADO =
  "La postulación por la universidad está desactivada en las políticas de la plataforma.";

export const MENSAJE_CANAL_EMPRESA_APAGADO =
  "El registro de prácticas por la empresa está desactivado en las políticas de la plataforma.";

export const MENSAJE_CANAL_ESTUDIANTE_APAGADO =
  "La postulación directa del estudiante está desactivada en las políticas de la plataforma.";
