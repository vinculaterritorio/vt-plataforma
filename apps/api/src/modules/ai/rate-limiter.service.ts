import { Injectable, BadRequestException } from '@nestjs/common';

/**
 * Rate limiting para Gemini free tier.
 *
 * Cuotas Google (free tier):
 * - 15 requests/minute
 * - 1.5M tokens/day (per project, not per user)
 *
 * Implementación:
 * - Per-user: 15 req/min
 * - Per-project: daily token budget (simplified: warn at 80%, reject at 100%)
 */

interface RateLimitBucket {
  requestCount: number;
  resetAt: number;
  dailyTokens: number;
  lastResetDay: string;
}

@Injectable()
export class GeminiRateLimiter {
  // Per-user: track 15 req/min
  private userBuckets = new Map<string, RateLimitBucket>();

  // Global: daily token budget (1.5M per project)
  private dailyTokens = 0;
  private lastResetDay = this.getTodayString();
  private readonly DAILY_TOKEN_LIMIT = 1_500_000;
  private readonly REQUESTS_PER_MINUTE = 15;

  /**
   * Verificar si usuario puede hacer una request.
   * Throw BadRequestException si rate limit alcanzado.
   */
  checkRequestLimit(userId: string): void {
    const now = Date.now();
    const bucket = this.userBuckets.get(userId) || {
      requestCount: 0,
      resetAt: now + 60_000, // 1 minute
      dailyTokens: 0,
      lastResetDay: this.getTodayString(),
    };

    // Reset if minute expired
    if (now > bucket.resetAt) {
      bucket.requestCount = 0;
      bucket.resetAt = now + 60_000;
    }

    // Reset if day changed
    const today = this.getTodayString();
    if (bucket.lastResetDay !== today) {
      bucket.dailyTokens = 0;
      bucket.lastResetDay = today;
    }

    // Check request limit
    if (bucket.requestCount >= this.REQUESTS_PER_MINUTE) {
      throw new BadRequestException(
        `Cuota de solicitudes alcanzada (15/min). Intenta en ${Math.ceil((bucket.resetAt - now) / 1000)} segundos.`
      );
    }

    bucket.requestCount++;
    this.userBuckets.set(userId, bucket);
  }

  /**
   * Registrar tokens consumidos. Warn at 80%, throw at 100%.
   */
  trackTokens(tokensUsed: number): { ok: boolean; remaining: number; warning?: string } {
    // Reset daily counter if needed
    const today = this.getTodayString();
    if (this.lastResetDay !== today) {
      this.dailyTokens = 0;
      this.lastResetDay = today;
    }

    const newTotal = this.dailyTokens + tokensUsed;

    if (newTotal > this.DAILY_TOKEN_LIMIT) {
      throw new BadRequestException(
        `Cuota diaria de tokens agotada (1.5M/día). ` +
        `Consumidos: ${this.dailyTokens}, solicitados: ${tokensUsed}, límite: ${this.DAILY_TOKEN_LIMIT}`
      );
    }

    this.dailyTokens = newTotal;
    const remaining = this.DAILY_TOKEN_LIMIT - newTotal;

    const result: { ok: boolean; remaining: number; warning?: string } = {
      ok: true,
      remaining,
    };

    if (newTotal > this.DAILY_TOKEN_LIMIT * 0.8) {
      result.warning = `⚠️ Cuota diaria al ${Math.round((newTotal / this.DAILY_TOKEN_LIMIT) * 100)}%. Tokens restantes: ${remaining}`;
    }

    return result;
  }

  /**
   * Get today's date string for bucket reset logic.
   */
  private getTodayString(): string {
    return new Date().toISOString().split('T')[0] || "";
  }

  /**
   * Reset for testing purposes.
   */
  resetForTesting(): void {
    this.userBuckets.clear();
    this.dailyTokens = 0;
    this.lastResetDay = this.getTodayString();
  }

  /**
   * Estimate tokens from input text (rough heuristic: 1 token ≈ 4 chars).
   * For pre-checking before API call.
   */
  estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }

  /**
   * Get current status (for monitoring/logs).
   */
  getStatus(userId?: string): { dailyTokens: number; dailyLimit: number; userRequestCount?: number } {
    const baseStatus = {
      dailyTokens: this.dailyTokens,
      dailyLimit: this.DAILY_TOKEN_LIMIT,
    };

    if (userId) {
      const bucket = this.userBuckets.get(userId);
      return {
        ...baseStatus,
        userRequestCount: bucket?.requestCount ?? 0,
      };
    }

    return baseStatus;
  }
}
