/**
 * AdminController — Ciclo 2, endpoints de administración de plataforma.
 * Requisitos: openapi.yaml /admin/metrics, /admin/organizations (CRUD R-3)
 * @RequirePolicy("platform.admin") en todos los endpoints.
 * Auditoría: registra accesos administrativos en audit_event.
 */

import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Query,
  Body,
  Param,
  Req,
  BadRequestException,
  ConflictException,
  NotFoundException,
  ForbiddenException,
  NotImplementedException,
  ParseIntPipe,
  DefaultValuePipe,
  HttpCode,
} from "@nestjs/common";
import { Request } from "express";
import { withTx } from "@vt/auth";
import { DomainError, ErrorCodes } from "@vt/contracts";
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
import {
  crearOrganizacion,
  listarOrganizaciones,
  obtenerOrganizacion,
  actualizarOrganizacion,
  type OrganizationDto,
  type OrganizationDetailDto,
  type CreateOrganizationInput,
  type UpdateOrganizationInput,
  type PaginatedOrgResponse,
} from "../organizations/organizations.service";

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
   * GET /admin/organizations — listado de organizaciones con paginación (R-3).
   * Solo PLATFORM_ADMIN.
   * Query params: skip (default 0), take (default 20, max 100), region (optional)
   * Retorna: { organizations: [...], total }
   */
  @Get("organizations")
  @RequirePolicy("platform.admin")
  async listarOrganizacionesAdmin(
    @Query("skip", new DefaultValuePipe(0), ParseIntPipe) skip: number,
    @Query("take", new DefaultValuePipe(20), ParseIntPipe) take: number,
    @Query("region") region?: string,
    @Req() req?: Request,
  ): Promise<PaginatedOrgResponse> {
    const ctx = requireCtx(req!);
    const validSkip = Math.max(0, skip);
    const validTake = Math.max(1, Math.min(take, 100));

    return withTx(async (tx) => {
      try {
        await registrarEvento(tx, ctx, {
          eventType: "AdminOrganizationsListed",
          detail: { skip: validSkip.toString(), take: validTake.toString() },
        });
      } catch (err) {
        console.error("AdminOrganizationsListed audit failed:", err);
      }

      return listarOrganizaciones(tx, validSkip, validTake, region);
    });
  }

  /**
   * POST /admin/organizations — crear organización (R-3).
   * Solo PLATFORM_ADMIN.
   * Body: { name, abbreviation, region, description? }
   * Retorna: 201 { id, name, abbreviation, region, createdAt, ... }
   * Errores: 400 (validación), 409 (duplicado)
   */
  @Post("organizations")
  @RequirePolicy("platform.admin")
  @HttpCode(201)
  async crearOrganizacionAdmin(
    @Body() input: CreateOrganizationInput,
    @Req() req: Request,
  ): Promise<OrganizationDto> {
    const ctx = requireCtx(req);

    return withTx(async (tx) => {
      try {
        const org = await crearOrganizacion(tx, ctx, input);
        await registrarEvento(tx, ctx, {
          eventType: "OrganizationCreated",
          detail: { organizationId: org.id },
        });
        return org;
      } catch (err) {
        if (err instanceof DomainError) {
          if (err.code === ErrorCodes.CONFLICT) {
            throw new ConflictException(err.message);
          }
          if (err.code === ErrorCodes.VALIDATION_FAILED) {
            throw new BadRequestException(err.message);
          }
        }
        throw err;
      }
    });
  }

  /**
   * GET /admin/organizations/{id} — obtener detalles de organización (R-3).
   * Solo PLATFORM_ADMIN.
   * Retorna: { id, name, abbreviation, region, description, createdAt, members: [...] }
   * Errores: 404 (no existe)
   */
  @Get("organizations/:id")
  @RequirePolicy("platform.admin")
  async obtenerOrganizacionAdmin(
    @Param("id") orgId: string,
    @Req() req?: Request,
  ): Promise<OrganizationDetailDto> {
    const ctx = requireCtx(req!);

    return withTx(async (tx) => {
      try {
        const org = await obtenerOrganizacion(tx, orgId);
        await registrarEvento(tx, ctx, {
          eventType: "OrganizationViewed",
          detail: { organizationId: orgId },
        });
        return org;
      } catch (err) {
        if (err instanceof DomainError && err.code === ErrorCodes.NOT_FOUND) {
          throw new NotFoundException(err.message);
        }
        throw err;
      }
    });
  }

  /**
   * PATCH /admin/organizations/{id} — actualizar organización (R-3).
   * Solo PLATFORM_ADMIN.
   * Body: { name?, abbreviation?, description? }
   * Restricción: region NO se puede cambiar (inmutable)
   * Retorna: 200 { id, name, abbreviation, region, createdAt, updatedAt, ... }
   * Errores: 400 (validación), 404 (no existe), 409 (duplicado)
   */
  @Patch("organizations/:id")
  @RequirePolicy("platform.admin")
  async actualizarOrganizacionAdmin(
    @Param("id") orgId: string,
    @Body() input: UpdateOrganizationInput,
    @Req() req: Request,
  ): Promise<OrganizationDto> {
    const ctx = requireCtx(req);

    return withTx(async (tx) => {
      try {
        const org = await actualizarOrganizacion(tx, orgId, input);
        await registrarEvento(tx, ctx, {
          eventType: "OrganizationUpdated",
          detail: { organizationId: orgId },
        });
        return org;
      } catch (err) {
        if (err instanceof DomainError) {
          if (err.code === ErrorCodes.NOT_FOUND) {
            throw new NotFoundException(err.message);
          }
          if (err.code === ErrorCodes.CONFLICT) {
            throw new ConflictException(err.message);
          }
          if (err.code === ErrorCodes.VALIDATION_FAILED) {
            throw new BadRequestException(err.message);
          }
        }
        throw err;
      }
    });
  }

  /**
   * DELETE /admin/organizations/{id} — borrar organización (R-3).
   * No implementado en VS-01. Retorna 405 Not Implemented.
   * TBD: soft-delete, hard-delete, o prohibir si hay miembros
   */
  @Delete("organizations/:id")
  @RequirePolicy("platform.admin")
  async eliminarOrganizacionAdmin(@Param("id") orgId: string): Promise<void> {
    throw new NotImplementedException(
      "Borrado de organizaciones no permitido en VS-01. Usar soft-delete en futuro.",
    );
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
