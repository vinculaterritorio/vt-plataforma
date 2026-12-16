/**
 * Puente colaborativo M07 · B5 (D24).
 *
 * (a) Anclar tesis/memorias a desafío con invitación vigente — vive en
 *     `exigirAnclaPropiaOParticipada` + función 0136.
 * (b) Proponer proyecto colaborativo reutilizando project + project_organization.
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withTenantContext, withInvitationContext, type Tx } from "@vt/auth";
import {
  crearProyecto,
  sumarOrganizacion,
  PAPELES_DE_ORGANIZACION,
} from "../projects/project.service";
import { ES_UUID } from "../../common/uuid";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

const validacion = (m: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, m);
};

export type PropuestaColaborativaInput = {
  challengeId?: string;
  title?: string;
  summary?: string;
  partnerOrganizationId?: string;
  partnerRole?: string;
};

/**
 * Crea un proyecto (opcionalmente anclado al desafío) y suma a la contraparte.
 * Si quien propone es invitada, declara alcance de invitación para que el
 * desafío ajeno sea visible al INSERT (0089).
 */
export const proponerProyectoColaborativo = async (
  tx: Tx,
  ctx: RequestContext,
  input: PropuestaColaborativaInput,
): Promise<{ project: Row; partnerOrganizationId: string; partnerRole: string }> => {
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
  if (!(PAPELES_DE_ORGANIZACION as readonly string[]).includes(partnerRole)) {
    validacion(
      `El papel "${partnerRole}" no existe. Válidos: ${PAPELES_DE_ORGANIZACION.join(", ")}.`,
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
      // Confirma que con alcance de invitación el desafío se lee (0089).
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

  const crear = async () =>
    crearProyecto(tx, ctx, {
      title,
      summary: input.summary,
      challengeId: challengeId ?? undefined,
    });

  // withTenantContext no limpia vt.alcance; se fija invitacion antes del SELECT
  // interno de crearProyecto cuando quien propone es la invitada.
  const project = usarAlcanceInvitacion
    ? await withInvitationContext(tx, ctx, async () => crear())
    : await crear();

  await sumarOrganizacion(
    tx,
    ctx,
    String(project.id),
    partnerOrganizationId,
    partnerRole,
  );

  return {
    project,
    partnerOrganizationId,
    partnerRole,
  };
};
