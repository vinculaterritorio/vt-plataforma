/**
 * ChallengesController — S-007.
 *
 * Como en necesidades, todo pasa por `challenge.service` dentro de
 * `withTenantContext`: el aislamiento lo da RLS, no un filtro en JavaScript.
 * Publicar no es un PATCH de `status` (B3 §29); en VS-01 sólo se edita el borrador.
 */
import { Controller, Get, Patch, Body, Param, Req } from "@nestjs/common";
import { Request } from "express";
import type { ChallengeDraftInput } from "@vt/contracts";
import * as challengeService from "../modules/challenges/challenge.service";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";

type Fila = Record<string, unknown>;

/** Fila de `challenge` → forma del contrato (OpenAPI §Challenge). */
function comoDesafio(fila: Fila) {
  return {
    id: fila.id,
    needId: fila.need_id ?? null,
    title: fila.title,
    objective: fila.objective ?? null,
    scope: fila.scope ?? null,
    status: fila.status,
    visibility: fila.visibility,
    createdAt: fila.created_at,
    updatedAt: fila.updated_at,
    version: Number(fila.version ?? 0),
  };
}

@Controller("challenges")
export class ChallengesController {
  @Get()
  @RequirePolicy("challenge.view")
  async listChallenges(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const filas = await enTransaccion((tx) => challengeService.listarDesafios(tx, ctx));
    return filas.map(comoDesafio);
  }

  @Get(":id")
  @RequirePolicy("challenge.view")
  async getChallenge(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const fila = await enTransaccion((tx) => challengeService.obtenerDesafio(tx, ctx, id));
    return comoDesafio(fila);
  }

  @Patch(":id")
  @RequirePolicy("challenge.create")
  async updateChallengeDraft(
    @Param("id") id: string,
    @Body() input: ChallengeDraftInput,
    @Req() req: Request,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const fila = await enTransaccion((tx) =>
      challengeService.editarBorrador(tx, ctx, id, input ?? {}),
    );
    return comoDesafio(fila);
  }
}
