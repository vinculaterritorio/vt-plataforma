---
id: LEARN-017
date: 2026-09-24
task: P-27 progress — Gemini rate limiting implementation started
component: apps/api/src/modules/ai/
type: FACT
memory: semantica
title: Gemini Rate Limiting — Service Created, Integration Pending (P-27 Partial)
status: SUPERSEDED
confidence: MEDIUM
tags:
  - p-27
  - gemini
  - rate-limiting
  - free-tier
references:
  - "file:apps/api/src/modules/ai/rate-limiter.service.ts"
  - "issue:P-27"
supersedes: []
---

# Gemini Rate Limiting — Service Created, Integration Pending (P-27 Partial)

## Observation

P-27 (Gemini API free tier with abuse control) requires:
1. ✅ API key configured (GEMINI_API_KEY in .env)
2. ✅ Tier marked as free (GEMINI_TIER=free, GEMINI_ACEPTO_USO_DE_DATOS=true)
3. ⏳ Rate limiting implemented (IN PROGRESS)

**Implementation Status:**
- ✅ GeminiRateLimiter service created (rate-limiter.service.ts)
- Implements per-user request limit: 15 req/min (Google free tier quota)
- Implements daily token budget: 1.5M tokens/day
- ⏳ NOT YET integrated into gemini.adapter.ts or ai.registry.ts

## Evidence

### GeminiRateLimiter Service
```typescript
@Injectable()
export class GeminiRateLimiter {
  checkRequestLimit(userId: string): void
  trackTokens(tokensUsed: number): { ok: boolean; remaining: number }
  getStatus(userId?: string): { dailyTokens; dailyLimit; userRequestCount? }
}
```

### Features
- Per-user bucket tracking with minute-based reset
- Daily token counter with day-based reset
- Throws BadRequestException on quota exceeded
- Warning at 80% of daily token limit
- Testing helper: resetForTesting()

### Integration Points Needed
1. Add GeminiRateLimiter to ai.module.ts providers
2. Inject into AsistenteGemini constructor
3. Call checkRequestLimit(userId) before each API call
4. Call trackTokens(response.usageMetadata.totalTokenCount) after success

## Lesson

Quota management for free-tier APIs requires **two dimensions:**
1. **Request volume** (rate limiting): prevent API quota exhaustion via frequency
2. **Data volume** (token budgeting): prevent quota exhaustion via message size

**Common mistake:** implementing only one dimension leads to either:
- Rapid quota depletion (if only request-limited but no token tracking)
- User confusion (if silently rejected at token limit without warning)

**Solution:** implement both with **early warning** (warn at 80%) before hard cutoff (reject at 100%).

## Rule

**For free-tier AI service integrations:**
1. Research quotas from provider (Google: 15 req/min, 1.5M tokens/day)
2. Implement per-user request limiting with configurable threshold
3. Implement per-project token tracking (or per-tenant if multi-tenant)
4. Add 80% warning before hard cutoff at 100%
5. Log quota status for monitoring
6. Provide reset for testing environments

## Confidence Justification

**MEDIUM:** Service implementation is verified, but integration is not yet done. Can only confirm:
- Code compiles and types are correct (syntactic validation)
- Service logic is deterministic (no external dependencies)
- Tests not yet written or executed

Need integration + tests to raise to HIGH.

## Application Examples

**Example 1: Integrating into gemini.adapter.ts**
```typescript
async estructurar(entrada: EntradaDeEstructuracion): Promise<ResultadoDeEstructuracion> {
  // Check rate limit BEFORE calling API
  this.rateLimiter.checkRequestLimit(entrada.userId);
  
  // Make API call
  const response = await this.googleClient.generateContent({...});
  
  // Track tokens AFTER successful call
  const budget = this.rateLimiter.trackTokens(response.usageMetadata.totalTokenCount);
  if (budget.warning) logger.warn(budget.warning);
  
  return {...};
}
```

**Example 2: Monitoring endpoint**
```typescript
@Get('/ai/status')
getAiStatus(@Req() req): object {
  return {
    gemini: this.rateLimiter.getStatus(req.userId),
    version: process.env.VT_COMMIT,
  };
}
```

## Related Lessons

- [[LEARN-015]]: Gemini configuration (this continues from there)
- [[LEARN-012]]: Schema strictness (applies to quota declarations: explicit vs. implicit)

## Invalidation Criteria

This lesson is invalidated if:
- Integration is completed and tests pass
- Google quota limits change (monitor docs)
- A different rate limiting strategy is chosen (e.g., global vs. per-user)

---

**Status:** PARTIAL (2026-09-24). Service code written, integration pending. P-27 ~60% complete.
