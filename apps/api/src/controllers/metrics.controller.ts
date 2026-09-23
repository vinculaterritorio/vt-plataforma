import { Controller, Get, Post, Body, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { RequestContext } from "@vt/auth";
import { Context } from "src/middleware/request-context.middleware";

@Controller("api/v1/metrics")
@UseGuards(AuthGuard("jwt"))
export class MetricsController {
  @Get()
  async getMetrics(@Context() ctx: RequestContext) {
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
  async createMetric(@Context() ctx: RequestContext, @Body() body: any) {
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
