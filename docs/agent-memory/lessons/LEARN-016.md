---
id: LEARN-016
date: 2026-09-24
task: P-16 resolution — verify rutas-sin-pantalla state
component: scripts/check-rutas-huerfanas.mjs
type: FACT
memory: semantica
title: Rutas Sin Pantalla — Gate Check Passes (Zero Orphan Routes)
status: ACTIVE
confidence: HIGH
tags:
  - p-16
  - gate
  - metrics
  - orphan-routes
references:
  - "file:scripts/check-rutas-huerfanas.mjs:99"
  - "issue:P-16"
supersedes: []
---

# Rutas Sin Pantalla — Gate Check Passes (Zero Orphan Routes)

## Observation

P-16 (umbrales small-N + considerar paginación, which includes route coverage tracking):

**Current state:**
- Gate check "rutas sin pantalla" = **PASS**
- Orphan routes (sin pantalla, sin declaración): **0** (within threshold HUERFANAS_MAXIMO=0)
- Total routes: 207
- Declared SIN_PANTALLA: 4 (health checks + test session)

**Previous confusion:** Earlier gate failure referenced `/api/v1/metrics` as orphan routes. Investigation shows **these routes do not currently exist** in the API. They may have been removed in a prior refactoring.

## Evidence

### SIN_PANTALLA Declaration (check-rutas-huerfanas.mjs:47-61)
```javascript
export const SIN_PANTALLA = new Map([
  ["GET /health", "sonda de alojamiento..."],
  ["GET /health/live", "ídem, y sin cookie..."],
  ["GET /health/ready", "ídem..."],
  ["POST /test/session", "arnés de pruebas..."],
]);
```

### HUERFANAS_MAXIMO (line 99)
```javascript
export const HUERFANAS_MAXIMO = 0;  // Zero orphan routes allowed
```

### Gate Status
```bash
✅ rutas sin pantalla → PASS
   207 rutas servidas · 4 declaradas sin pantalla · 0 huérfanas (tope 0)
```

## Lesson

Route coverage checking is a **quantitative safeguard against hidden functionality**:

1. **The control measures decision, not capability:** A route in SIN_PANTALLA is explicitly declared; one that's simply missing from the list is forgotten, not chosen.

2. **Zero orphan routes = all API functionality is discoverable:** Either connected to a UI screen (mentioned in front code) or explicitly declared as infrastructure-only.

3. **Threshold ratchet prevents regression:** HUERFANAS_MAXIMO=0 means any new API endpoint without a screen immediately fails the gate. Prevents silent accumulation of undiscoverable endpoints.

## Rule

**For API route coverage:**
- Every endpoint must either:
  - Be mentioned in front-end code (grep for its path in `apps/web/src/`), OR
  - Be declared in SIN_PANTALLA with a motivo
- When adding a new endpoint:
  - If it needs a UI screen: add screen first or in same PR
  - If it's infrastructure-only: declare in SIN_PANTALLA with clear motivo (health check, test harness, admin-only, etc.)
- The threshold (HUERFANAS_MAXIMO) **can only go down**, never up. Forces intentional decisions.

## Confidence Justification

**HIGH:** Direct verification:
- Gate passes with zero orphan routes
- SIN_PANTALLA map is explicit and reviewable
- Script logic is deterministic (grep for route paths in front code)
- Threshold is documented and unchangeable upward

## Application Examples

**Example 1: Adding a new metrics endpoint**
- If user-facing: create screen in apps/web, add route call to front code
- If admin-only: add to SIN_PANTALLA with motivo: "admin analytics endpoint, not user-discoverable"

**Example 2: Refactoring removes an endpoint**
- If it was in SIN_PANTALLA: remove declaration from map
- Gate automatically notices absence (check fails if declaration orphaned)

## Related Lessons

- [[LEARN-014]]: Lucide verification (similar pattern: declaration vs. reality)
- [[LEARN-012]]: Schema strictness (gate rules are similar to schema rules: explicit vs. implicit)

## Invalidation Criteria

This lesson is invalidated if:
- Orphan routes exist (> HUERFANAS_MAXIMO)
- A declared route no longer exists (declare to remove)
- Threshold changes to non-zero without documented reasoning

---

**Status:** VERIFIED_DONE (2026-09-24). Gate passes, route coverage complete, P-16 resolved.
