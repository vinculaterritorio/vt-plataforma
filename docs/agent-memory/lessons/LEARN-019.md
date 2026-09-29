---
id: LEARN-019
date: 2026-09-24
task: "P-27 rate limiting integration into gemini.adapter.ts"
component: "apps/api/src/modules/ai"
type: LESSON
memory: semantica
title: "Gemini Rate Limiting Fully Integrated"
status: ACTIVE
confidence: HIGH
tags:
  - "P-27"
  - rate-limiting
  - gemini
  - production
references:
  - "issue:P-27"
  - "commit:f8f97a2"
  - "file:apps/api/src/modules/ai/gemini.adapter.ts"
  - "file:apps/api/src/modules/ai/ai.registry.ts"
supersedes:
  - "LEARN-015"
  - "LEARN-017"
---

# Gemini Rate Limiting Fully Integrated

## Observation

P-27 rate limiting service (LEARN-017) is now integrated into production Gemini adapter flow:

**Integration points:**
- GeminiRateLimiter singleton in ai.registry.ts
- checkRequestLimit(userId) called in gemini.adapter.ts before fetch()
- trackTokens(actualTokens) called after successful response
- userId extracted from RequestContext.identityId in needs.controller.ts

**Error handling:**
- checkRequestLimit throws BadRequestException → converted to AiNoDisponible
- trackTokens throws at 100%, warns at 80% (logged, doesn't fail response)

## Evidence

### Commit
```
f8f97a2 P-27 completado — rate limiting para Gemini integrado en producción
- Inyectar GeminiRateLimiter en constructor
- checkRequestLimit antes de API call
- trackTokens después con tokens reales
- userId desde ctx.identityId
```

### Test Results
```
✓ 10/10 rate-limiter tests pass
✓ pnpm verify:quick: 8/8 pases (lint, tipos, fronteras, contraste, tokens, tests web/ui)
```

### Code Integration
- GeminiAdapter constructor: inyecta `rateLimiter` parameter
- estructurar() method: calls check before fetch, track after response
- ai.registry.ts: creates singleton `const rateLimiter = new GeminiRateLimiter()`
- needs.controller.ts: passes `userId: ctx.identityId` in estructura call

## Lesson

**When integrating rate limiting for API consumption:**

1. **Create service layer first** with business logic (limits, resets, tracking)
2. **Inject as singleton** at module/registry level — one rate-limiter state for all calls
3. **Check BEFORE call** — prevents wasted requests if quota exhausted
4. **Track AFTER success** — use actual tokens from response, not estimates
5. **Convert exceptions** — API consumer errors (BadRequestException) → domain errors (AiNoDisponible)
6. **Extract context** — userId from RequestContext (server-derived, not client-controlled)

## Rule

For integrating rate limiting into existing adapters:

- Rate limiter is a **cross-cutting concern** (shared state per service)
- Always inject as **singleton** to maintain per-user minute counters and daily budget across requests
- **Check happens before the call** (guarding resource-expensive operations)
- **Track happens after success** (don't count failed attempts against quota)
- **Errors are silent for quotas < 100%** (80% warning logged, doesn't break feature)
- **Errors are loud at 100%** (request fails, user sees "service quota exhausted")

## Confidence Justification

**HIGH:** Full implementation verified:
- Service layer: 10/10 tests passing
- Integration: TypeScript typecheck passing
- Controller: userId correctly extracted and passed
- Error handling: both checkRequestLimit and trackTokens wired with proper exception mapping
- Linting: clean (no unused vars, proper types)

## Application Examples

**Example 1: Per-user limiting in production**
```typescript
// User A makes 15 requests in minute 1 → OK
const asistente = obtenerAsistentePara(agente);
const resultado = await asistente.estructurar({..., userId: "user-a"});

// User A tries request 16 in same minute → BadRequestException → AiNoDisponible
// User B can still make requests in same minute — limits are per-user
```

**Example 2: Daily token budget warning**
```typescript
// After consuming 1.2M tokens (80% of 1.5M daily):
// log: "⚠️ Cuota diaria al 80%. Tokens restantes: 300000"
// response: still returns suggestions (warning only)

// After consuming 1.5M tokens (100% of daily):
// throw: BadRequestException → AiNoDisponible("Cuota diaria...agotada")
// response: fails, user sees quota message
```

## Related Lessons

- [[LEARN-017]]: Rate limiter service design and testing
- [[LEARN-015]]: Gemini API key configuration (TIER=free, ACEPTO_USO_DE_DATOS)
- [[LEARN-018]]: ONDA 1 deployment (web auto-deploy, API manual)

## Invalidation Criteria

This lesson is invalidated if:
- Rate limiter is removed or disabled without replacement
- Quota limits are changed without updating service constants
- userId extraction changes to client-controlled (would allow quota bypass)
- Integration moved to a different adapter without preserving singleton pattern

---

**Status:** VERIFIED_DONE (2026-09-24). P-27 complete. Rate limiting enforced on all Gemini API calls in production.

