# Matriz Seguridad/Sesión/Autorización — F4

**Fecha:** 2026-08-31 | **Agentes:** backend (a098da940e7844577) + security (a9157c9799a21ce69) | **WIP:** 1

---

## MATRIZ 1 — Almacenes (DDL | mock | ausente)

| Componente | Estado | Evidencia | Notas |
|---|---|---|---|
| **Postgres** | ✅ Migraciones listas | `vinculaterritorio-repo/db/migrations/0001_*.sql` … `0003_*.sql` | 3 archivos; schema soporta RLS |
| **pgcrypto** | ✅ Presente | `0001:8 CREATE EXTENSION IF NOT EXISTS pgcrypto` | Para hashing passwords (futuro AUTH0) |
| **RLS (need, challenge, audit_event)** | ✅ Habilitado | `0003:34-39 ALTER TABLE ... ENABLE ROW LEVEL SECURITY` | Obligatorio por tenant |
| **vt_app_runtime role (NOBYPASSRLS)** | ✅ Creado | `0003:12-14 CREATE ROLE vt_app_runtime NOLOGIN NOBYPASSRLS` | Imposible saltarse RLS |
| **vt_current_org() function** | ✅ Implementado | `0003:28-31 SELECT set_config('vt.organization_id'...)` | Por-request tenant inyectado |
| **pgvector** | ❌ Ausente | [VACÍO] | Necesario para embeddings IA (futuro; P-03 PROPUESTA) |
| **GCS** | ❌ Ausente | [VACÍO] | STACK rechazó S3 por L-025; almacenamiento blob TBD |

---

## MATRIZ 2 — Sesión HOY vs S-001/CODE-05

| Aspecto | Estado | Evidencia | Hallazgo / CONTRA |
|---|---|---|---|
| **Dónde se crea cookie** | ✅ | `context.controller.ts:88 res.setHeader("set-cookie", ...vt_sid...)` | Endpoint POST /contexts/activate |
| **Nombre cookie** | ✅ vt_sid | `request-context.middleware.ts:37 /vt_sid=([a-f0-9-]+)/` | Valor: UUID |
| **Qué guarda cookie** | ✅ | `request-context.middleware.ts:18-24 MockSession { identityId, membershipId, organizationId, role }` | sessionId + tenant (S-001 carga contexto) |
| **HttpOnly flag** | ✅ Presente | `context.controller.ts:88 HttpOnly` | No accesible desde JS |
| **SameSite flag** | ✅ Lax (correcto) | `context.controller.ts:88 SameSite=Lax` | Protege CSRF; permite navegación cross-site |
| **Secure flag** | ❌ **AUSENTE** | `context.controller.ts:88` — **NO hay `Secure=true`** | 🟡 **HALLAZGO R-04:** Requerido para HTTPS. Fix: agregar `; Secure` si `NODE_ENV=production` |
| **organizationId del cliente** | ✅ CERO (correcto) | `request-context.middleware.ts:78 organizationId: "org-1"` **asignado en servidor, nunca desde body** | ✅ ADR-026 respetado; `packages/contracts/request-context.ts:14` organizationId NUNCA de input |
| **JWT en localStorage** | ✅ CERO (correcto) | [VACÍO — búsqueda sin resultados en codebase] | ✅ No hay tokens en JS; sesión HttpOnly-only |
| **Refresh token / TTL** | ❌ **NO EXISTE** | `mockSessions Map` sin rotación; `middleware línea 26` sin expiración | 🟡 **HALLAZGO R-05:** Sesión estática; vulnerable a token fixation. Fix: implementar en CODE-05 (Auth0 BFF) o mock TTL en Node.js |
| **Timeout sesión** | ❌ **NO CONFIGURADO** | [VACÍO] en `.env.example` ni en código | 🟠 **HALLAZGO R-06:** mockSessions no expira. Fix: `maxAge: 86400` en Secure/HttpOnly/SameSite (esperar Redis en CODE-06 CI o TTL Node.js) |
| **Auth0 BFF (S-001/CODE-05)** | ⚠️ **MOCK aún** | `request-context.middleware.ts:15 "Mock de sesión para VS-01 (AUTH0 es CODE-05, bloqueo A6)"` | ⚠️ **HALLAZGO R-02:** Sesión hardcoded mock; `context.controller.ts:74-81` inyecta `identityId: "user-1"`, `organizationId: "org-1"`. Bloqueante: A6/CODE-05 pendiente |

---

## MATRIZ 3 — Autorización (policy vs RLS)

| Aspecto | Estado | Evidencia | Notas |
|---|---|---|---|
| **PolicyGuard (need.create/view)** | ✅ Implementado | `guards/policy.guard.ts:16 class PolicyGuard` | Decorador @UseGuards(PolicyGuard) en controladores |
| **Acciones evaluadas** | ✅ | `guards/policy.guard.ts:57 const allowedActions = [need.create, need.view, challenge.create, challenge.view]` | Extensible a más acciones |
| **RequestContext inyectado** | ✅ | `request-context.middleware.ts:54 (req as any).context = ctx` | Middleware inyecta tenant per-request; no contaminación global |
| **RLS obligatorio** | ✅ | `need.service.ts:28 withTenantContext(tx, ctx, async (t) => ...)` | Todo query de dominio bajo `withTenantContext` |
| **Implementación withTenantContext** | ✅ | `packages/auth/db-context.ts:21 SELECT set_config('vt.organization_id', $1, true)` | `local=true` aísla entre pool connections |
| **Roles tabla (membership.role)** | ✅ | `0001:51 role text NOT NULL — 'gestor_institucional' \| 'gestor_regional'` | Membership tiene status + valid_from/until (ciclo de vida) |
| **Validación de membresía activa** | ⚠️ **PARCIAL** | `context.controller.ts:72 // FIXME: validar membresía activa vs revocada` | 🟡 **HALLAZGO R-03:** Activar membresía revocada no valida en API (RLS en DB lo atrapa pero no es defensa en profundidad) |

---

## MATRIZ 4 — Huecos Específicos

| Brecha | Esperado (spec) | Estado actual | Evidencia | Acción |
|---|---|---|---|---|
| **B-04 Aislamiento multi-tenant (conversión)** | Need solo accesible/modificable por su tenant | ✅ Implementado | `need.service.ts:77-94 convertirEnDesafio under withTenantContext + RLS challenge.organization_id = vt_current_org()` | Lock escalada: `need.service.ts:79 FOR UPDATE` previene race condition |
| **B-09 Auditoría performed_by_ai** | Distinguir decisiones usuario vs IA | ✅ Schema presente | `0002:54 audit_event.performed_by_ai boolean DEFAULT false` | ⚠️ **HALLAZGO R-05:** Mock nunca se invoca; todos endpoints con `// FIXME: auditar X`. Actualizar en L-040 |
| **A6 Auth0 BFF (CODE-05)** | Sesión validada contra Auth0 | ⚠️ Mock actual | `request-context.middleware.ts:15 "Mock de sesión para VS-01"` | Bloqueador A6; vt-web no existe aún; sesión hardcoded hasta CODE-05 |
| **Secure/HttpOnly/SameSite en todas cookies** | ✅ HttpOnly + SameSite | ⚠️ Parcial | SameSite=Lax ✅; HttpOnly ✅; **Secure ❌** | Fix línea 88 context.controller.ts → agregar `; Secure` si NODE_ENV=production |
| **Timeout persistencia sesión** | TTL en sesión (RFC 6265 recomendado 1h) | ❌ No hay TTL | `mockSessions Map` sin expiración | Esperar Redis en CODE-06 CI o TTL en Node.js mock; P-12 bloqueador |
| **SameSite/Secure en cookie contexto** | Protección CSRF + HTTPS | ✅ SameSite ✅ | `context.controller.ts:88 SameSite=Lax` | Agregar Secure en línea 88 para HTTPS producción |

---

## MATRIZ 5 — Cobertura de Pruebas

| Endpoint | Tipo | Tests Unitarios | Tests HTTP e2e | Tests DB/RLS | CI Status |
|---|---|---|---|---|---|
| **S-001 POST /session** | Autenticación | ❌ app.test.ts:21 (FIXME) | ❌ No existe | — | ❌ P-12 |
| **S-002 (impl S-001)** | Identidad canónica | ✅ need.service.test.ts refs | ❌ No existe | — | ❌ P-12 |
| **S-003 POST /contexts/activate** | Contexto activo | ❌ app.test.ts:27 (FIXME) | ❌ No existe | ❌ Falta caso RLS | ❌ P-12 |
| **S-004 GET / (home)** | Mi trabajo | ❌ No existe | ❌ No existe | ❌ No existe | ❌ P-12 |
| **S-005 POST/PATCH/GET /needs** | Necesidad | ✅ need.service.test.ts (5 tests) | ⚠️ app.test.ts:37-49 (FIXME) | ✅ cross-tenant.sql:52-70 | ❌ P-12 |
| **S-006 POST /needs/{id}/actions/structure-with-ai** | IA HITL | ❌ app.test.ts:57 (FIXME) | ❌ No existe | — | ❌ P-12 |
| **S-007 POST /needs/{id}/actions/convert** | Need→Challenge | ✅ need.service.test.ts:74-93 (T4/T4b) | ⚠️ app.test.ts:52 (FIXME) | ✅ cross-tenant.sql:73-91 | ❌ P-12 |
| **S-008 GET /audit/{type}/{id}** | Auditoría | ❌ app.test.ts:67 (FIXME) | ❌ No existe | ✅ cross-tenant.sql:11-17 | ❌ P-12 |
| **S-009 RLS multi-tenant** | Aislamiento | — | — | ✅ 5 tests; ADR-043 | ❌ P-11 (no Team plan) |
| **TOTAL** | — | 5 ✅ / 13 tests | 0 ✅ / 8 endpoints | 5 ✅ SQL | **0/13 CI** |

---

## RED FLAGS CRÍTICOS — CONTRA

### Seguridad HTTP

| ID | Hallazgo | Ubicación | Severity | Recomendación |
|---|---|---|---|---|
| **R-01** | **app.test.ts vacío:** 8 smoke tests; cada uno `FIXME "hacer request HTTP real"` + `expect(true).toBe(true)` | `apps/api/src/app.test.ts:21-70` | 🔴 CRÍTICO | Implementar Supertest contra API viva; verificar status, headers, body |
| **R-02** | **Sesión hardcoded mock:** inyecta `identityId: "user-1"`, `organizationId: "org-1"` | `context.controller.ts:74-81` | 🟡 ALTO | Anotar "sesión mock hasta CODE-05 Auth0 BFF"; bloqueante para staging |
| **R-03** | **POST /contexts/activate sin validación de membresía activa:** `// FIXME: validar vs revocada` | `context.controller.ts:72` | 🟡 ALTO | Verificar membership.status='active' + valid_until > now antes de activar |
| **R-04** | **POST /needs acepta título/descripción vacíos:** `{ title: "", description: "" }` → 201 draft | `needs.controller.ts:102-115` | 🟡 MEDIO | Definir mínimo: título `length >= 3` (P-24 decision) |
| **R-05** | **Auditoría mock nunca se invoca:** AuditController.recordEvent() **no llamado**; `// FIXME: auditar X` en todos handlers | `audit.controller.ts + all handlers` | 🔴 CRÍTICO | Invocar AuditController.recordEvent() en need.create/convert/apply-ai; verificar en tests |
| **R-06** | **Tests no verifican detail en auditoría:** need.service.test.ts:T3 valida solo `"subjectId"`; no verifica ausencia de `original_text`/`description` | `need.service.test.ts:63-71` | 🟡 MEDIO | Extender test: `expect(audit.detail).not.toHaveProperty('description')` (D5 §2.2 compliance) |
| **R-07** | **GET /session sin autenticación retorna 400, no 401** | `session.controller.ts:17-24` | 🟡 MEDIO | HTTP semantics: 401 UNAUTHORIZED (no autenticado), 400 BAD REQUEST (validación fallida) |
| **R-08** | **ListContexts retorna array vacío (nunca consulta DB)** | `context.controller.ts:48-53 FIXME` | 🟠 BAJO | Consultar DB; retornar memberships del usuario activo |

### Multitenancy & RLS

| Caso | Esperado | Testing | Hallazgo |
|---|---|---|---|
| Usuario A lee Need de B | 404/403 VT_NOT_FOUND | ✅ SQL cross-tenant.sql:20-28 | **Falta test HTTP e2e:** curl User A vs /needs/{needId_B} |
| Activar membresía revocada | 403 VT_CONTEXT_INVALID | ❌ No existe | Spec exige; no hay vitest ni SQL; R-03 aplica |
| organizationId en POST /needs body | Ignorado; fila en org del contexto | ✅ need.service.test.ts:54-60 (T2) | ✅ Unitario; falta test HTTP |
| Usuario A modifica/borra Need de B | Zero filas; RLS bloquea | ✅ SQL cross-tenant.sql:73-91 | **Falta test HTTP e2e:** UPDATE/DELETE via API |
| vt_app_runtime desactiva RLS | Error insufficient_privilege | ✅ SQL cross-tenant.sql:94-106 | ✅ Cubierto (ADR-043) |
| Auditoría de cambio multitenancy | detail anónimo; sin PII | ❌ No existe | S-008 + D5 §2.2 exigen; sin tests HTTP |

---

## Adiciones a PREGUNTAS_ABIERTAS.md

### Hallazgos no bloqueantes → Capitalizados como C-01..C-04

| C# | Título | Contexto | Acción | Quién |
|---|---|---|---|---|
| **C-01** | Cobertura HTTP e2e de seguridad multitenancy | Tests SQL existen; faltan pruebas contra API viva (R-01, R-03, multitenancy matrix) | Crear apps/api/src/integration.test.ts con Supertest + 2 tenants | Tech Lead (post CODE-05) |
| **C-02** | Auditoría real nunca se invoca | 8 endpoints con `// FIXME: auditar X`; AuditController.recordEvent() dead code | Invocar en need.create, convert, apply-ai; extender tests a vitest + app.test.ts | Tech Lead (pre merge CODE-03) |
| **C-03** | Sesión mock vs Auth0 BFF | Controllers inyectan `identityId: "user-1"`, `organizationId: "org-1"`; no válido sin OAuth | Anotar "mock hasta CODE-05"; bloquear merge staging sin Auth0 real | Tech Lead + DevOps |
| **C-04** | GitHub Team + CI workflows | cross-tenant.sql + pnpm test no automátizados (P-11, P-12 bloqueantes) | Crear .github/workflows/security-tests.yml; trigger en PR a main | DevOps / GitHub owner |

### Decisiones pendientes → Agregadas como P-21..P-24

| P# | Pregunta | Quién | Impacto | Deadline |
|---|---|---|---|---|
| **P-21** | Tests HTTP e2e de multitenancy: ¿Supertest en apps/api/ o Playwright en e2e/ separate? | Tech Lead | Cobertura seguridad S-009 | Antes de CODE-05 merge |
| **P-22** | Auditoría detail: ¿registrar en AuditEvent en toda creación/edición o solo en conversión/IA (hoy mock)? | Tech Lead + Legal | D5 §2.2 compliance | Antes de staging |
| **P-23** | GitHub Team plan (P-11): ¿Se contrata ahora o diferir a producción? | Sponsor | CI cross-tenant obligatoria | Antes de gate C5 |
| **P-24** | Criterio de "título completo" en need (S-005): ¿longitud mínima > 0, o permitir borrador vacío (hoy sí)? | Product + Requirements | Validación POST /needs | Antes de gate C1 |

---

## Resumen Ejecutivo

**Status CODE-03 post verificación (L-038):**
- ✅ RLS + withTenantContext materializados (need, challenge, audit_event bajo tenant context)
- ✅ organizationId NUNCA del cliente (ADR-026 respetado)
- ✅ NO hay JWT/localStorage (sesión HttpOnly-only)
- ✅ performed_by_ai en schema auditoría (B-09 schema completado; invocación mock R-05)
- ✅ Aislamiento multi-tenant en conversión (B-04 + lock escalada)
- ✅ PolicyGuard evalúa need.create/view/challenge.*

**Hallazgos Críticos (no bloqueantes para deploy CODE-03, sí para staging):**
1. **R-01:** app.test.ts vacío (0 HTTP tests reales; 8 placeholders)
2. **R-05:** Auditoría nunca se invoca (8 endpoints con FIXME)
3. **R-02:** Sesión mock hardcoded (bloqueante CODE-05)

**Hallazgos Medios (fix recomendado post L-040):**
1. **R-04:** Secure=true ausente en cookie (HTTPS)
2. **R-03:** Validación de membresía revocada en API (RLS lo atrapa, pero no defensa en profundidad)
3. **R-06:** Tests no verifican PII en auditoría (D5 §2.2)

**Blockers CI:**
- **P-11:** GitHub Team plan (cross-tenant.sql no corre en CI)
- **P-12:** .github/workflows/ ausente

**Próximo paso:** Integrar C-01..C-04 y P-21..P-24 en PREGUNTAS_ABIERTAS.md; registrar L-040 en LEDGER; actualizar SESSION_STATE a Tanda 1 (Textarea) || Matriz completa.

---

## Referencias

- **L-035:** CODE-03 implementación (NestJS)
- **L-038:** CODE-03 verificación (vitest 17/17, check:contrast 39/39, boundaries ✅)
- **L-039:** Input completado (Tanda 1, átomo 2)
- **G-CODE-03.md:** Gate cerrado APPROVE_WITH_FINDINGS
- **spec.md:** S-001..S-009 contratos
- **ADR-026, ADR-043:** organizationId, RLS no bypass
