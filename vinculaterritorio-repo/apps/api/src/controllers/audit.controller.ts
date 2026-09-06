/**
 * AuditController — S-008. Historial de negocio de un objeto (WF-10).
 *
 * Lee `audit_event` bajo RLS: la política de tenant decide qué eventos existen para
 * esta sesión, de modo que el historial de otra organización no es «vacío», es
 * inexistente. Antes se filtraba un array en memoria y se devolvía 200 con lista
 * vacía, lo que confirmaba que el objeto existía en alguna parte (contra B3 §33).
 *
 * Append-only: aquí no hay más que lectura.
 */
import { Controller, Get, Param, Req, BadRequestException } from "@nestjs/common";
import { Request } from "express";
import { RequirePolicy } from "../guards/policy.guard";
import * as needService from "../modules/needs/need.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";

const TIPOS = ["need", "challenge"] as const;

@Controller("audit")
export class AuditController {
  @RequirePolicy("audit.view")
  @Get(":subjectType/:subjectId")
  async getAuditHistory(
    @Param("subjectType") subjectType: string,
    @Param("subjectId") subjectId: string,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);

    if (!TIPOS.includes(subjectType as (typeof TIPOS)[number])) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message: "El tipo de elemento debe ser 'need' o 'challenge'.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    const eventos = await enTransaccion((tx) =>
      needService.listarAuditoria(tx, ctx, subjectType, subjectId),
    );

    if (eventos.length === 0) return [];

    return eventos.map((evento) => ({
      eventType: evento.event_type,
      actorDisplayName: evento.actor_name ?? null,
      performedByAi: evento.performed_by_ai,
      occurredAt: evento.occurred_at,
      detail: evento.detail,
    }));
  }
}
