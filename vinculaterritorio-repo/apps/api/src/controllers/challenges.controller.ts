/**
 * ChallengesController — S-007. Contrato: openapi.yaml /challenges*.
 * T-03: persistencia PostgreSQL real bajo withTenantContext (RLS, ADR-042).
 * GET /challenges: lista del tenant activo · GET /challenges/{id}: detalle con
 * need de origen (need_id) · PATCH /challenges/{id}: editar borrador (no publica).
 */
import { Controller, Get, Patch, Param, Body, Req } from "@nestjs/common";
import { Request } from "express";
import type { ChallengeDraftInput } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withTx } from "@vt/auth";
import * as challengeService from "../modules/challenges/challenge.service";
import { isUuid } from "../db/membership.repository";
import { RequirePolicy } from "../guards/policy.guard";
import { domainCtx, toChallengeDto } from "./support";

function assertUuid(id: string): void {
  if (!isUuid(id)) {
    throw new DomainError(ErrorCodes.NOT_FOUND, "El desafío no existe o no está disponible.");
  }
}

@Controller("challenges")
export class ChallengesController {
  @Get()
  @RequirePolicy("challenge.view")
  async listChallenges(@Req() req: Request) {
    const ctx = await domainCtx(req);
    const rows = await withTx((tx) => challengeService.listarDesafios(tx, ctx));
    return rows.map(toChallengeDto);
  }

  @Get(":id")
  @RequirePolicy("challenge.view")
  async getChallenge(@Param("id") id: string, @Req() req: Request) {
    const ctx = await domainCtx(req);
    assertUuid(id);
    const row = await withTx((tx) => challengeService.obtenerDesafio(tx, ctx, id));
    return toChallengeDto(row);
  }

  @Patch(":id")
  // VS-01 no tiene policy challenge.edit (roles.md §2): editar el borrador del
  // desafío queda bajo la misma regla honesta — contexto activo + RLS del tenant.
  @RequirePolicy("challenge.view")
  async updateChallengeDraft(
    @Param("id") id: string,
    @Body() input: ChallengeDraftInput,
    @Req() req: Request,
  ) {
    const ctx = await domainCtx(req); // contexto garantizado por PolicyGuard
    assertUuid(id);
    const row = await withTx((tx) => challengeService.editarBorrador(tx, ctx, id, input ?? {}));
    return toChallengeDto(row);
  }
}
