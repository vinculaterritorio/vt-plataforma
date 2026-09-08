/**
 * Snapshot operacional del tenant (C-17). No es M10. Policy: need.view
 * (misma visibilidad que la bandeja). organizationId del contexto (ADR-026).
 */
import { Controller, Get, Req } from "@nestjs/common";
import type { Request } from "express";
import { withTx } from "@vt/auth";
import { RequirePolicy } from "../guards/policy.guard";
import { domainCtx } from "./support";
import { snapshotOperacional } from "../modules/analytics/snapshot.service";

@Controller("indicators")
export class IndicatorsController {
  @Get("snapshot")
  @RequirePolicy("need.view")
  async snapshot(@Req() req: Request) {
    const ctx = await domainCtx(req);
    return withTx((tx) => snapshotOperacional(tx, ctx));
  }
}
