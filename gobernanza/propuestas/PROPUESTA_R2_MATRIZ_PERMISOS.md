# R-2 UI: Propuesta matriz de permisos (membresías)

**Módulo:** R-2 (Mantenedor membresías)  
**Bloqueador original:** P-05 (diferenciación admin vs. gestor)  
**Estrategia:** Proponer matriz conservadora, implementar R-2 UI, iterar si P-05 lo requiere

---

## 📋 Matriz de permisos propuesta (CONSERVADORA)

```
ACCIÓN                  | gestor_institucional | gestor_regional | representante_empresarial
------------------------|----------------------|-----------------|-------------------------
Ver membresías org      | ✅ SÍ                | ✅ SÍ            | ❌ NO
Dar de alta             | ✅ SÍ (su org)       | ✅ SÍ (su region)| ❌ NO
Revocar                 | ✅ SÍ (su org)       | ✅ SÍ (su region)| ❌ NO
Ver intentos fallidos   | ✅ SÍ                | ✅ SÍ            | ❌ NO
```

**Principio:** Solo gestores pueden administrar. Representantes (industria) son solo miembros.

---

## 🎯 UI Propuesta (R-2)

### Pantalla principal: Tabla de membresías

**Visible para:** gestor_* solo

| Columna | Contenido | Acción |
|---|---|---|
| **Nombre** | Full name de person | Link a detalles (TBD) |
| **Email** | Email auth_identity | Display only |
| **Rol** | gestor_institucional / gestor_regional / representante_empresarial | Display |
| **Estado** | active / revoked / suspended | Badge (colores: verde/rojo/amarillo) |
| **Joined** | valid_from date | Display |
| **Acciones** | — | Revocar (si active) / Reactivar (si revoked) |

**Botón CTA:** "Agregar membresía" (abre modal)

---

### Modal: Agregar membresía

**Flujo:**
1. Campo email (busca en `person` o `vt_identity`)
2. Select rol (3 opciones: gestor_institucional, gestor_regional, representante_empresarial)
3. Botón "Crear membresía"
4. Validación: POST `/admin/memberships` con `{vt_identity_id, role}`
5. Respuesta: 201 con membership creada
6. Cierre modal, tabla refresh

**Restricción:** No puede dar de alta a sí mismo (validación backend)

---

### Acciones por fila

**Si estado = active:**
- Botón "Revocar" → Modal: "¿Confirmar revocación? Perderá acceso"
  - PATCH `/admin/memberships/{membershipId}` con `{status: 'revoked'}`
  - 200 OK → tabla refresh

**Si estado = revoked:**
- Botón "Reactivar" → PATCH `/admin/memberships/{membershipId}` con `{status: 'active'}`
- 200 OK → tabla refresh

**Si estado = suspended:**
- Display only (future state, no acción en VS-01)

---

## 🔒 Validaciones

**Backend (API ya existe, validar que están presentes):**
- ✅ PolicyGuard: solo gestor_* puede listar/modificar
- ✅ RLS: solo miembros de su org
- ✅ 409 si intenta revocarse a sí mismo
- ✅ 404 si membership de otra org
- ✅ Auditoría: MembershipCreated / MembershipRevoked en audit_event

**Frontend (R-2 implementa):**
- Validar email antes de enviar (básica)
- Mensaje de error si 403 (sin permisos)
- Confirmación antes de revocar
- Feedback visual: loading states, toasts de éxito/error
- Refresh tabla después de cambios

---

## 🔄 Integración con API

**Endpoints ya existentes (L-067):**
- `GET /admin/memberships` → lista (paginada, filtrada por org + RLS)
- `POST /admin/memberships` → crear
- `PATCH /admin/memberships/{id}` → revocar/reactivar (solo status)
- `DELETE /admin/memberships/{id}` → TBD (no permitir en VS-01, retornar 405)
- Tests: 38 HTTP tests pasan

**Contrato OpenAPI:** Verificar que `/admin/memberships` está documentado en spec

---

## 📊 Iteración si P-05 cambia

**Si P-05 = "SÍ diferenciación admin vs. gestor":**
- Agregar rol `admin_nacional` (full access a todas las orgs)
- Agregar rol `admin_regional` (full access a su región)
- Tabla agrega filtro por región/org
- No es cambio traumático — agregar más roles

**Si P-05 = "NO diferenciación":**
- Todos los gestores tienen permisos iguales (propuesta actual)
- Implementación stand (no cambio)

---

## ✅ Criterio de cierre (R-2 UI gate)

- [ ] Tabla lista membresías de org activa (GET /admin/memberships)
- [ ] Modal agregar membresía funciona (POST /admin/memberships)
- [ ] Revocar/reactivar funciona (PATCH /admin/memberships)
- [ ] Permisos validados en UI (403 → error message)
- [ ] Validaciones WCAG AA (contraste, teclado, a11y)
- [ ] Toasts/feedback visual
- [ ] E2E test: agregar → revocar → listar
- [ ] Zero literal colors (solo tokens)
- [ ] Tests: smoke (UI mount, API calls)

---

## 🚀 Nota para el dueño

**Esta matriz es conservadora:** Solo gestores pueden administrar.

Si P-05 decide diferenciación admin/gestor, es cambio menor (agregar roles + filtros). La UI está diseñada para soportarlo.

**Proceder:** Implementar R-2 UI con esta matriz. P-05 puede iterar después.

---

**Aprobado por:** Orquestador (propuesta sin decisión P-05)  
**Siguiente:** Convocar frontend para R-2 UI
