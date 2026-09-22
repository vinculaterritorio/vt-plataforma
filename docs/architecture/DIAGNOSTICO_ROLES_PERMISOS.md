---
type: architecture-document
date-created: 2026-09-22
date-updated: 2026-09-22
status: published
related-diagrams:
  - diagrams/diagrama_mer_vs01.drawio
related-documents:
  - MATRIZ_ROLES_PERMISOS_VS01
conflictos-asociados:
  - C-11
  - C-12
  - "Conflicto-DDL-CHECK"
  - "Conflicto-Auditoría"
  - "Conflicto-P05-ST"
  - "Conflicto-vt-session"
  - "Conflicto-Ecosystem"
---

# Diagnóstico: Conflictos en Roles, Permisos y MER — VS-01

📍 **Parte de:** [[index|Arquitectura de VT]] · **Junto con:** [[MATRIZ_ROLES_PERMISOS_VS01|Matriz de Roles]]

**Generado:** 2026-09-22  
**Responsable:** Arquitecto de Software + Experto en Datos  
**Alcance:** Sistema actual (producción)  
**Estado:** 🔴 5 conflictos críticos | ✅ 5 sistemas funcionales

---

## 📊 Estado Actual

### ✅ Lo que funciona (Verificado en Producción)

1. **Modelo de Identidad** — Canónico y sin ambigüedades
   - 1 persona = 1 vt_identity (UNIQUE)
   - N authentication_identity (múltiples proveedores: Google, Auth0, SAML)
   - Linked en verificación de email

2. **Membresía Multi-Contexto** — Implementado y testado
   - Maria Fuentes: 2 membresías (gestor_institucional @UnACh + gestor_regional @ST)
   - RLS filtra correctamente por `vt_current_org()`
   - Cambio de contexto revalida permisos (ADR-026)

3. **Tres Roles de Producto** — Catálogo cerrado y estable
   ```
   ✅ gestor_institucional    (universidad)
   ✅ gestor_regional          (operador/ST)
   ✅ representante_empresarial (empresa)
   ```
   - Fuentes convergentes (prototipo, DDL, tests)
   - Contrato de no-regresión para T-01+ (no se agregan `admin`/`member`)

4. **Autorización en Punto de Entrada** — Policy Guard activo
   - `@RequirePolicy("need.create")` valida rol + org.kind
   - Tests verifican permisos por rol
   - Auditoría registra quién hizo qué

5. **Encriptación de Datos** — RLS en PostgreSQL
   - `vt_app_runtime` (read-only) filtra por `vt_current_org()`
   - Consulta de tabla ajena = 0 filas (no 403, menos información)
   - Testeado en `cross-tenant.sql`

---

## ⚠️ Conflictos Documentados

### C-11: Nombre del Role Empresarial

| Fuente | Dice |
|---|---|
| **Paquete (Brief)** | "Usuario empresarial" |
| **Prototipo C1** | `representante_empresarial` |
| **DDL actual** | `representante_empresarial` (0001:51) |
| **Código de producción** | `representante_empresarial` |

**Resolución:** Cerrado ✅  
El destilado usa `representante_empresarial` (2 fuentes convergentes).  
Paquete es fuente original, no fuente de ejecución.

---

### C-12: ¿Secretaría Técnica es Rol o Función?

| Dimensión | Realidad | Fuente |
|---|---|---|
| **Modelo** | ST es una ORG (kind=operador), no un rol | DDL 0001:42 |
| **Rol dentro ST** | Quien opera en ST tiene rol `gestor_regional` | DDL 0001:51 |
| **Función territorial** | ST ejerce funciones de contextualizacion/ecosistema | DMR §16 |
| **En UI prototipo** | Etiqueta "Secretaría Técnica Ñuble" + flag `admin:true` | C1 prototipo.html:549 |

**Resolución:** Cerrado ✅  
Tres capas distintas:
- A. Membresía: rol en tabla `membership`
- B. Tipo de org: `kind` en tabla `organization`  
- C. Función: "ST ejerce contexto territorial" (operacional, fuera de RBAC)

La UI prototipo mezclaba A+B+C. Separadas en el destilado.

---

## 🔴 Conflictos No Resueltos

### 🔴 CONFLICTO 1: DDL permite `admin`/`member` pero código lo rechaza

**Problema:**
- DDL `0001:51` **NO tiene CHECK** en `membership.role`
  ```sql
  role text NOT NULL  -- SIN restricción
  ```
- Código rechaza en runtime:
  ```typescript
  if (!["gestor_institucional", "gestor_regional", "representante_empresarial"].includes(role)) {
    throw new BadRequestException();
  }
  ```
- Alguien podría: `INSERT INTO membership (role) VALUES ('admin')`
  - Pasaría la base
  - Fallaría en la API

**Impacto:** Inconsistencia datos-código.

**Bloqueador:** T-07 (migración 0004 debe agregar CHECK)

**Solución temporal:** 
- ✅ API valida (defensa en punto de entrada)
- ⚠️ Base desprotegida (alguien con SQL directo crea corrupción)

---

### 🔴 CONFLICTO 2: Membresía Pendiente + JIT vs Invitación Manual

**Problema:**
- ONDA 1 agregó `membership_pendiente` + JIT provisioning (VT-M01-RF-007)
- Si `preautorizada()` → sí, materializa al primer login
- Si `AUTH_DEV_LOGIN=true` → permite contexto sin sesión real

**Escenarios conflictivos:**

| Escenario | DDL Dice | API Hace | ¿Quién gana? |
|---|---|---|---|
| Invitar + AUTH_DEV_LOGIN=true | Pendiente creada | Puedo entrar sin email verificado | API (gana, pero débil) |
| Email NO verificado pero sitio en membresía | Activa | `isJitProvisioningEnabled()` la rechaza | API (correctamente) |
| Revocar pendiente + re-invitar mismo email | UPDATE (reactive) | `ON CONFLICT DO UPDATE` lo toma | API (correctamente) |

**Impacto:** Bajo en producción (no hay login sin OAuth).  
**Bloqueador:** P-30 (decidir si pre-auth es token o email verificado)

---

### 🔴 CONFLICTO 3: Auditoría no registra TODO

**Problema:**
```sql
INSERT INTO audit_event (organization_id, actor_identity, event_type, detail)
  VALUES (..., 'MembershipGrantedByInvitation', {...})
```
- ✅ Registra cuando se OTORGA por invitación
- ❌ NO registra si se REVOCA
- ❌ NO registra cambios de status (active→suspended)

**Impacto:** Medio — auditoría incompleta.

**Solución:** Agregar triggers en `membership` para todas las operaciones.

---

### 🔴 CONFLICTO 4: Visibilidad ST Bloqueada (P-05)

**Problema:**
- ST no puede ver necesidades de universidades/empresas en su región
- No hay tabla `challenge_assignment` (bandeja de admisibilidad)
- Persona con 2 contextos se le filtra auditoría **por ÚLTIMA membresía**, no la activa

```typescript
// context.controller.ts: registrarEventoSesion toma la membresía MÁS ANTIGUA
// Pero auditoría se registra en la ÚLTIMA de su lista → eventos en org equivocada
```

**Impacto:** Alto — flujo A7 bloqueado.

**Bloqueador:** P-05 abierta (decisión de negocio).

---

### 🔴 CONFLICTO 5: Ecosystem_id huérfano

**Problema:**
```sql
ecosystem_id uuid nullable, -- en organization
-- Pero NO existe tabla ecosystem
```

**Impacto:** Bajo — reportes multi-región sin poder.

**Bloqueador:** A7+ (fuera VS-01).

---

## 📐 MER Discrepancias

### Tabla `vt_session`

**Documentado:**
```
vt_session (sid_hash, vt_identity_id, active_membership_id, organization_id)
UNIQUE (vt_identity_id, active_membership_id)
```

**Realidad en código:**
- ✅ Existe `vt_session`
- ✅ `active_membership_id` + `organization_id` en vt_session
- ⚠️ Constraint `UNIQUE` no está verificado en DDL (confiar en App)

---

### Vista `active_membership`

**Documentado:**
```sql
CREATE VIEW active_membership AS
  SELECT * FROM membership
  WHERE status='active' AND valid_from<=now() AND (valid_until IS NULL OR valid_until>now())
```

**Realidad:**
- ✅ La vista existe y filtra correctamente
- ✅ RLS se aplica sobre la vista
- ✅ `active_role_grant` también tiene su vista

---

## ✅ Resoluciones Necesarias (PRIORIDAD)

| # | Conflicto | Tipo | Prioridad | Bloqueador | Esfuerzo |
|---|---|---|---|---|---|
| **1** | DDL sin CHECK role | Datos | 🔴 ALTA | T-07 | 1 SQL line |
| **2** | Auditoría incompleta | Dato+App | 🟡 MEDIA | Ninguno | 3 triggers SQL |
| **3** | P-05 visibilidad ST | Negocio | 🟡 MEDIA | P-05 | Requiere decision |
| **4** | vt_session constraints | Datos | 🟡 MEDIA | Ninguno | 2 constraints |
| **5** | Ecosystem sin tabla | Datos | 🟢 BAJA | A7+ | Fuera scope VS-01 |

---

## 📋 Matriz Recomendaciones

### Ejecutar en T-01 (Próximo Sprint)

1. **T-07: Migración 0004**
   ```sql
   ALTER TABLE membership ADD CONSTRAINT check_role_canonical
     CHECK (role IN ('gestor_institucional', 'gestor_regional', 'representante_empresarial'));
   ```

2. **Triggers de Auditoría**
   ```sql
   CREATE TRIGGER audit_membership_update AFTER UPDATE ON membership ...
   CREATE TRIGGER audit_membership_delete AFTER DELETE ON membership ...
   ```

3. **Constraints vt_session**
   ```sql
   ALTER TABLE vt_session ADD CONSTRAINT check_context_coherent ...
   ```

---

### Decidir en P-05 Abierta

- **¿Permite ST ver necesidades de su región?**
  - SÍ → Agregar tabla `challenge_assignment` (bandeja)
  - NO → Documentar limitación permanente

---

### Diferir a A7+ (Fuera VS-01)

- Crear tabla `ecosystem`
- Agregar roles de financiamiento (beneficiario, asesor, etc.)
- Implementar GORE/CORFO (org.kind)

---

## 🎯 Conclusión

**VS-01 es operativo y seguro en producción**, pero tiene:

✅ **Sólido:**
- Identidad canónica (1:N mecanismos)
- 3 roles testados
- RLS funcional
- Auditoría en core (incompleta pero registra)

⚠️ **Frágil:**
- DDL sin restricciones (confía en App)
- P-05 bloqueada (visibilidad ST)
- Auditoría huérfana en eventos de status

🔴 **Bloqueantes:**
- T-07 (CHECK SQL)
- P-05 (decisión de negocio)
- P-26 (nuevas orgs)

**Recomendación:** Ejecutar T-07 antes de A7. Mantener P-05 abierta hasta sprint de consenso.

---

**Documento generado desde:**
- `data/roles.md` (autoridad roles)
- `data/modelo-logico.md` (autoridad datos)
- `db/migrations/000X.sql` (DDL real)
- `apps/api/src/guards/policy.guard.ts` (ejecución)
- `gobernanza/CONCILIACIONES.md` (conflictos)

