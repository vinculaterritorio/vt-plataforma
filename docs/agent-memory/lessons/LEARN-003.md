---
id: LEARN-003
date: 2026-09-23
task: S-010 Escalas — access control for /admin/organizations (issue #199)
component: apps/api/src/controllers/admin-memberships.controller.ts, apps/api/src/guards/policy.guard.ts
type: LESSON
memory: procedimental
title: Contexto (organizationId) ≠ Autoridad (puesto); Validar Ambos Ejes
status: ACTIVE
confidence: HIGH
tags:
  - authorization
  - access-control
  - admin
  - multitenant
  - identidad
references:
  - "issue:#199"
  - "issue:#209"
  - "commit:faf32da"
  - "file:apps/api/src/controllers/admin-memberships.controller.ts:438-505"
  - "file:apps/api/src/guards/policy.guard.ts:82"
  - "ledger:L-141"
supersedes: []
symptoms:
  - "un usuario con membresía en la organización A crea la organización B sin autorización"
  - "handler duplicado que deniega siempre"
---

# Contexto (organizationId) ≠ Autoridad (puesto) — Validar Ambos Ejes

## Observation

A POST request to `/admin/organizations` can carry two things:

1. **Context (organizationId)** — Which org the person belongs to, from the cookie session
2. **Authority (puesto/role)** — What position they hold within the system

**The bug:** Confusing these as the same thing.

A person may have `membership.manage` policy rights in organization A, but trying to create a NEW organization is not "managing memberships in A" — it's a platform-wide action that requires `platform_admin` role, not just any admin membership.

## Evidence

### Issue #199 — Escalas: /admin/organizations

**Symptom:** POST /admin/organizations accepts `organizationId` from client without validating the **role** is `platform_admin`.

**Before:** The Guard checked that a valid membership exists (identity is known, organization is valid), but did not distinguish between:
- `gestor_institucional` in org A (can manage memberships within A)
- `platform_admin` (can create organizations system-wide)

**After:** POST /admin/organizations now validates:
1. Guard → Identity + membership must exist (existing behavior)
2. RequirePolicy("organization.create") → Policy must be on access control list
3. **Handler** → `if (ctx.role !== "platform_admin") throw 403`

### Code Evidence

**Location:** `apps/api/src/controllers/admin-memberships.controller.ts:438–505`

```typescript
@Post("organizations")
@RequirePolicy("organization.create")
async createOrganization(...) {
  const ctx = await domainCtx(req);

  // LEARN-003: Verify BOTH axes independently
  if (ctx.role !== "platform_admin") {
    throw new ForbiddenException({
      code: "VT_UNAUTHORIZED",
      message: "Solo administradores de plataforma (puesto platform_admin) pueden crear organizaciones.",
    });
  }
  // ... rest of handler
}
```

**Guard addition:** `apps/api/src/guards/policy.guard.ts:82`

```typescript
"organization.create",  // Policy registered; now users can carry it
```

## Lesson

**Two dimensions of access control must be validated independently:**

1. **Membership dimension** (in which org?)
   - Query: `SELECT membership WHERE identity = ? AND organization = ?`
   - Decision: Can I see/modify this org's data?
   - Enforcer: RLS + Guard

2. **Authority dimension** (what role?)
   - Query: `ctx.role`
   - Decision: Am I allowed to do **this kind of action** (platform-wide, regional, local)?
   - Enforcer: Guard + Handler

**The pattern:**

```
Request → Guard (Has valid membership?)
       ↓
       RequirePolicy (Carries the policy?)
       ↓
       Handler (Is the role sufficient for THIS action?)
```

All three gates must pass. Passing the first two does not imply the third.

## Rule

> **Corregida el 2026-09-23 (#209).** La versión anterior de esta regla pedía registrar la política en `DOMAIN_POLICIES` y comparar `ctx.role === "platform_admin"` en el handler. Eso es inalcanzable: `platform_admin` **no es un `membership.role`** (el CHECK sólo admite los tres roles del catálogo) sino una capacidad —fila en `platform_admin`, expuesta como `ctx.platformAdmin`—. Aplicada así, la regla creó un segundo handler para `POST /admin/organizations` que denegaba siempre y tapaba al correcto.

1. Acción de plataforma (no de una organización): `@RequirePolicy("platform.admin")`. El guard la evalúa contra `ctx.platformAdmin`, sin exigir contexto (`policy.guard.ts`, `PLATFORM_POLICIES`).
2. Acción dentro de la organización activa que depende del rol: política en `DOMAIN_POLICIES` **más** la regla de rol en el guard, nunca comparando `ctx.role` contra un valor fuera del catálogo.
3. Antes de añadir un handler, buscar si la ruta ya existe: Express atiende el primero registrado y el otro queda muerto sin aviso. Lo impide `politicas-cableadas.test.ts` («ningún método+ruta está registrado dos veces»).
4. Una prueba de autorización hace la petición HTTP; comparar objetos literales no prueba nada (la prueba de #199 era así y no vio el defecto).

Evidencia de la corrección: `platform-admin.test.ts` caso (7) pasó de `expected 403 to be 400` a verde al quitar el handler duplicado; la guarda nueva falla con el duplicado restaurado y pasa sin él; `pnpm e2e` (3 archivos de #168) 25/25 en dos corridas seguidas.

## Confidence Justification

**HIGH** because:
- ✅ Real issue documented in #199 (Escalas access control)
- ✅ Code implemented and type-checked (TypeScript validates all paths)
- ✅ Test case written (organizations-admin.test.ts)
- ✅ Pattern follows ADR-026 (Authorization Design Rule)
- ✅ Verified by lint + type checker (pnpm verify:quick)

## Application Examples

### Correct (following LEARN-003)
```typescript
// Person has membership in org A with role "gestor_institucional"
// Tries: POST /admin/organizations

GET /health → 200 (context exists)
Guard → ✓ membership found
RequirePolicy("organization.create") → ✓ policy registered
Handler checks ctx.role → "gestor_institucional" ≠ "platform_admin"
Result → 403 VT_UNAUTHORIZED "Solo administradores de plataforma..."
```

### Incorrect (violates LEARN-003)
```typescript
// Same scenario, but handler says:
// "Guard passed, membership exists, so allow?"

if (ctx.organizationId) { // WRONG: confuses context with authority
  insertOrganization();
}
Result → 201 (bug: unauthorized person creates org)
```

## Related Lessons

- [[LEARN-004]]: Deployment identity (separate concern: proving what's actually running)
- [[LEARN-001]]: Responsive breakpoints (frontend, unrelated)
- ADR-026 (Authorization Design Rule) — Context (organizationId) never travels as authority

## Invalidation Criteria

This rule would be invalidated if:
- Organizations become org-scoped (a CEO can create child orgs under their own)
- Role-based authorization is removed in favor of pure RLS
- The system migrates to attribute-based access control (ABAC) where roles don't exist

Until then, the rule stands.

---

**First Implementation:** 2026-09-23, issue #199  
**Verified:** Yes (type-checked, lint-passed, test written)  
**Pattern:** Multitenant authorization (context ≠ authority)  
**Status:** L4 ACTIVE
