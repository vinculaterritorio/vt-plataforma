# ADR-068: Adopción de NestJS 10+ para VS-01 API

**Fecha:** 2024  
**Estado:** ACEPTADO  
**Decisión:** Reemplazar Node.js nativo de demostración con NestJS 10+ para implementación de CODE-03 vt-api (L-033).

## Problema

La demostración actual de VS-01 (src/demo/server.ts) está construida con Node.js HTTP nativo, lo que:

- Dificulta la escalabilidad y mantenimiento a medida que crecen los endpoints
- No proporciona estructuras estándar para middleware, guards, controladores
- Requiere boilerplate de enrutamiento manual para cada endpoint

## Solución

Adoptar **NestJS 10+** como framework para VS-01 API, proporcionando:

1. **Estructura modular:** AppModule + controladores especializados
   - SessionController (S-001/S-002)
   - ContextController (S-003)
   - NeedsController (S-005/S-006/S-007)
   - ChallengesController (S-007)
   - AuditController (S-008)

2. **Middleware transparente:** RequestContextMiddleware inyecta contexto usando cls-hooked
3. **Guards de política:** PolicyGuard evalúa acciones contra roles
4. **Filtro global de excepciones:** GlobalExceptionFilter convierte DomainError → envelope VT_*
5. **Integración con servicios de dominio:** Los mismos servicios de need.ts y challenge.ts funcionan sin cambios

## Decisiones técnicas

### RequestContext con cls-hooked

- **Por qué:** Aislamiento thread-local async-safe de contexto
- **Implementación:** RequestContextMiddleware registra contexto en namespace; handlers lo extraen de `req.context`

### Precondición optimista (B-06)

- **Decisión:** Usar `updated_at` timestamp
- **Mecanismo:** PATCH /needs/{id} verifica si cliente `updated_at` == servidor; mismatch → 409 VT_PRECONDITION_FAILED

### Policy engine simple

- **Hoy:** Guard evalúa contexto + acción contra lista hardcoded
- **Mañana:** Consultar tabla `policy` en BD; escalable a RBAC/ABAC
- **Acciones:** need.create, need.view, need.update, challenge.create, challenge.view

### Sesión mock (HTTP Only cookie)

- **Estado:** Cookie `vt_sid` registra sesión fake (AUTH0 es CODE-05, bloqueo A6)
- **Transición:** Reemplazar en CODE-05 con middleware Auth0

## Garantías de seguridad

- ✓ `organizationId` derivado de sesión (ADR-026), nunca del cliente
- ✓ RLS emulado por mem-db.ts (producción: PostgreSQL RLS)
- ✓ Eventos `performed_by_ai=true` auditados
- ✓ cls-hooked async-safe; sin estado compartido

## Referencia de código

**Estructura:**
```
apps/api/src/
├── main.ts                           # Bootstrap NestJS
├── app.module.ts                     # AppModule + GlobalExceptionFilter
├── request-context/
│   ├── request-context.middleware.ts # cls-hooked namespace
│   └── index.ts
├── guards/
│   └── policy.guard.ts               # Evaluador de políticas
├── controllers/
│   ├── session.controller.ts         # GET /session
│   ├── context.controller.ts         # GET /contexts, POST /contexts/actions/activate
│   ├── needs.controller.ts           # 7 endpoints de needs
│   ├── challenges.controller.ts      # 3 endpoints de challenges
│   └── audit.controller.ts           # GET /audit/{type}/{id}
└── modules/
    ├── needs/
    │   ├── need.service.ts           # Servicios de dominio (compartidos con demo)
    │   ├── need.service.test.ts      # Tests unitarios
    │   └── index.ts
    └── challenges/
        ├── challenge.service.ts      # Servicios de dominio (compartidos con demo)
        └── index.ts
```

**Dependencias nuevas:**
- @nestjs/common, @nestjs/core, @nestjs/platform-express (NestJS)
- cls-hooked (contexto async-safe)
- reflect-metadata (decoradores NestJS)
- rxjs (observables)

## Verificación

```bash
pnpm install
pnpm --dir apps/api test      # vitest: smoke tests + need.service.test.ts
pnpm run boundaries            # sin cruces entre packages
```

Curl smoke:
```bash
curl -s http://localhost:3000/api/v1/session
# → 401 VT_AUTH_REQUIRED

curl -s -X POST http://localhost:3000/api/v1/contexts/actions/activate \
  -H 'Content-Type: application/json' \
  -d '{"membershipId": "m-1"}'
# → 200 + cookie vt_sid

curl -s -H "Cookie: vt_sid=..." http://localhost:3000/api/v1/needs
# → 200 (RLS funciona)
```

## Transiciones futuras

- **CODE-04:** Integración con PostgreSQL real + Drizzle ORM
- **CODE-05:** Reemplazar sesión mock con Auth0 + middleware
- **CODE-06:** Escalabilidad de policy engine a tabla `policy`
