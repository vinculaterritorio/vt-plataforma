/**
 * AdminController — Ciclo 2, endpoints de administración de plataforma.
 * Requisitos: openapi.yaml /admin/metrics, /admin/organizations (nuevo)
 * @RequirePolicy("platform.admin") en métricas y orgs.
 * Auditoría: registra accesos administrativos en audit_event.
 */

import {
  Controller,
  Get,
  Query,
  Req,
  ForbiddenException,
  ParseIntPipe,
  DefaultValuePipe,
} from "@nestjs/common";
import { Request } from "express";
import { withTx } from "@vt/auth";
import { RequirePolicy } from "../../guards/policy.guard";
import { requireCtx } from "../../controllers/support";
import { registrarEvento } from "../audit/audit.service";
import {
  calculatePlatformMetrics,
  listOrganizationsAdmin,
  auditMemberships,
  type PlatformMetrics,
  type PaginatedResponse,
  type AdminOrgDto,
} from "./admin.service";

const cid = (req: Request): string =>
  ((req as unknown as { correlationId?: string }).correlationId as string) || "";

@Controller("admin")
export class AdminController {
  /**
   * GET /admin/metrics — métricas globales de plataforma.
   * Solo PLATFORM_ADMIN. Registra acceso en auditoría.
   * Retorna: { totalNeeds, totalChallenges, totalUsers, totalOrganizations }
   */
  @Get("metrics")
  @RequirePolicy("platform.admin")
  async getMetrics(@Req() req: Request): Promise<PlatformMetrics> {
    const ctx = requireCtx(req);
    return withTx(async (tx) => {
      // Registra acceso administrativo en auditoría
      try {
        await registrarEvento(tx, ctx, {
          eventType: "AdminMetricsAccessed",
          detail: { accessedBy: ctx.identityId },
        });
      } catch (err) {
        // No bloquea si la auditoría falla
        console.error("AdminMetricsAccessed audit failed:", err);
      }

      const metrics = await calculatePlatformMetrics(tx);
      return metrics;
    });
  }

  /**
   * GET /admin/organizations — listado de organizaciones con paginación.
   * Solo PLATFORM_ADMIN.
   * Query params: page (default 1), limit (default 10, max 100)
   * Retorna: { data: [...], meta: { total, page, limit } }
   */
  @Get("organizations")
  @RequirePolicy("platform.admin")
  async getOrganizations(
    @Query("page", new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query("limit", new DefaultValuePipe(10), ParseIntPipe) limit: number,
    @Req() req: Request,
  ): Promise<PaginatedResponse<AdminOrgDto>> {
    const ctx = requireCtx(req);
    // Garantizar límites válidos
    const validPage = Math.max(1, page);
    const validLimit = Math.max(1, Math.min(limit, 100));

    return withTx(async (tx) => {
      // Registra acceso administrativo
      try {
        await registrarEvento(tx, ctx, {
          eventType: "AdminOrganizationsListed",
          detail: { page: validPage, limit: validLimit, accessedBy: ctx.identityId },
        });
      } catch (err) {
        console.error("AdminOrganizationsListed audit failed:", err);
      }

      return listOrganizationsAdmin(tx, validPage, validLimit);
    });
  }

  /**
   * GET /admin/memberships — auditoría de todas las membresías (plataforma).
   * Solo PLATFORM_ADMIN.
   * Query params: page (default 1), limit (default 10, max 100)
   * Retorna: { data: [...], meta: { total, page, limit } }
   */
  @Get("memberships/audit")
  @RequirePolicy("platform.admin")
  async auditAllMemberships(
    @Query("page", new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query("limit", new DefaultValuePipe(10), ParseIntPipe) limit: number,
    @Req() req: Request,
  ): Promise<PaginatedResponse<Record<string, unknown>>> {
    const ctx = requireCtx(req);
    // Garantizar límites válidos
    const validPage = Math.max(1, page);
    const validLimit = Math.max(1, Math.min(limit, 100));

    return withTx(async (tx) => {
      // Registra acceso administrativo
      try {
        await registrarEvento(tx, ctx, {
          eventType: "AdminMembershipsAudited",
          detail: { page: validPage, limit: validLimit, accessedBy: ctx.identityId },
        });
      } catch (err) {
        console.error("AdminMembershipsAudited audit failed:", err);
      }

      return auditMemberships(tx, validPage, validLimit);
    });
  }
}
