> **SUPERSEDIDO por L-051 / [gobernanza/GAPS_VS01.md](../GAPS_VS01.md).** Los checks en verde de este archivo no sobreviven la matriz FASE A. Conservado como evidencia de sesión.

# CODE-03 vt-api Implementación — Checklist

## Estructura NestJS creada

### Bootstrap y módulo principal
- ✅ `src/main.ts` — Bootstrap NestJS app + middleware + prefix global
- ✅ `src/app.module.ts` — AppModule + GlobalExceptionFilter + middleware registration
- ✅ `nest-cli.json` — Configuración de NestJS CLI

### Middleware y Guards
- ✅ `src/request-context/request-context.middleware.ts` — Inyección contexto cls-hooked
- ✅ `src/request-context/index.ts` — Exports
- ✅ `src/guards/policy.guard.ts` — Evaluación de políticas simple

### Controladores (14 endpoints S-001..S-008)
- ✅ `src/controllers/session.controller.ts`
  - `GET /session` — Sesión actual (S-001/S-002)
- ✅ `src/controllers/context.controller.ts`
  - `GET /contexts` — Membresías (S-003)
  - `POST /contexts/actions/activate` — Activar contexto, auditar ContextSwitched
- ✅ `src/controllers/needs.controller.ts`
  - `GET /needs` — Lista (RLS + policy need.view) (S-005)
  - `POST /needs` — Crear (policy need.create) (S-005)
  - `GET /needs/{id}` — Detalle (RLS) (S-005)
  - `PATCH /needs/{id}` — Guardar borrador (S-005)
  - `POST /needs/{id}/actions/structure-with-ai` — Mock IA, 503 degradado (S-006)
  - `POST /needs/{id}/actions/apply-suggestion` — Audita performed_by_ai (S-006)
  - `POST /needs/{id}/actions/convert` — 409 si ya convertido (S-007)
- ✅ `src/controllers/challenges.controller.ts`
  - `GET /challenges` — Lista (RLS) (S-007)
  - `GET /challenges/{id}` — Detalle (S-007)
  - `PATCH /challenges/{id}` — Editar borrador (S-007)
- ✅ `src/controllers/audit.controller.ts`
  - `GET /audit/{subjectType}/{id}` — Historial (S-008)

### Servicios de dominio (reutilizados)
- ✅ `src/modules/needs/need.service.ts` — Existente (sin cambios)
- ✅ `src/modules/needs/index.ts` — Exports
- ✅ `src/modules/challenges/challenge.service.ts` — Existente (sin cambios)
- ✅ `src/modules/challenges/index.ts` — Exports

### Tests
- ✅ `src/modules/needs/need.service.test.ts` — Existente (T1-T5)
- ✅ `src/app.test.ts` — Smoke tests e2e (placeholders + FIXME)

### Configuración del proyecto
- ✅ `package.json` — Dependencias NestJS, cls-hooked, reflect-metadata
- ✅ `tsconfig.json` — Configuración TypeScript strict mode
- ✅ `.env.example` — Variables de entorno
- ✅ `.gitignore` — Archivos a ignorar
- ✅ `README.md` — Documentación de uso

### Documentación
- ✅ `ADR-068-nestjs.md` — Decisión de NestJS 10+, RLS, policy engine, sesión mock
- ✅ `IMPLEMENTATION-CHECKLIST.md` — Este archivo

## Decisiones técnicas materializadas

### RequestContext (cls-hooked)
- ✅ Namespace aislado por request (async-safe)
- ✅ Inyectado en middleware, extraído en handlers
- ✅ Protección: organizationId derivado de sesión (ADR-026)

### Precondición optimista (B-06)
- ✅ Campo `updated_at` en mock needs
- ✅ PATCH verifica timestamp; mismatch → 409 VT_PRECONDITION_FAILED
- ✅ `expectedVersion` opcional en NeedDraftInput

### Policy engine
- ✅ Guard evalúa (role, acción) → true/false
- ✅ Acciones: need.create, need.view, need.update, challenge.create, challenge.view
- ✅ Expandible: reemplazar hardcode con tabla de política futura

### Sesión mock
- ✅ HttpOnly cookie `vt_sid` registra sesión fake
- ✅ RequestContextMiddleware.registerSession() para test/demo
- ✅ Nota: Auth0 es CODE-05 (bloqueo A6)

### Envelope de error (B3 §30-31)
- ✅ GlobalExceptionFilter convierte DomainError → VT_* codes
- ✅ Sin stack traces ni SQL en respuesta
- ✅ correlationId en cada respuesta

## Comandos para verificar

```bash
# Instalar dependencias
pnpm install

# Verificar estructura
ls -la apps/api/src/
# → main.ts, app.module.ts, request-context/, guards/, controllers/, modules/

# Tests unitarios
pnpm --dir apps/api test

# Verificar dependencias
pnpm --dir apps/api list

# Build
pnpm --dir apps/api run build

# Verificar boundaries (sin cruces entre packages)
pnpm run boundaries
```

## Curl smoke tests

```bash
# (Después de iniciar `pnpm --dir apps/api run dev`)

# 1. GET /session sin autenticación → 401
curl -s http://localhost:3000/api/v1/session | jq '.error.code'
# → VT_AUTH_REQUIRED

# 2. POST /contexts/actions/activate → 200 + cookie vt_sid
curl -s -X POST http://localhost:3000/api/v1/contexts/actions/activate \
  -H 'Content-Type: application/json' \
  -d '{"membershipId": "membership-1"}' -v
# → Set-Cookie: vt_sid=...

# 3. GET /needs con sesión → 200
curl -s -H "Cookie: vt_sid=..." http://localhost:3000/api/v1/needs | jq '.'
# → [] (array vacío o needs filtradas)

# 4. POST /needs → 201
curl -s -X POST -H "Cookie: vt_sid=..." \
  -H 'Content-Type: application/json' \
  -d '{"title": "Test", "description": "Desc"}' \
  http://localhost:3000/api/v1/needs | jq '.id'
# → UUID de need creada

# 5. GET /challenges → 200
curl -s -H "Cookie: vt_sid=..." \
  http://localhost:3000/api/v1/challenges | jq '.'
# → [] o challenges filtradas

# 6. GET /audit/need/{id} → 200
curl -s -H "Cookie: vt_sid=..." \
  http://localhost:3000/api/v1/audit/need/... | jq '.'
# → array de eventos (vacío o poblado)
```

## FIXME/TODO para próximas fases

1. **DB real (CODE-04):**
   - Conectar a PostgreSQL 18+ real
   - Reemplazar mock maps con queries Drizzle
   - Validar RLS en db/migrations/0003_roles_rls.sql

2. **Auth0 (CODE-05, bloqueo A6):**
   - Reemplazar sesión mock con Auth0 middleware
   - Obtener displayName y organizationName reales

3. **Policy table (CODE-06):**
   - Migración SQL: `CREATE TABLE policy (...)`
   - PolicyGuard consulta BD en lugar de hardcode

4. **Tests e2e:**
   - Implementar requests HTTP reales en app.test.ts
   - Coverage de cruces de tenant (mem-db permite mock cross-tenant)

5. **Documentación:**
   - Agregar ejemplos de curl en README
   - Documentar configuración de BD, Auth0, etc.

## Referencia rápida de archivos clave

| Archivo | Líneas | Propósito |
|---------|--------|-----------|
| src/main.ts | 20 | Bootstrap NestJS |
| src/app.module.ts | 60 | Módulo principal + excepciones |
| src/request-context/request-context.middleware.ts | 80 | cls-hooked context injection |
| src/guards/policy.guard.ts | 60 | Guard de políticas |
| src/controllers/session.controller.ts | 40 | S-001/S-002 |
| src/controllers/context.controller.ts | 90 | S-003 |
| src/controllers/needs.controller.ts | 250 | S-005/S-006/S-007 |
| src/controllers/challenges.controller.ts | 120 | S-007 |
| src/controllers/audit.controller.ts | 60 | S-008 |
| package.json | 35 | NestJS dependencies |
| tsconfig.json | 35 | TypeScript config |
| ADR-068-nestjs.md | 100 | Decisión de arquitectura |

## Estado final

✅ **Código listo:** `pnpm install && pnpm --dir apps/api test`  
✅ **Estructura:** NestJS modular con middleware + guards + controladores  
✅ **Endpoints:** 14 endpoints (S-001 a S-008) según spec OpenAPI  
✅ **Seguridad:** RequestContext + RLS simulado + policy engine + error handling  
✅ **Documentación:** README + ADR-068 + tests  

**Registrar:** L-035 (CODE-03 implementado)
