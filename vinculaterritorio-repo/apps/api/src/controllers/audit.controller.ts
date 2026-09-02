/**
 * AuditController — S-008. Contrato: openapi.yaml /audit/{subjectType}/{subjectId}.
 * T-03: lee audit_event de PostgreSQL (append-only; vt_app_runtime no tiene
 * UPDATE/DELETE — 0003:22). No existe "clearEvents": la evidencia no se limpia.
 * Wire sin actorDisplayName (CB2-7) y detail de solo IDs/códigos
 * (data/privacidad.md §2.2). RLS filtra por el tenant activo.
 */
import { Controller, Get, Param, Req, BadRequestException } from "@nestjs/common";
import { Request } from "express";
import { withTx } from "@vt/auth";
import { listarEventos } from "../modules/audit/audit.service";
import { isUuid } from "../db/membership.repository";
import { RequirePolicy } from "../guards/policy.guard";
import { domainCtx, toAuditEventDto } from "./support";

@Controller("audit")
export class AuditController {
  @Get(":subjectType/:subjectId")
  @RequirePolicy("audit.view")
  async getAuditHistory(
    @Param("subjectType") subjectType: string,
    @Param("subjectId") subjectId: string,
    @Req() req: Request,
  ) {
    const ctx = await domainCtx(req);

    if (subjectType !== "need" && subjectType !== "challenge") {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message: "subjectType debe ser 'need' o 'challenge'.",
          correlationId: (req as unknown as { correlationId?: string }).correlationId || "",
        },
      });
    }

    // Un uuid malformado no puede existir: historial vacío, sin tocar PG.
    if (!isUuid(subjectId)) return [];

    const rows = await withTx((tx) => listarEventos(tx, ctx, subjectType, subjectId));
    return rows.map(toAuditEventDto);
  }
}
