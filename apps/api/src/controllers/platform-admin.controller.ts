/**
 * Capacidad de plataforma (C-16) — no es membership.role (roles.md §1).
 * Reclamar el puesto (tabla vacía), listar orgs, act-as, personas on/off.
 */
import {
  Controller,
  Get,
  Post,
  Param,
  Req,
  HttpCode,
  Inject,
  ForbiddenException,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import { Request } from "express";
import { SessionService, withTx, readSessionCookie } from "@vt/auth";
import { RequirePolicy } from "../guards/policy.guard";
import { requireCtx, sessionWire, domainCtx } from "./support";
import { resolveIdentity } from "../db/identity.repository";
import {
  claimPlatformAdmin,
  countPlatformAdmins,
  isPlatformAdmin,
  listPersonsAll,
  organizationExists,
  setPersonDeactivated,
} from "../db/platform-admin.repository";
import { calculatePlatformMetrics, auditMemberships } from "../modules/admin/admin.service";

const cid = (req: Request): string =>
  ((req as unknown as { correlationId?: string }).correlationId as string) || "";

function extractSid(req: Request): string | undefined {
  return readSessionCookie(req.headers.cookie);
}

@Controller("admin")
export class PlatformAdminController {
  constructor(@Inject(SessionService) private readonly sessionService: SessionService) {}

  /** Estado del puesto: cualquiera con sesión; no filtra PII. */
  @Get("platform")
  async platformStatus(@Req() req: Request) {
    const ctx = requireCtx(req);
    const identity = await resolveIdentity(ctx.identityId);
    const count = await countPlatformAdmins();
    const youAreAdmin = identity ? await isPlatformAdmin(identity.vtIdentityId) : false;
    return { claimed: count > 0, youAreAdmin, count };
  }

  /**
   * Primer ingreso: si la tabla está vacía, esta identidad reclama el puesto.
   * No merge por email (ADR-045). No se finge un rol de membresía.
   */
  @Post("platform/actions/claim")
  @HttpCode(200)
  async claim(@Req() req: Request) {
    const ctx = requireCtx(req);
    const identity = await resolveIdentity(ctx.identityId);
    if (!identity) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: "Inicia sesión para reclamar la administración de la plataforma.",
          correlationId: cid(req),
        },
      });
    }
    if (identity.deactivated) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: "Tu cuenta está deshabilitada.",
          correlationId: cid(req),
        },
      });
    }
    const ok = await claimPlatformAdmin(identity.vtIdentityId);
    if (!ok) {
      throw new ConflictException({
        error: {
          code: "VT_CONFLICT",
          message:
            "Ya hay quien administra la plataforma. Pídele que te habilite o te asigne una membresía.",
          correlationId: cid(req),
        },
      });
    }
    const mutable = ctx as { platformAdmin?: boolean };
    mutable.platformAdmin = true;
    return sessionWire(ctx);
  }

  /**
   * Actuar en una organización sin inventar membresía. Org resuelta en servidor.
   * Alta/listado/CRUD: AdminController (mismo DTO OpenAPI).
   */
  @Post("organizations/:id/actions/act-as")
  @HttpCode(200)
  @RequirePolicy("platform.admin")
  async actAs(@Param("id") id: string, @Req() req: Request) {
    const ctx = requireCtx(req);
    const exists = await withTx((tx) => organizationExists(tx, id));
    if (!exists) {
      throw new NotFoundException({
        error: {
          code: "VT_NOT_FOUND",
          message: "La organización no existe o no está disponible.",
          correlationId: cid(req),
        },
      });
    }
    const sid = extractSid(req);
    if (!sid || !(await this.sessionService.setActingOrganization(sid, id))) {
      throw new ForbiddenException({
        error: {
          code: "VT_CONTEXT_INVALID",
          message: "No se pudo activar esa organización. Vuelve a iniciar sesión.",
          correlationId: cid(req),
        },
      });
    }
    const mutable = ctx as { organizationId: string; membershipId: string; role: string };
    mutable.organizationId = id;
    mutable.membershipId = "";
    mutable.role = "";
    return sessionWire(ctx);
  }

  @Get("persons/directory")
  @RequirePolicy("platform.admin")
  async directory() {
    return withTx((tx) => listPersonsAll(tx));
  }

  @Post("persons/:id/actions/deactivate")
  @HttpCode(200)
  @RequirePolicy("platform.admin")
  async deactivate(@Param("id") id: string, @Req() req: Request) {
    return this.togglePerson(id, req, true);
  }

  @Post("persons/:id/actions/reactivate")
  @HttpCode(200)
  @RequirePolicy("platform.admin")
  async reactivate(@Param("id") id: string, @Req() req: Request) {
    return this.togglePerson(id, req, false);
  }

  /** Métricas globales de plataforma para admin dashboard. */
  @Get("metrics")
  @RequirePolicy("platform.admin")
  async metrics() {
    return withTx((tx) => calculatePlatformMetrics(tx));
  }

  /**
   * Audit de membresías globales (todas las organizaciones).
   */
  @Get("memberships/audit")
  @RequirePolicy("platform.admin")
  async membershipsAudit() {
    return withTx((tx) => auditMemberships(tx, 1, 100));
  }

  private async togglePerson(personId: string, req: Request, deactivated: boolean) {
    const ctx = await domainCtx(req);
    const actor = await resolveIdentity(ctx.identityId);
    if (actor && actor.personId === personId) {
      throw new ConflictException({
        error: {
          code: "VT_CONFLICT",
          message: deactivated
            ? "No puedes deshabilitarte a ti mismo."
            : "Tu cuenta ya está activa.",
          correlationId: cid(req),
        },
      });
    }
    return withTx(async (tx) => {
      const ok = await setPersonDeactivated(tx, personId, deactivated);
      if (!ok) {
        throw new ConflictException({
          error: {
            code: "VT_CONFLICT",
            message: deactivated
              ? "Esa persona ya está deshabilitada o no existe."
              : "Esa persona ya está habilitada o no existe.",
            correlationId: cid(req),
          },
        });
      }
      const all = await listPersonsAll(tx);
      return all.find((p) => p.personId === personId);
    });
  }
}
