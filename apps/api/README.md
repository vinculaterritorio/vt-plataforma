# @vt/api — VS-01 Backend

NestJS 10+ API para el primer vertical slice de VinculaTerritorio (VS-01).

## Estructura

- **src/main.ts:** Bootstrap NestJS
- **src/app.module.ts:** Módulo principal con controladores y filtro de excepciones
- **src/request-context/:** Middleware de inyección de contexto (cls-hooked)
- **src/guards/:** PolicyGuard para evaluación de permisos
- **src/controllers/:** Controladores de endpoints (S-001 a S-008)
- **src/modules/:** Servicios de dominio reutilizables

## Instalación

```bash
cd vinculaterritorio-repo
pnpm install
```

## Desarrollo

```bash
# Con watch mode
pnpm --dir apps/api run dev

# Build
pnpm --dir apps/api run build

# Inicio producción
pnpm --dir apps/api run start
```

## Testing

```bash
# Tests unitarios + integración
pnpm --dir apps/api test

# Watch mode
pnpm --dir apps/api run test:watch
```

## Endpoints implementados

### Sesión (S-001, S-002)
- `GET /api/v1/session` — Sesión actual

### Contexto (S-003)
- `GET /api/v1/contexts` — Membresías disponibles
- `POST /api/v1/contexts/actions/activate` — Activar contexto

### Necesidades (S-005, S-006, S-007)
- `GET /api/v1/needs` — Listar (con filtros status, q)
- `POST /api/v1/needs` — Crear
- `GET /api/v1/needs/{id}` — Detalle
- `PATCH /api/v1/needs/{id}` — Guardar borrador
- `POST /api/v1/needs/{id}/actions/structure-with-ai` — Sugerencias IA
- `POST /api/v1/needs/{id}/actions/apply-suggestion` — Aplicar sugerencia
- `POST /api/v1/needs/{id}/actions/convert` — Convertir en desafío

### Desafíos (S-007)
- `GET /api/v1/challenges` — Listar
- `GET /api/v1/challenges/{id}` — Detalle
- `PATCH /api/v1/challenges/{id}` — Guardar borrador

### Auditoría (S-008)
- `GET /api/v1/audit/{subjectType}/{subjectId}` — Historial

## Características principales

✓ **Aislamiento de tenant:** RLS emulado por mem-db.ts (producción: PostgreSQL)  
✓ **RequestContext:** Inyectado vía middleware cls-hooked (async-safe)  
✓ **Política de acceso:** Guard simple + expansible a tabla de políticas  
✓ **Envoltura de error uniforme:** Códigos VT_* estables (B3 §30-31)  
✓ **Auditoría con performed_by_ai:** Eventos append-only  
✓ **Degradación graceful:** Mock IA retorna 503 si no disponible  

## Variables de entorno

Las variables viven en el `.env` de la **raíz del repositorio**, y sólo ahí
(regla permanente de `CLAUDE.md`). No hay plantilla que copiar: qué variables
existen y para qué sirve cada una está en
[`docs/operaciones/VARIABLES-DE-ENTORNO.md`](../../docs/operaciones/VARIABLES-DE-ENTORNO.md).

## Notas de VS-01

- **Sesión mock:** Cookie vt_sid (Auth0 es CODE-05, bloqueo A6)
- **BD mock:** mem-db.ts emula RLS; producción usa PostgreSQL 18+ + Drizzle
- **Policy engine:** Simple hoy; expansible a tabla mañana
- **Precondición optimista:** `updated_at` timestamp (VT_PRECONDITION_FAILED en mismatch)

## Referencias

- **Spec:** specs/001-vs01/contracts/openapi.yaml
- **ADR-068:** Decisión de usar NestJS 10+
- **ADR-026:** organization_id derivado del servidor
- **ADR-042:** withTenantContext para RLS

## Transiciones futuras

- CODE-04: PostgreSQL real + Drizzle ORM
- CODE-05: Auth0 + middleware de sesión real
- CODE-06: Tabla de políticas para RBAC/ABAC
