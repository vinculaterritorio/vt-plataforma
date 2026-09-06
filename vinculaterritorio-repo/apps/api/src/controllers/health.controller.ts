/**
 * Health Check — Observabilidad básica sin autenticación.
 * Vercel webhooks y alertas usan este endpoint para monitoreo.
 */
import { Controller, Get } from '@nestjs/common';
import { Pool } from 'pg';

@Controller('health')
export class HealthController {
  private pool: Pool;
  private startTime = Date.now();

  constructor() {
    this.pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 1,
    });
  }

  @Get()
  async check() {
    let dbStatus = 'error';
    let dbError: string | null = null;

    try {
      const result = await this.pool.query('SELECT 1 AS alive');
      if (result.rows.length > 0) {
        dbStatus = 'connected';
      }
    } catch (err) {
      dbError =
        err instanceof Error
          ? err.message
          : 'Unknown database error';
    }

    const uptime = Math.floor((Date.now() - this.startTime) / 1000);
    const healthy = dbStatus === 'connected';

    return {
      status: healthy ? 'healthy' : 'unhealthy',
      database: dbStatus,
      uptime,
      version: process.env.npm_package_version || '1.0.0',
      timestamp: new Date().toISOString(),
      ...(dbError && { databaseError: dbError }),
    };
  }
}
