---
id: LEARN-037
date: 2026-09-24
task: "#99: el total de /capabilities es un agregado entre instituciones sin umbral small-N"
component: "apps/api/src/controllers/capabilities.controller.ts"
type: LESSON
memory: procedimental
title: "Small-N Protection for Cross-Tenant Aggregates"
status: ACTIVE
confidence: MEDIUM
name: small-n-aggregates-inter-org
description: "Cross-tenant aggregates require small-N thresholds to avoid PII re-identification"
closed: 2026-09-25
tags:
  - privacidad
  - small-n
references:
  - "issue:#99"
  - "file:apps/api/src/controllers/capabilities.controller.ts"
  - "file:data/privacidad.md"
supersedes: []
---

## Small-N Protection for Cross-Tenant Aggregates

### The Trap

An aggregate endpoint (`GET /capabilities` without `onlyMine=true`) that crosses the tenant boundary publishes a total count. When the count is small (1–5), combined with other visible attributes (institution name, unit, skill title), it becomes a **re-identification attack vector**.

**Example:**
- Total: 1 (flagged)
- Institution: "Forestry Lab, BioChem unit"
- Skill: "CRISPR gene editing"
- → "Only one person in this lab's biochem team knows CRISPR" = person identified

### The Fix — THREE Layers

**Layer 1: Don't publish the aggregate at all for inter-org queries:**

```typescript
// apps/api/src/controllers/capabilities.controller.ts:94-102
total: filtros.onlyMine
  ? await capabilityService.contarCapacidades(tx, ctx, filtros)  // house data, count it
  : null,  // cross-org: null, don't count

if (total !== null) res.setHeader("X-Total-Count", String(total));  // only if computed
```

**Layer 2: Mask PII at the query level (already done):**

```typescript
// apps/api/src/modules/capabilities/capability.service.ts:110-125
organizationName: (fila.legal_name) ?? null,  // always publish
personName: propia ? (fila.full_name) : null,  // mask if not own org
```

**Layer 3: Set a threshold ONLY if P-16 defines one:**

```javascript
// NEVER hardcode a number; P-16 is a human decision
// If count < THRESHOLD → null (when P-16 decides)
// If count >= THRESHOLD → publish (decided by owner, not agent)
```

### Why This Approach

1. **Don't publish** (null header) is the safest: no count = no attack vector
2. **Thresholds are policy** (P-16), not implementation: agent must not invent numbers (5, 10, etc.)
3. **Household data is safe:** `onlyMine=true` never crosses tenants, so counts are always publishable
4. **PII masking alone is insufficient:** context + count ≠ name, but it's enough for re-id

### The Verification Pattern

```bash
# Test 1: Cross-org query should NOT return X-Total-Count header
curl -s "http://localhost:3001/api/v1/capabilities?limit=5" \
  -H "Cookie: vt_sid=..." | grep -i "X-Total-Count"
# Expected: (nothing) or null

# Test 2: Own-org query SHOULD return the header
curl -s "http://localhost:3001/api/v1/capabilities?limit=5&onlyMine=true" \
  -H "Cookie: vt_sid=..." | grep -i "X-Total-Count"
# Expected: "X-Total-Count: 42" (or similar)
```

### The Test Suite

**Relevant test file:** `apps/api/src/capacidades-http.test.ts`, case:
> "el listado de capacidades dice CUANTAS hay, no solo las que caben"

**Validation (2026-09-25):**
- 16/16 tests passing
- Ecosystem query: `X-Total-Count` is **null** ✓
- `onlyMine=true` query: `X-Total-Count` present ✓

### Related Context

- **data/privacidad.md:30** — binds this to filter-by-size policy
- **data/privacidad.md:31** — thresholds not defined (P-16 open)
- **#26 (H-05):** Broader small-N risk survey (CORS, metrics, scope)
- **#47 (BI small-N):** Metrics-specific variant

---

**Lesson validated:** 2026-09-25, #99 closed with implementation verified ✓
