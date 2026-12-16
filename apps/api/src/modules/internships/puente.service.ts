/**
 * Puente colaborativo M07 · B5 (D24).
 *
 * Validación y alcance de invitación. Crear el proyecto y sumar la contraparte
 * lo orquesta el controlador con el módulo projects (ADR-001: sin import cruzado).
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withTenantContext, withInvitationContext, type Tx } from "@vt/auth";
import { ES_UUID } from "../../common/uuid";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

const validacion = (m: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, m);
};

/** Papeles admitidos al sumar contraparte (espejo de projects; el servicio lo revalida). */
export const PAPELES_COLABORATIVOS = [
  "coejecutora",
  "beneficiaria",
  "financiadora",
  "colaboradora",
] as const;

export type PropuestaColaborativaInput = {
  challengeId?: string;
  title?: string;
  summary?: string;
  partnerOrganizationId?: string;
  partnerRole?: string;
};

export type PropuestaValidada = {
  title: string;
  summary?: string;
  challengeId: string | null;
  partnerOrganizationId: string;
  partnerRole: string;
  usarAlcanceInvitacion: boolean;
};

/** Valida entrada y, si hay desafío ajeno, confirma invitación vigente. */
export const validarPropuestaColaborativa = async (
  tx: Tx,
  ctx: RequestContext,
  input: PropuestaColaborativaInput,
): Promise<PropuestaValidada> => {
  const title = String(input.title ?? "").trim();
  if (!title) validacion("El proyecto colaborativo necesita un título.");

  const challengeId =
    input.challengeId == null || input.challengeId === ""
      ? null
      : String(input.challengeId);
  if (challengeId && !ES_UUID.test(challengeId)) {
    validacion("El identificador del desafío no es válido.");
  }

  const partnerOrganizationId = String(input.partnerOrganizationId ?? "").trim();
  if (!partnerOrganizationId || !ES_UUID.test(partnerOrganizationId)) {
    validacion("Indica la organización con la que quieres colaborar.");
  }
  if (partnerOrganizationId === ctx.organizationId) {
    validacion("La contraparte tiene que ser otra organización.");
  }

  const partnerRole = String(input.partnerRole ?? "colaboradora").trim();
  if (!(PAPELES_COLABORATIVOS as readonly string[]).includes(partnerRole)) {
    validacion(
      `El papel "${partnerRole}" no existe. Válidos: ${PAPELES_COLABORATIVOS.join(", ")}.`,
    );
  }

  let usarAlcanceInvitacion = false;
  if (challengeId) {
    const propia = await withTenantContext(tx, ctx, async (t) =>
      rows(
        await t.query(
          `SELECT 1 FROM challenge WHERE id = $1 AND organization_id = $2`,
          [challengeId, ctx.organizationId],
        ),
      ),
    );
    if (propia.length === 0) {
      const okInv = await withTenantContext(tx, ctx, async (t) =>
        rows(
          await t.query(
            `SELECT 1 FROM collaboration_invitation i
              WHERE i.challenge_id = $1
                AND i.invited_organization_id = $2
                AND i.organization_id IS DISTINCT FROM i.invited_organization_id
                AND vt_invitacion_vigente(i.status, i.expires_at)`,
            [challengeId, ctx.organizationId],
          ),
        ),
      );
      if (okInv.length === 0) {
        throw new DomainError(
          ErrorCodes.NOT_FOUND,
          "El desafío no existe o no está disponible.",
        );
      }
      const visible = await withInvitationContext(tx, ctx, async (t) =>
        rows(await t.query(`SELECT 1 FROM challenge WHERE id = $1`, [challengeId])),
      );
      if (visible.length === 0) {
        throw new DomainError(
          ErrorCodes.NOT_FOUND,
          "El desafío no existe o no está disponible.",
        );
      }
      usarAlcanceInvitacion = true;
    }
  }

  return {
    title,
    ...(input.summary !== undefined ? { summary: input.summary } : {}),
    challengeId,
    partnerOrganizationId,
    partnerRole,
    usarAlcanceInvitacion,
  };
};
