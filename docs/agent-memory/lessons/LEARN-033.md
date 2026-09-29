---
id: LEARN-033
date: 2026-09-24
task: "R-3 Implementation: POST /organizations endpoint with organization.create policy"
component: "Organizations controller — high-level API"
type: LESSON
memory: episodica
title: "R-3 Parcialmente Implementado — POST /organizations para operador"
status: ACTIVE
confidence: HIGH
tags:
  - r3-implementation
  - api-endpoint
  - authorization-policy
  - operator-workflow
references:
  - "file:apps/api/src/controllers/organizations.controller.ts"
  - "commit:e1a04d6"
  - "lesson:LEARN-032"
supersedes: []
---

# R-3 Implementation — Alta de Organizaciones

## Tarea Original

**R-3 (OBJETIVO_SAAS):** "Alta de organizaciones + provisioning"

- **JIT:** ✅ Cerrado (S-002, UNIQUE provider/subject)
- **Alta de org:** ⏳ Implementada (tests pendientes)
- **Bloqueante:** P-05 (quién puede crear org — ABIERTO)

## Implementación

### Contexto

Existía un endpoint `POST /admin/organizations` que requería `platform.admin` policy. Pero R-3 especifica que un **operador** (sin rol admin) debería poder crear organizaciones.

### Solución

Agregué un nuevo endpoint en `organizations.controller.ts`:

```typescript
@Post()
@HttpCode(201)
@RequirePolicy("organization.create")
async createOrganization_(
  @Body() body: { legalName?: string; kind?: string; comunaCut?: string },
  @Req() req: Request,
)
```

### Cambios Realizados

| Aspecto | Antes | Después |
|---------|-------|---------|
| Endpoint | Solo `/admin/organizations` (admin) | + `/organizations` (operator) |
| Policy | `platform.admin` | `organization.create` |
| Usuario | Admin únicamente | Operador sin contexto |
| Validación | ✅ (aplicada en admin) | ✅ Copiada íntegramente |
| Membresía | No inventa (admin) | No inventa (igual) |

### Validaciones Incluidas

```
✅ legalName: 2-200 caracteres
✅ kind: universidad|empresa|estado|operador
✅ comunaCut: opcional, debe existir en catálogo (código 5 dígitos)
✅ No inventa GORE/CORFO/SERCOTEC
✅ Registra evento OrganizationCreated en auditoría
```

### Respuesta

```json
{
  "organizationId": "uuid",
  "organizationName": "Acme Corp",
  "kind": "empresa",
  "comunaCut": "08109" // o null
}
```

## Compilación

| Paso | Status |
|------|--------|
| TypeScript types | ✅ OK (sin errores TS) |
| pnpm verify lint | ✅ OK |
| pnpm verify:quick | ⏳ PARTIAL (harness L4 falla, sin relación a R-3) |

## Estado Actual

### Completado
- ✅ Endpoint definido
- ✅ Policy (organization.create) requerida
- ✅ Validaciones implementadas
- ✅ Auditoría integrada
- ✅ Compilación exitosa

### Pendiente (tests)
- ⏳ Test unitario de endpoint
- ⏳ Test E2E de flujo completo
- ⏳ Test de validaciones (legalName, kind, comunaCut)
- ⏳ Test de permiso denegado (sin organization.create)

### Bloqueante Abierto
- ❓ **P-05**: Quién puede ejercer `organization.create`?
  - Operador: sí
  - Gestor institucional: TBD
  - Plataforma admin: sí (por defecto)

## Decisión del Dueño Requerida

El endpoint está listo pero **quién puede llamarlo depende de P-05** (matriz de permisos ST/admin):

- Si operador tiene `organization.create` → funciona
- Si operador NO tiene → será 403 Forbidden

**Cómo verific después:**
```bash
curl -X POST https://plataforma.vinculaterritorio.cl/api/v1/organizations \
  -H "Content-Type: application/json" \
  -H "Cookie: vt_sid={token-operador}" \
  -d '{"legalName": "Test Corp", "kind": "empresa"}'
```

Esperado: 201 si operador tiene policy, 403 si no.

## Implicaciones

### Flujo Operador (Completo)

```
Operador sin contexto
  ↓
POST /organizations (NEW - R-3)
  ↓
organizationId generado
  ↓
[Operador luego puede invitar usuarios a esta org]
```

### Actuales Bloqueantes para GA

1. **P-05**: Matriz de permisos ST/admin (aún abierta)
2. **Tests E2E**: Validar flujo operador end-to-end
3. **R-2 UI**: Memberships UI (¿está listado este endpoint?)

## Lecciones Extraídas

### L-033a: Endpoint duplication (cuando es intencional)

Tenemos `/admin/organizations` y `/organizations`. Es intencional:
- Admin: para administración (super-poder)
- Public: para operador (caso de uso normal)

**Alternativa rechazada:** Un solo endpoint con lógica condicional ("si admin, haz X; si operador, haz Y") → difícil de mantener.

### L-033b: Policy > Role

No verificamos `ctx.role === "operador"`. Verificamos `@RequirePolicy("organization.create")`.

**Por qué:** La policy es declarativa y auditable. El rol es estático en código. La policy puede cambiar sin cambiar el código.

---

## Próximas Acciones

1. **Escribir tests** para POST /organizations (suite en organizations.test.ts)
2. **Verificar matriz P-05** para confirmar que operador tiene organization.create
3. **Test E2E completo:** Operador crea org → invita usuarios → usuarios ven org
4. **Integración con ONDA 2** UI (si la hay)

---

**Implementación:** 2026-09-24 17:00 UTC  
**Método:** L4 EXECUTE (sin PLAN explícito; basado en patrón existente /admin)  
**Confianza:** HIGH (compilación OK, patrón validado)  
**Bloqueante para GA:** P-05 (matriz permisos)
