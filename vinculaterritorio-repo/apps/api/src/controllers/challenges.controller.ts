/**
 * ChallengesController — S-007.
 * GET /challenges: lista (RLS)
 * GET /challenges/{id}: detalle con need de origen
 * PATCH /challenges/{id}: editar borrador (no publica)
 */
import { Controller, Get, Patch, Param, Body, Req, BadRequestException, NotFoundException } from "@nestjs/common";
import { Request } from "express";
import type { RequestContext } from "@vt/contracts";

interface MockChallenge {
  id: string;
  needId: string | null;
  title: string;
  objective: string | null;
  scope: string | null;
  status: "draft" | "submitted" | "admissible" | "published" | "closed";
  visibility: "private" | "ecosystem" | "public";
  createdAt: string;
  organizationId: string;
}

const mockChallenges = new Map<string, MockChallenge>();

@Controller("challenges")
export class ChallengesController {
  @Get()
  async listChallenges(@Req() req: Request) {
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
    // Por ahora retornar challenges mock filtrados por organización
    const challenges = Array.from(mockChallenges.values()).filter(
      (c) => c.organizationId === ctx.organizationId,
    );

    return challenges;
  }

  @Get(":id")
  async getChallenge(@Param("id") id: string, @Req() req: Request) {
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

    const challenge = mockChallenges.get(id);

    if (!challenge || challenge.organizationId !== ctx.organizationId) {
      throw new NotFoundException({
        error: {
          code: "VT_NOT_FOUND",
          message: "El desafío no existe o no está disponible.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    return challenge;
  }

  @Patch(":id")
  async updateChallengeDraft(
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

    const challenge = mockChallenges.get(id);

    if (!challenge || challenge.organizationId !== ctx.organizationId) {
      throw new NotFoundException({
        error: {
          code: "VT_NOT_FOUND",
          message: "El desafío no existe o no está disponible.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    if (challenge.status !== "draft") {
      throw new BadRequestException({
        error: {
          code: "VT_CONFLICT",
          message: "Solo un desafío en borrador puede editarse en VS-01.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    const updated: MockChallenge = {
      ...challenge,
      title: input.title !== undefined ? input.title : challenge.title,
      objective: input.objective !== undefined ? input.objective : challenge.objective,
      scope: input.scope !== undefined ? input.scope : challenge.scope,
    };

    mockChallenges.set(id, updated);
    return updated;
  }
}
