import { Module } from '@nestjs/common';
import { GeminiRateLimiter } from './rate-limiter.service';

/**
 * AI module — integrations con servicios de IA.
 *
 * Exporta:
 * - GeminiRateLimiter: control de cuota (15 req/min, 1.5M tokens/day)
 */
@Module({
  providers: [GeminiRateLimiter],
  exports: [GeminiRateLimiter],
})
export class AiModule {}
