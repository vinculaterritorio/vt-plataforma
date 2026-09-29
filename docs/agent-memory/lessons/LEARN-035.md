---
id: LEARN-035
date: 2026-09-25
task: "#4 (T-TEST): el paso de tipos de pnpm verify fallaba con TS1016 en auth.controller.ts"
component: "apps/api/src/modules/auth/auth.controller.ts"
type: LESSON
memory: falla
title: "TypeScript Parameter Ordering in NestJS Controllers"
status: ACTIVE
confidence: MEDIUM
name: typescript-parameter-order
description: "Required parameters must precede optional ones in NestJS decorators"
error_code: "TS1016"
tags:
  - typescript
  - nestjs
references:
  - "issue:#4"
  - "file:apps/api/src/modules/auth/auth.controller.ts"
supersedes: []
---

## TypeScript Parameter Ordering in NestJS Controllers

### The Trap

NestJS decorators like `@Res()` (mandatory) and `@Query()` (optional) must follow **TypeScript's function parameter ordering rule**: required parameters come before optional ones.

**What broke:**
```typescript
// ❌ WRONG — optional after required
async devLogin(@Query("identity_id") identityId?: string, @Res() res: Response) { ... }
// TS1016: A required parameter cannot follow an optional parameter
```

### The Fix

Reorder decorators so mandatory parameters come first:

```typescript
// ✅ CORRECT — required first
async devLogin(@Res() res: Response, @Query("identity_id") identityId?: string) { ... }
```

### Why This Matters

- NestJS parameter injection decorators translate to function parameters in declaration order
- TypeScript enforces strict parameter ordering at the **language level**, not the framework level
- A missing `?` on a param that looks optional makes TS think it's required → ordering error
- Fix is orthogonal to the logic: just reorder, same semantics

### Detection Pattern

```bash
# Search for @Res, @Body, @Param (usually required) after @Query, @Headers (usually optional)
grep -n "@Query\|@Headers\|@Res\|@Body" apps/api/src/**/*.ts
# Compare line-by-line order
```

### Related Issues

- #4 (T-TEST): This was the blocker preventing `pnpm verify` types pass
- TS2345: If `createSession()` receives wrong shape (object vs. string), also TS error

---

**Lesson validated:** 2026-09-25, auth.controller.ts:688 fixed, types compile ✓
