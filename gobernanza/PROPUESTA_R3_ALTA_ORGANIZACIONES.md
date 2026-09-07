# R-3: Alta de organizaciones + Provisioning

**Contexto:** R-2 (Mantenedor membresías API) cerrado (L-067). R-3 es el siguiente módulo del backlog (OBJETIVO_SAAS.md).

**Estado actual (L-071):**
- ✅ **JIT (Just-In-Time) cerrado:** Callback de provisioning automático de person + vt_identity + authentication_identity funciona
- ⏳ **Alta manual de org:** Operador crea org nueva, asigna primer gestor → PENDIENTE
- 🔴 **Bloqueadores:** P-05 (matriz ST — ¿quién puede crear org?), P-26 (GORE/CORFO/SERCOTEC — ¿cómo entran?)

---

## 🎯 Flujo R-3 (propuesta conservadora)

### Fase 1: Alta manual de organización (AHORA, sin esperar P-05)

**Quién puede:** Solo `admin` (rol técnico, fuera de VS-01 scope de negocio)

**Dónde:** Pantalla `/admin/organizations` (backend endpoint + frontend)

**Pantalla: Crear organización**

1. **Form:**
   - `name` (string, requerido, único en BD)
   - `abbreviation` (string, 2-4 caracteres, ej: "UNBL" para Universidad de Ñuble)
   - `region` (enum: Ñuble / Biobío / Valparaíso / Santiago / ... — según P-31 decision)
   - `description` (texto, opcional)

2. **Validaciones:**
   - Name no vacío, < 255 chars
   - Abbreviation único (validación backend)
   - Region válido
   - Usuario autenticado + rol admin

3. **Flujo:**
   - POST `/admin/organizations` con body
   - Backend: INSERT organization, RLS check (admin context)
   - Response: 201 OK con org ID
   - Frontend: toast éxito, redirect a detalles de org
   - Response 400/409: toast error

### Fase 2: Asignar primer gestor (ACOPLADO a alta org)

**Flujo (post-creación org):**

1. Modal o step 2 del form: "Seleccionar gestor institucional"
   - Input email (busca en person/vt_identity)
   - POST `/admin/memberships` para crear membresía inicial con rol `gestor_institucional`
   - 201 OK: cierre modal, primer gestor asignado

**Restricción:** Org no puede quedar sin gestor (validación backend si alguien intenta revocar el único).

### Fase 3: (FUTURO) Diferenciación P-05

**Si P-05 decide:** "SÍ, diferenciación admin_nacional vs. gestor"
- Agregar rol `admin_regional` (puede crear orgs en su región)
- Filtro región en form
- No es cambio traumático — solo agregar roles

---

## 📊 Endpoints requeridos

### GET `/admin/organizations` (lista)

**Query params:** `skip`, `take`, filtrar por region (optional)

**Response:**
```json
{
  "organizations": [
    {
      "id": "UUID",
      "name": "Universidad de Ñuble",
      "abbreviation": "UNBL",
      "region": "Ñuble",
      "createdAt": "2026-09-07T...",
      "membershipsCount": 3
    }
  ],
  "total": 42
}
```

### POST `/admin/organizations` (crear)

**Body:**
```json
{
  "name": "Universidad de Ñuble",
  "abbreviation": "UNBL",
  "region": "Ñuble",
  "description": "Centro de educación superior"
}
```

**Response:** 201
```json
{
  "id": "44444444-4444-4444-4444-444444444444",
  "name": "Universidad de Ñuble",
  "abbreviation": "UNBL",
  "region": "Ñuble",
  "createdAt": "2026-09-07T..."
}
```

**Errors:**
- 400: Validación (name vacío, region inválido, etc.)
- 409: Name o abbreviation duplicados
- 403: No es admin

### GET `/admin/organizations/{orgId}` (detalles)

**Response:**
```json
{
  "id": "UUID",
  "name": "...",
  "abbreviation": "...",
  "region": "...",
  "description": "...",
  "createdAt": "...",
  "members": [
    { "id": "UUID", "name": "...", "role": "gestor_institucional", "status": "active" }
  ]
}
```

### PATCH `/admin/organizations/{orgId}` (actualizar metadatos)

**Body:** `{ name?, abbreviation?, description? }`

**Response:** 200 OK (org actualizado)

**Restricción:** No se puede cambiar region (inmutable).

### DELETE `/admin/organizations/{orgId}` (soft-delete, si necesario)

**Nota:** Dejar ABIERTO. Decidir:
- ¿Borrado lógico (soft delete)?
- ¿Desactivación (status=inactive)?
- ¿Prohibir si hay miembros?

---

## 🗄️ Schema DDL (organización)

```sql
-- Tabla principal (si no existe)
CREATE TABLE IF NOT EXISTS organization (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  abbreviation TEXT NOT NULL UNIQUE,
  region TEXT NOT NULL, -- enum: 'Ñuble', 'Biobío', 'Valparaíso', 'Santiago', ...
  description TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  
  -- RLS: se filtra por tenant_id (si aplicable) o by admin role
  CONSTRAINT organization_name_not_empty CHECK (length(trim(name)) > 0),
  CONSTRAINT organization_abbreviation_length CHECK (length(abbreviation) BETWEEN 2 AND 4)
);

-- RLS
ALTER TABLE organization ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_only_org ON organization
  USING (current_setting('app.role')::text = 'admin');

-- Index
CREATE INDEX idx_organization_region ON organization(region);
```

---

## 🔐 Permisos (propuesta, sin P-05)

| Acción | Admin | Gestor_* | Representante |
|---|---|---|---|
| Ver org | ✅ SÍ | ✅ Solo la suya | ❌ NO |
| Crear org | ✅ SÍ | ❌ NO | ❌ NO |
| Actualizar metadatos | ✅ SÍ | ❌ NO | ❌ NO |
| Ver miembros | ✅ SÍ | ✅ Solo la suya | ❌ NO |
| Asignar gestor | ✅ SÍ (cualquiera) | ❌ Propuesto en R-2 | ❌ NO |

**Nota:** P-05 puede permitir que gestor_* cree sub-orgs dentro de su región. Esto es propuesta abierta.

---

## ✅ Criterio de cierre (R-3 gate)

### Backend (API)
- [ ] Tabla organization DDL + RLS
- [ ] GET /admin/organizations (lista)
- [ ] POST /admin/organizations (crear)
- [ ] GET /admin/organizations/{id} (detalles con miembros)
- [ ] PATCH /admin/organizations/{id} (actualizar)
- [ ] Tests: 5 casos HTTP (crear, listar, error 409, 403, validación)
- [ ] RLS: admin-only confirmed via cross-tenant.sql

### Frontend
- [ ] Pantalla /admin/organizations (tabla + botón "Crear")
- [ ] Modal crear org (form)
- [ ] Step 2: asignar primer gestor (email picker + create membership)
- [ ] WCAG AA (contraste, teclado, a11y)
- [ ] Toasts éxito/error
- [ ] Tests: smoke (componentes montan), E2E (crear org → primer gestor)

### Contrato OpenAPI
- [ ] Endpoints documentados
- [ ] Validación swagger-cli

---

## 📋 Bloqueadores documentados

### P-05: Diferenciación admin_nacional vs. gestor_regional
- **Impacto:** R-3 propone crear solo admin. Si P-05 dice "SÍ", agregar gestor_regional puede crear.
- **Mitigation:** Propuesta documentada aquí. Backend deja la estructura lista para iterar.
- **Timeline:** Decidir antes de R-3 merge o iterar después.

### P-26: GORE/CORFO/SERCOTEC como orgs
- **Impacto:** Estas entidades de estado (type: 'estado') podrían requerir provisioning especial.
- **Mitigation:** R-3 documenta high-level cómo provisionar (HIGH_LEVEL, no decidir ahora).
- **Timeline:** P-26 humano decide canal (manual vs seed vs callback).

### P-31: Multi-región
- **Impacto:** `region` enum en form se decide aquí.
- **Mitigation:** DDL ya lo soporta (TEXT, no FK). No rompe si región se añade.
- **Timeline:** P-31 decide A/B/C antes de R-3 implementar.

---

## 🚀 Recomendación

**Implementar R-3 en 2 sprints:**

1. **Sprint 0 (ahora, post R-2):** Backend API (5 endpoints, tests)
2. **Sprint 1:** Frontend UI + E2E

**Bloqueadores conocidos (dejados documentados):**
- P-05 (roles, iterable después)
- P-26 (provisioning GORE/CORFO, decisión humana)
- P-31 (región, soporte arquitectónico lista)

---

**Aprobado por:** Orquestador (propuesta sin decisión P-* humana)  
**Siguiente:** Esperar cierre R-2 UI + convocar backend para R-3 API
