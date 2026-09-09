/**
 * AdminController — R-3 alta de organizaciones (HTTP vivo vía AdminModule).
 * Un DTO = OpenAPI CreateOrganizationInput. @RequirePolicy("platform.admin").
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
  HttpException,
  HttpStatus,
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
import { listOrganizationsAdmin } from "./admin.service";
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

function vtError(req: Request, code: string, message: string) {
  return { error: { code, message, correlationId: cid(req) } };
}

function rethrowDomain(err: unknown, req: Request): never {
  if (err instanceof DomainError) {
    if (err.code === ErrorCodes.CONFLICT) {
      throw new ConflictException(vtError(req, err.code, err.message));
    }
    if (err.code === ErrorCodes.VALIDATION_FAILED) {
      throw new BadRequestException(vtError(req, err.code, err.message));
    }
    if (err.code === ErrorCodes.NOT_FOUND) {
      throw new NotFoundException(vtError(req, err.code, err.message));
    }
  }
  throw err;
}

@Controller("admin")
export class AdminController {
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
          detail: { skip: String(validSkip), take: String(validTake) },
        });
      } catch {
        /* listado no se bloquea si el append de auditoría falla */
      }
      return listarOrganizaciones(tx, validSkip, validTake, region);
    });
  }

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
        const auditCtx = { ...ctx, organizationId: org.id };
        await registrarEvento(tx, auditCtx, {
          eventType: "OrganizationCreated",
          subjectType: "organization",
          subjectId: org.id,
          detail: { organizationId: org.id, kind: org.kind },
        });
        return org;
      } catch (err) {
        rethrowDomain(err, req);
      }
    });
  }

  @Get("organizations/audit")
  @RequirePolicy("platform.admin")
  async organizationsAudit() {
    return withTx((tx) => listOrganizationsAdmin(tx, 1, 100));
  }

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
        rethrowDomain(err, req!);
      }
    });
  }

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
        rethrowDomain(err, req);
      }
    });
  }

  @Delete("organizations/:id")
  @RequirePolicy("platform.admin")
  async eliminarOrganizacionAdmin(@Param("id") orgId: string, @Req() req: Request): Promise<void> {
    void orgId;
    throw new HttpException(
      vtError(req, "VT_CONFLICT", "Borrado de organizaciones no permitido en VS-01."),
      HttpStatus.METHOD_NOT_ALLOWED,
    );
  }
}
