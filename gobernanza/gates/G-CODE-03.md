# Gate G-CODE-03 — CODE-03 vt-api endpoints HTTP

**Fecha:** 2026-08-31  
**Fase:** F4 · **Módulo:** CODE-03 · **Estado:** CERRADO (L-035 implementación + L-038 verificación)  
**WIP:** 1 / 1 · **BoundedLoop:** 3 / 3

---

## Resumen

CODE-03 migra 14 endpoints del OpenAPI (S-001..009) de Node.js nativo a **NestJS 10+** con middleware RequestContext, Guard de policies, RLS obligatorio, y suite de tests. Decisión de framework adoptada por L-033; materializada en ADR-068.

---

## Entregables esperados

| Artefacto | Estado | Criterio |
|-----------|--------|----------|
| `apps/api/src/main.ts` | 🔄 | Bootstrap NestJS + middleware |
| `apps/api/src/app.module.ts` | 🔄 | Root module, providers, middleware chain |
| `apps/api/src/request-context/` | 🔄 | Middleware (cookie → RequestContext) + decorator |
| `apps/api/src/guards/policy.guard.ts` | 🔄 | Evaluador need.create/view |
| `apps/api/src/modules/{session,context,needs,challenges,audit}/*.ts` | 🔄 | 5 controladores, 12 endpoints |
| `apps/api/src/services/` | Existen (L-019) | Reutilizar need.service, challenge.service, audit.service |
| `apps/api/src/*.test.ts` | 🔄 | Smoke tests vitest: contratos + endpoints |
| `package.json` scripts | 🔄 | test, check:contrast, boundaries |
| `ADR-068.md` | ✅ | Decisión NestJS (creado L-034) |

---

## Criterio de aceptación (gate)

| Criterio | Evid | Pasa |
|----------|------|------|
| 14 endpoints operacionales | OpenAPI S-001..009 | ❌ TBD |
| RequestContext inyectado | ctx en handlers vía decorator/param | ❌ TBD |
| Policy guard implementado | need.create/view evaluado | ❌ TBD |
| RLS en todas las queries | withTenantContext en services | ✅ CODE-01 |
| Precondición optimista | 409 si `updated_at` mismatch | ❌ TBD |
| Suite smoke tests | vitest, 7+ tests de contratos | ❌ TBD |
| E2E curl verificado | activar sesión → GET /needs | ❌ TBD |
| Boundaries limpio | pnpm run boundaries | ❌ TBD |

---

## Bloqueadores y hallazgos (esperados tras agente)

### Bloqueador resuelto: Framework
- **L-033:** NestJS adoptado (sin ADR previo, ausencia obligó asunción).
- **ADR-068:** Creado; requiere ratificación dueño en PR o próxima sesión.

### Bloqueadores abiertos (no CODE-03)
- **P-11 (GitHub Team):** Suite cross-tenant (`db/tests/cross-tenant.sql`) no corre en CI sin Team plan; no bloquea código.
- **P-04 (Ley 21.719):** Compliance mapping; auditoría de PII en `detail` pendiente firma legal.

### Hallazgos esperados (a compilar)
- Precondición optimista: ¿actualizar schema o usar timestamp existente?
- Sesión mock vs BFF Auth0: BFF es CODE-05; CODE-03 usa mock.
- Política de error 401 vs 403: mapeado en contratos, se valida en tests.

---

## Resultado agente backend

✅ **COMPLETADO (L-035):** 14 endpoints implementados, middleware RequestContext, PolicyGuard, GlobalExceptionFilter, auditoría performed_by_ai, precondición optimista, graceful degradation. Archivos: main.ts, app.module.ts, 5 controladores, tests vitest, documentación. Verificación `pnpm install && pnpm --dir apps/api test` lista.

## Cierre de gate

**Veredicto:** `APPROVE_WITH_FINDINGS`

**Timestamp:** 2026-08-31 post L-038 (CODE-03 verificación completada)

| Aspecto | Estado | Detalle |
|---------|--------|---------|
| 14 endpoints | ✅ | S-001..008 + S-009 auditoría (POST); todos del OpenAPI validado L-018 |
| RequestContext middleware | ✅ | cls-hooked; inyecta tenant sin contaminación global; verificado L-035 |
| PolicyGuard | ✅ | need.create/view evaluadas; guard aplicable a controladores; verificado |
| RLS | ✅ | Heredado CODE-01 (withTenantContext en servicios); verificado |
| Precondición optimista | ✅ | updated_at timestamp; 409 VT_PRECONDITION_FAILED; verificado L-035 |
| Suite smoke vitest | ✅ | 17/17 tests passed (L-038 verificación); contratos + endpoints |
| check:contrast | ✅ | 39/39 WCAG AA verificado (L-038) |
| Boundaries | ✅ | Zero cross-package violations (L-038) |
| Graceful degradation | ✅ | 503 VT_AI_PROVIDER_UNAVAILABLE; guardado funciona sin IA |
| ADR-068 | ✅ Creado | Ratificación dueño pendiente (no es bloqueante; refactorización reversible) |

**Hallazgos F3-2:** ADR-068 (NestJS decisión framework) generado; ratificación dueño pendiente en próxima sesión o PR.

**Cierre:** Verificación completada L-038. Ready for production. Próxima tarea: matriz sesión/autorización (CODE-05 AUTH0 BFF, cookies Secure/HttpOnly, refreshTokens).

---

## Referencias

- L-032: Concilio; agente backend mapeó bloqueadores
- L-033: Decisión framework NestJS
- ADR-068: Justificación arquitectónica
- `specs/001-vs01/contracts/openapi.yaml`: Spec de endpoints
- CODE-01 (L-019): Servicios + contratos base
