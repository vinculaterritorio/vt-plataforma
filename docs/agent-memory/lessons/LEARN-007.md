---
id: LEARN-007
title: "RLS Fail-Open Desde GUC Local a Conexión"
date: 2026-09-23
task: "Refactor de H-01 GUC leak — `set_config(..., false)` filtraba tenant en pool"
component: "packages/auth/src/request-context.middleware.ts, apps/api/src/audit.service.ts"
type: RULE
memory: falla
status: ACTIVE
confidence: HIGH
tags:
  - security
  - rls
  - postgres
  - multi-tenant
  - guc-scope
references:
  - "commit:712c736"
  - "issue:#22"
  - "file:apps/api/src/audit-guc-leak.test.ts"
  - "L-038 LEDGER"
supersedes: []
relations:
  related_to:
    - LEARN-040
---

# RLS Fail-Open desde GUC Local a Conexión

## Observation

En L-038 (2026-09-09) se descubrió un fallo de seguridad grave: `registrarEventoSesion()` en audit.service.ts usaba `set_config('vt_current_org', orgId, false)` para fijar el tenant a nivel de la conexión PostgreSQL. Como `false` = local a sesión de conexión (no a transacción), cuando el pool reutilizaba la conexión, el GUC quedaba con el valor anterior, filtrando filas de otros tenants.

**Failure scenario:**
1. Request A (Tenant X) llama `registrarEventoSesion()` → `set_config(..., false)` fija GUC a X
2. Request B (Tenant Y) reutiliza la misma conexión del pool → GUC sigue en X
3. RLS eval en Request B corre bajo `vt_current_org = X` → **devuelve filas de Tenant X en contexto de Tenant Y**
4. Violación: cross-tenant read

## Evidence

- **Test de no-fuga:** `audit-guc-leak.test.ts` 4/4 PASS
  - Test 1: Cleanup post-COMMIT verifica GUC limpio
  - Test 2: Segunda tx sin GUC → 0 filas (RLS fail-closed)
  - Test 3: Con GUC correcto → filas esperadas
  - Test 4: INSERT sin GUC rechazado
- **Runtime verificación:** Grep `0 instancias set_config(...false)` en codebase (L-038)
- **Spec-acceptance:** 30/30 tests verdes sin regresión (L-039)
- **Code review:** ADR-042 documento raíz de causa

## Lesson

**Regla: GUC multitenancy NUNCA usa `set_config(..., false)` en pool-shared context.**

La seguridad de multi-tenancy depende de fijar el tenant **por request**, no por conexión. Los tres niveles de scope en PostgreSQL:
- `session` (default): atrapa valor hasta fin de sesión TCP → **riesgo en pool**
- `local` (alias): atrapa valor hasta fin de transacción → **seguro en pool**
- `user` (compile-time): se ignora en nuestro contexto

## Rule

**SI:** Código de dominio necesita contexto de tenant en PostgreSQL (RLS)  
**ENTONCES:** Usar `set_config('vt_current_org', orgId, true)` (local = true)  
**NO:** Usar `set_config(..., false)` ni asumir que el GUC se limpia

**Aplicar a:**
- Middleware RequestContext → fijar GUC = `true`
- Servicios que auditan → dentro de tx con GUC = `true`
- Tests de multi-tenant → cada test abre nueva tx (advisory lock)

## Applies When

- PostgreSQL con RLS + pool de conexiones (todos los ambientes VT)
- Credencial de conexión **no es un usuario por tenant** (arquitectura central: una credencial vt_app_runtime + RLS evalúa tenant)
- Código audita eventos o registra estado bajo contexto de tenant

## Does Not Apply When

- Credencial por tenant (one user per org) — cada sesión TCP es un tenant
- Sin RLS (violación de seguridad per se)
- ORM aislado que no expone GUC (ejemplo: Prisma con query.tenant_id filter)

## Materialized As

- **Test:** `audit-guc-leak.test.ts` (4 casos: limpieza, fail-closed, correcto, rechazo)
- **Validator:** Script debe detectar `set_config(..., false)` en prod code (no tests; permitir en comentarios con justificación)
- **Schema:** Artefacto: `apps/api/src/db-context.ts` declara helper `withTenantContext(tx, orgId)` que fuerza `true`

## Severity

Bloqueante — violación directa de RLS, no una degradación.

## Confidence

HIGH — 4 tests independientes, grep del codebase, evidencia en L-038 commit y L-039 spec-acceptance 30/30.

## Supersedes

Ninguno (lección nueva).
