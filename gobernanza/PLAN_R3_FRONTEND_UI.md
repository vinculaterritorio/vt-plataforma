# R-3 Frontend UI: Tabla organizaciones + Modal crear

**Precondición:** R-3 Backend API completado (a7830e6c2617cda2d en progreso)

**Ubicación:** Nueva pantalla `/admin/organizations` (ruta protegida, solo admin)

---

## 🎯 Especificación R-3 UI

### Pantalla principal: Tabla de organizaciones

**Visible para:** Solo admin

**Columnas:**
1. **Nombre** → organization.name (link a detalles, TBD en VS-02)
2. **Abreviatura** → abbreviation
3. **Región** → region enum
4. **Miembros** → membersCount (ej: "3")
5. **Creada** → createdAt (DD/MM/YYYY)
6. **Acciones** → Botones (Editar/Detalles, TBD)

**CTA:** Botón "Crear organización" (abre modal)

**Paginación:** Soporte (skip/take 20 default)

### Modal: Crear organización

**Flujo:**
1. Click "Crear organización" → abre modal
2. Form con campos:
   - `name` (input text, requerido, < 255)
   - `abbreviation` (input text, requerido, 2-4 chars, uppercase auto)
   - `region` (select enum: Ñuble, Biobío, Valparaíso, Santiago, ...)
   - `description` (textarea, opcional, < 1000)

3. Botón "Crear" (validaciones básicas frontend)
4. POST `/admin/organizations` con body
5. Respuesta:
   - 201 OK → cierre modal, tabla refresh
   - 400 BAD_REQUEST → toast error con validación
   - 409 CONFLICT → toast error "Nombre o abreviatura duplicados"
   - 403 FORBIDDEN → toast error "No tienes permisos"

**Toast éxito:** "Organización creada correctamente"

### Step 2: Asignar primer gestor (ACOPLADO a creación)

**Flujo (post-creación org):**

1. Modal "Asignar gestor institucional" abre automáticamente
2. Campo email (input + autocomplete opcional)
3. Click "Asignar" → POST `/admin/memberships` con org ID + email
4. Si éxito → toast "Gestor asignado", cierre modal, retorna a tabla
5. Si error → toast error, permite reintentarlo

**Restricción:** Org no puede quedar sin gestor (validación backend)

---

## 🔧 Integración API

**Endpoints base:**
- GET `/admin/organizations?skip=0&take=20&region=Ñuble`
- POST `/admin/organizations` → crear
- GET `/admin/organizations/{id}` → detalles (futuro)
- PATCH `/admin/organizations/{id}` → editar (futuro)
- POST `/admin/memberships` → asignar gestor

**Auth:** SessionContext proporciona identidad. PolicyGuard backend valida admin.

---

## 📁 Estructura esperada

```
apps/web/src/
  pages/
    admin/
      organizations/
        page.tsx              ← Pantalla principal
        [orgId]/
          page.tsx            ← Detalles (TBD)
  
  components/
    organizations/
      OrganizationsTable.tsx      ← Tabla + CTA
      CreateOrgModal.tsx          ← Modal crear + campo región
      AssignGestorModal.tsx       ← Modal asignar primer gestor
      
  services/
    organizations.ts          ← Fetch wrapper `/admin/organizations`
```

---

## ✅ Criterios de cierre (R-3 UI gate)

### Frontend
- [ ] Tabla carga organizaciones (GET /admin/organizations)
- [ ] Paginación básica (si > 20 orgs)
- [ ] Modal crear org funciona (form + POST)
- [ ] Modal asignar gestor funciona (email picker + POST /admin/memberships)
- [ ] Toasts éxito/error (crear org, asignar gestor, permisos)
- [ ] WCAG 2.2 AA (contraste, teclado, a11y)
- [ ] Cero literal colors (solo tokens)
- [ ] Tests: smoke + E2E (crear org → asignar gestor → listar)

### Validaciones
- [ ] Region enum válido (no valores random)
- [ ] Abbreviation uppercase auto (input javascript.toUpperCase())
- [ ] Email requerido para gestor
- [ ] Tabla refresh post-creación
- [ ] Permisos validados (403 → error graceful)

### UI/UX
- [ ] Loading states (botones deshabilitados durante POST)
- [ ] Confirmación modal (opcional, pero recomendado para crear org)
- [ ] Escape key cierra modales
- [ ] Focus trap en modal (tab navega dentro, no sale)
- [ ] Error messages legibles (no stack traces)

---

## 🔐 Matriz de permisos (propuesta, sin P-05)

| Acción | Admin | Gestor_* | Representante |
|---|---|---|---|
| Ver tabla | ✅ SÍ | ❌ NO | ❌ NO |
| Crear org | ✅ SÍ | ❌ NO | ❌ NO |
| Ver detalles | ✅ SÍ | ❌ NO | ❌ NO |
| Asignar gestor | ✅ SÍ | ❌ NO | ❌ NO |

**Nota:** P-05 puede permitir `gestor_regional` crear sub-orgs. Estructura UI está lista para iterar.

---

## 🚀 Nota final

- Backend API (R-3) proporciona 5 endpoints validados
- Propuesta UI reutiliza patrones R-2 (table, modal, toast)
- Permisos admin-only mantiene seguridad multi-tenant
- Sin bloqueadores: P-05/P-26/P-31 documentados, no tocan core UI

**Procede post-cierre R-3 Backend.**

---

**Actualizado:** 2026-09-07  
**Precedencia:** R-3 Backend → R-3 UI (secuencial)
