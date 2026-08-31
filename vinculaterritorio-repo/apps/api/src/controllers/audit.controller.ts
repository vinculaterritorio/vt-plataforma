/**
 * AuditController — S-008.
 * GET /audit/{subjectType}/{subjectId}: historial de negocio (WF-10).
 * Append-only; sin logs técnicos.
 */
import { Controller, Get, Param, Req, BadRequestException, NotFoundException } from "@nestjs/common";
import { Request } from "express";
import type { RequestContext } from "@vt/contracts";

interface MockAuditEvent {
  eventType: string;
  actorDisplayName: string | null;
  performedByAi: boolean;
  occurredAt: string;
  detail: Record<string, unknown>;
  organizationId: string;
  subjectType: string;
  subjectId: string;
}

const mockAuditEvents: MockAuditEvent[] = [];

@Controller("audit")
export class AuditController {
  @Get(":subjectType/:subjectId")
  async getAuditHistory(
    @Param("subjectType") subjectType: "need" | "challenge",
    @Param("subjectId") subjectId: string,
    @Req() req: Request,
  ) {
    const ctx: RequestContext | undefined = (req as any).context;

    if (!ctx) {
      throw new BadRequestException({
        error: {
          code: "VT_AUTH_REQUIRED",
          message: "Sesión requerida.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    // FIXME: verificar que el recurso (need/challenge) exista y pertenezca a la organización
    // Por ahora, retornar eventos mock filtrados

    if (!["need", "challenge"].includes(subjectType)) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message: "subjectType debe ser 'need' o 'challenge'",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    const events = mockAuditEvents.filter(
      (e) =>
        e.organizationId === ctx.organizationId &&
        e.subjectType === subjectType &&
        e.subjectId === subjectId,
    );

    if (events.length === 0) {
      // TODO: decidir si retornar array vacío o 404
      // Por ahora retornar array vacío (más compatible con cliente)
    }

    return events.map((e) => ({
      eventType: e.eventType,
      actorDisplayName: e.actorDisplayName,
      performedByAi: e.performedByAi,
      occurredAt: e.occurredAt,
      detail: e.detail,
    }));
  }

  /**
   * Registra un evento de auditoría (para uso interno).
   */
  static recordEvent(event: MockAuditEvent) {
    mockAuditEvents.push(event);
  }

  /**
   * Limpia eventos (para tests).
   */
  static clearEvents() {
    mockAuditEvents.length = 0;
  }
}
