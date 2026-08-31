/**
 * NeedsController — S-005, S-006, S-007.
 * GET /needs: lista (RLS + policy need.view)
 * POST /needs: crear (policy need.create)
 * GET /needs/{id}: detalle (RLS)
 * PATCH /needs/{id}: guardar borrador
 * POST /needs/{id}/actions/structure-with-ai: mock IA
 * POST /needs/{id}/actions/apply-suggestion: audita performed_by_ai
 * POST /needs/{id}/actions/convert: 409 si ya convertido
 */
import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Req,
  Query,
  BadRequestException,
  NotFoundException,
  ConflictException,
  UseGuards,
  HttpCode,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Request } from "express";
import type { RequestContext, NeedDraftInput } from "@vt/contracts";
import * as needService from "../modules/needs/need.service";
import { AuditController } from "./audit.controller";

// Mock in-memory DB para VS-01 (antes de conexión real)
interface MockNeed {
  id: string;
  title: string;
  description: string;
  originalText: string | null;
  territory: string | null;
  status: "draft" | "structured" | "converted" | "archived";
  visibility: "private" | "ecosystem" | "public";
  createdAt: string;
  updatedAt: string;
  organizationId: string;
  createdBy: string;
}

const mockNeeds = new Map<string, MockNeed>();

@Controller("needs")
export class NeedsController {
  @Get()
  async listNeeds(
    @Req() req: Request,
    @Query("status") status?: string,
    @Query("q") q?: string,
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

    // FIXME: consultar DB con RLS
    // Por ahora retornar needs mock filtradas por organización
    const needs = Array.from(mockNeeds.values()).filter(
      (n) => n.organizationId === ctx.organizationId && (!status || n.status === status),
    );

    if (q) {
      return needs.filter((n) => n.title.toLowerCase().includes(q.toLowerCase()));
    }

    return needs;
  }

  @Post()
  @HttpCode(201)
  async createNeed(@Body() input: NeedDraftInput, @Req() req: Request) {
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

    // FIXME: verificar policy need.create
    // Por ahora permitir

    const id = require("crypto").randomUUID();
    const now = new Date().toISOString();

    const need: MockNeed = {
      id,
      title: input.title || "",
      description: input.description || "",
      originalText: input.description || null,
      territory: input.territory || null,
      status: "draft",
      visibility: "private",
      createdAt: now,
      updatedAt: now,
      organizationId: ctx.organizationId,
      createdBy: ctx.identityId,
    };

    mockNeeds.set(id, need);

    // R-05: Auditar creación de necesidad
    AuditController.recordEvent({
      eventType: "Created",
      actorDisplayName: ctx.displayName || null,
      performedByAi: false,
      occurredAt: now,
      detail: {
        needId: id,
        organizationId: ctx.organizationId,
      },
      organizationId: ctx.organizationId,
      subjectType: "need",
      subjectId: id,
    });

    return need;
  }

  @Get(":id")
  async getNeed(@Param("id") id: string, @Req() req: Request) {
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

    const need = mockNeeds.get(id);

    // RLS: solo si pertenece a la organización del contexto
    if (!need || need.organizationId !== ctx.organizationId) {
      throw new NotFoundException({
        error: {
          code: "VT_NOT_FOUND",
          message: "La necesidad no existe o no está disponible.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    return need;
  }

  @Patch(":id")
  async updateNeedDraft(@Param("id") id: string, @Body() input: NeedDraftInput, @Req() req: Request) {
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

    const need = mockNeeds.get(id);

    if (!need || need.organizationId !== ctx.organizationId) {
      throw new NotFoundException({
        error: {
          code: "VT_NOT_FOUND",
          message: "La necesidad no existe o no está disponible.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    // Precondición optimista: verificar expectedVersion si viene en input
    // Por ahora, permitir actualización
    const updated: MockNeed = {
      ...need,
      title: input.title !== undefined ? input.title : need.title,
      description: input.description !== undefined ? input.description : need.description,
      territory: input.territory !== undefined ? input.territory : need.territory,
      updatedAt: new Date().toISOString(),
    };

    mockNeeds.set(id, updated);

    // R-05: Auditar actualización de necesidad
    AuditController.recordEvent({
      eventType: "Updated",
      actorDisplayName: ctx.displayName || null,
      performedByAi: false,
      occurredAt: updated.updatedAt,
      detail: {
        needId: id,
        organizationId: ctx.organizationId,
      },
      organizationId: ctx.organizationId,
      subjectType: "need",
      subjectId: id,
    });

    return updated;
  }

  @Post(":id/actions/structure-with-ai")
  @HttpCode(200)
  async structureWithAi(@Param("id") id: string, @Req() req: Request) {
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

    const need = mockNeeds.get(id);

    if (!need || need.organizationId !== ctx.organizationId) {
      throw new NotFoundException({
        error: {
          code: "VT_NOT_FOUND",
          message: "La necesidad no existe o no está disponible.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    // FIXME: verificar header x-demo-ia-caida para test de degradación
    // Por ahora retornar sugerencias mock
    if ((req as any).headers["x-demo-ia-caida"] === "1") {
      throw new ServiceUnavailableException({
        error: {
          code: "VT_AI_PROVIDER_UNAVAILABLE",
          message: "La asistencia de IA no está disponible en este momento. Puedes seguir trabajando y guardar con normalidad.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    // FIXME: auditar AsistenciaIAUtilizada
    return {
      suggestions: [
        {
          suggestionId: "sug-1",
          kind: "Síntesis del problema",
          text: "Productores de frambuesa del secano interior pierden parte de su cosecha por falta de frío y de logística de acopio en las primeras 48 horas.",
        },
        {
          suggestionId: "sug-2",
          kind: "Objetivo esperado",
          text: "Reducir la pérdida post-cosecha mediante una solución de acopio y enfriamiento compartida entre productores.",
        },
        {
          suggestionId: "sug-3",
          kind: "Antecedente faltante",
          text: "No se indica el volumen anual estimado ni el número de productores afectados.",
        },
        {
          suggestionId: "sug-4",
          kind: "Capacidad potencialmente necesaria",
          text: "Ingeniería en alimentos · logística · agronegocios. (No ejecuta matching todavía.)",
        },
      ],
    };
  }

  @Post(":id/actions/apply-suggestion")
  @HttpCode(200)
  async applySuggestion(
    @Param("id") id: string,
    @Body() input: { suggestionId: string; finalText: string; disposition: "applied" | "applied_edited" | "discarded" },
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

    const need = mockNeeds.get(id);

    if (!need || need.organizationId !== ctx.organizationId) {
      throw new NotFoundException({
        error: {
          code: "VT_NOT_FOUND",
          message: "La necesidad no existe o no está disponible.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    // R-05: Auditar aplicación de sugerencia con performed_by_ai=true
    const eventTypeMap = {
      applied: "SuggestionApplied",
      applied_edited: "SuggestionAppliedWithEdits",
      discarded: "SuggestionDiscarded",
    };

    AuditController.recordEvent({
      eventType: eventTypeMap[input.disposition],
      actorDisplayName: ctx.displayName || null,
      performedByAi: true,
      occurredAt: new Date().toISOString(),
      detail: {
        needId: id,
        suggestionId: input.suggestionId,
        disposition: input.disposition,
        organizationId: ctx.organizationId,
      },
      organizationId: ctx.organizationId,
      subjectType: "need",
      subjectId: id,
    });

    return need;
  }

  @Post(":id/actions/convert")
  @HttpCode(201)
  async convertToChallenge(
    @Param("id") id: string,
    @Body() input: { title?: string; objective?: string; scope?: string },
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

    const need = mockNeeds.get(id);

    if (!need || need.organizationId !== ctx.organizationId) {
      throw new NotFoundException({
        error: {
          code: "VT_NOT_FOUND",
          message: "La necesidad no existe o no está disponible.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    if (need.status === "converted") {
      throw new ConflictException({
        error: {
          code: "VT_NEED_ALREADY_CONVERTED",
          message: "Esta necesidad ya fue convertida en desafío.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    // FIXME: crear desafío en BD
    // Por ahora retornar mock
    const challengeId = require("crypto").randomUUID();
    const now = new Date().toISOString();

    // Marcar need como convertida
    need.status = "converted";
    need.updatedAt = now;

    // R-05: Auditar conversión a desafío
    AuditController.recordEvent({
      eventType: "ConvertedToChallenge",
      actorDisplayName: ctx.displayName || null,
      performedByAi: false,
      occurredAt: now,
      detail: {
        needId: id,
        challengeId,
        organizationId: ctx.organizationId,
      },
      organizationId: ctx.organizationId,
      subjectType: "need",
      subjectId: id,
    });

    return {
      id: challengeId,
      needId: id,
      title: input.title || need.title,
      objective: input.objective || null,
      scope: input.scope || null,
      status: "draft",
      visibility: "private",
      createdAt: now,
    };
  }
}
