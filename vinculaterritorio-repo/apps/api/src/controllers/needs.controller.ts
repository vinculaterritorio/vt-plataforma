/**
 * NeedsController — S-004..S-007. Contrato: openapi.yaml /needs*.
 * T-03: persistencia PostgreSQL real. Toda operación de dominio corre en una
 * transacción (withTx) bajo withTenantContext (RLS, ADR-042); el
 * organization_id sale SIEMPRE del contexto de sesión (ADR-026), jamás del body.
 * Asistencia IA: Gemini 2.5 Flash sobre original_text (HITL; no persiste).
 * apply muta la need y TODOS los eventos de auditoría van a PG.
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
  HttpCode,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Request } from "express";
import type { NeedDraftInput, ChallengeDraftInput } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withTx } from "@vt/auth";
import * as needService from "../modules/needs/need.service";
import { isUuid } from "../db/membership.repository";
import { RequirePolicy } from "../guards/policy.guard";
import { domainCtx, toNeedDto, toChallengeDto } from "./support";
import { AiUnavailableError, structureNeedDocument } from "../modules/ai/structure.adapter";

/** Un id malformado no puede existir: 404 indistinguible (B3 §33) sin tocar PG. */
function assertUuid(id: string): void {
  if (!isUuid(id)) {
    throw new DomainError(ErrorCodes.NOT_FOUND, "La necesidad no existe o no está disponible.");
  }
}

/**
 * T-07: @RequirePolicy en cada handler — el PolicyGuard global exige sesión
 * (401) y contexto activo (403 VT_CONTEXT_INVALID) ANTES de tocar el servicio.
 * El guard es la única fuente de "hay contexto"; los antiguos requireTenant()
 * duplicados se retiraron. RLS sigue siendo la barrera física por tenant.
 */
@Controller("needs")
export class NeedsController {
  @Get()
  @RequirePolicy("need.view")
  async listNeeds(
    @Req() req: Request,
    @Query("status") status?: string,
    @Query("q") q?: string,
  ) {
    const ctx = await domainCtx(req);
    // CF3-3: el enum del contrato se valida — status desconocido no es "lista vacía".
    if (status && !["draft", "structured", "converted", "archived"].includes(status)) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message: "status debe ser draft, structured, converted o archived.",
          correlationId: (req as unknown as { correlationId?: string }).correlationId || "",
        },
      });
    }
    // Sin contexto activo, RLS no entrega ninguna fila (fallo seguro, ADR-042).
    let rows = await withTx((tx) => needService.listarNecesidades(tx, ctx));
    if (status) rows = rows.filter((n) => n.status === status);
    if (q) {
      const needle = q.toLowerCase();
      rows = rows.filter(
        (n) =>
          String(n.title ?? "").toLowerCase().includes(needle) ||
          String(n.description ?? "").toLowerCase().includes(needle),
      );
    }
    // Contrato: array plano de Need (sin wrapper {total, needs}).
    return rows.map(toNeedDto);
  }

  @Post()
  @HttpCode(201)
  @RequirePolicy("need.create")
  async createNeed(@Body() input: NeedDraftInput, @Req() req: Request) {
    const ctx = await domainCtx(req); // contexto garantizado por PolicyGuard
    const row = await withTx((tx) => needService.crearNecesidad(tx, ctx, input ?? {}));
    return toNeedDto(row);
  }

  @Get(":id")
  @RequirePolicy("need.view")
  async getNeed(@Param("id") id: string, @Req() req: Request) {
    const ctx = await domainCtx(req);
    assertUuid(id);
    const row = await withTx((tx) => needService.obtenerNecesidad(tx, ctx, id));
    return toNeedDto(row);
  }

  @Patch(":id")
  @RequirePolicy("need.update")
  async updateNeedDraft(@Param("id") id: string, @Body() input: NeedDraftInput, @Req() req: Request) {
    const ctx = await domainCtx(req); // contexto garantizado por PolicyGuard
    assertUuid(id);
    const row = await withTx((tx) => needService.guardarBorrador(tx, ctx, id, input ?? {}));
    return toNeedDto(row);
  }

  @Post(":id/actions/structure-with-ai")
  @HttpCode(200)
  // Sugerir no persiste nada (HITL): basta poder VER la need. Persistir = apply.
  @RequirePolicy("need.view")
  async structureWithAi(@Param("id") id: string, @Req() req: Request) {
    const ctx = await domainCtx(req);
    assertUuid(id);
    // La need debe existir y ser visible (RLS) antes de sugerir nada.
    const need = await withTx((tx) => needService.obtenerNecesidad(tx, ctx, id));

    // Arnés de degradación C1: header de demo fuerza el 503 contractual.
    if (req.headers["x-demo-ia-caida"] === "1") {
      throw new ServiceUnavailableException({
        error: {
          code: "VT_AI_PROVIDER_UNAVAILABLE",
          message:
            "La asistencia de IA no está disponible en este momento. Puedes seguir trabajando y guardar con normalidad.",
          correlationId: (req as unknown as { correlationId?: string }).correlationId || "",
        },
      });
    }

    // Documento = filas PG. Gemini (o derivador local en tests). HITL: no persiste.
    try {
      const suggestions = await structureNeedDocument(need as {
        title?: string;
        description?: string;
        original_text?: string;
        territory?: string;
      });
      return { suggestions };
    } catch (err) {
      if (err instanceof AiUnavailableError) {
        throw new ServiceUnavailableException({
          error: {
            code: "VT_AI_PROVIDER_UNAVAILABLE",
            message:
              "La asistencia de IA no está disponible en este momento. Puedes seguir trabajando y guardar con normalidad.",
            correlationId: (req as unknown as { correlationId?: string }).correlationId || "",
          },
        });
      }
      throw err;
    }
  }

  @Post(":id/actions/apply-suggestion")
  @HttpCode(200)
  @RequirePolicy("need.update")
  async applySuggestion(
    @Param("id") id: string,
    @Body()
    input: { suggestionId?: string; finalText?: string; disposition?: string },
    @Req() req: Request,
  ) {
    const ctx = await domainCtx(req); // contexto garantizado por PolicyGuard
    assertUuid(id);
    const disposition = input?.disposition;
    if (
      disposition !== "applied" &&
      disposition !== "applied_edited" &&
      disposition !== "discarded"
    ) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message: "disposition debe ser applied, applied_edited o discarded.",
          correlationId: (req as unknown as { correlationId?: string }).correlationId || "",
        },
      });
    }
    const row = await withTx((tx) =>
      needService.aplicarSugerencia(tx, ctx, id, {
        suggestionId: String(input?.suggestionId ?? ""),
        finalText: String(input?.finalText ?? ""),
        disposition,
      }),
    );
    return toNeedDto(row);
  }

  @Post(":id/actions/convert")
  @HttpCode(201)
  @RequirePolicy("need.convert")
  async convertToChallenge(
    @Param("id") id: string,
    @Body() input: ChallengeDraftInput,
    @Req() req: Request,
  ) {
    const ctx = await domainCtx(req); // contexto garantizado por PolicyGuard
    assertUuid(id);
    // Transacción ÚNICA: challenge insertado + need marcada converted + 2 eventos.
    const row = await withTx((tx) => needService.convertirEnDesafio(tx, ctx, id, input ?? {}));
    return toChallengeDto(row);
  }
}
