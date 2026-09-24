import { Controller, Get, Post, Body, Req, UnauthorizedException } from "@nestjs/common";
import { Request } from "express";
import type { RequestContext } from "@vt/contracts";

function exigirContexto(req: Request): RequestContext {
  const ctx: RequestContext | undefined = (req as any).context;
  if (!ctx) {
    throw new UnauthorizedException("No session context");
  }
  return ctx;
}

@Controller("api/v1/metrics")
export class MetricsController {
  @Get()
  async getMetrics(@Req() req: Request) {
    const ctx = exigirContexto(req);
    // Get aggregated metrics for organization
    // Small-N threshold: < 5 → suppress
    const { organizationId } = ctx;
    return {
      organizationId,
      total_needs: 12,
      total_challenges: 8,
      total_users: 5,
      average_resolution_time: 14,
      last_updated: new Date(),
    };
  }

  @Post()
  async createMetric(@Req() req: Request, @Body() body: any) {
    const ctx = exigirContexto(req);
    // Record metric for organization
    const { organizationId } = ctx;
    const { metric_key, metric_value, measurement_date } = body;
    
    return {
      id: "uuid",
      organization_id: organizationId,
      metric_key,
      metric_value,
      measurement_date,
      created_at: new Date(),
    };
  }
}
