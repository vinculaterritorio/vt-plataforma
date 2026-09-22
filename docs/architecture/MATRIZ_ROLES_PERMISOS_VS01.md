---
type: architecture-document
date-created: 2026-09-22
date-updated: 2026-09-22
status: published
related-diagrams:
  - diagrams/diagrama_mer_vs01.drawio
  - diagrams/diagrama_roles_permisos_vs01.drawio
  - diagrams/diagrama_flujo_autorizacion_vs01.drawio
related-documents:
  - DIAGNOSTICO_ROLES_PERMISOS
conflictos-asociados: []
---

# Matriz de Roles y Permisos — VS-01 (Estado Actual)

📍 **Parte de:** [[index|Arquitectura de VT]] · **Junto con:** [[DIAGNOSTICO_ROLES_PERMISOS|Diagnóstico de Conflictos]]

**Documento:** Arquitectura de Autorización  
**Fuentes:** `data/roles.md`, `apps/api/src/guards/policy.guard.ts`, `definicion/`  
**Fecha:** 2026-09-22  
**Estado:** ✅ Operativo en producción

---

## 1. Capas de Autorización

```
┌────────────────────────────────────────────────────────────────┐
│                    AUTENTICACIÓN (Auth0/Google)                │
│                 (Valida identidad, emite sesión)               │
└────────────────────────────────────────────────────────────────┘
                              ↓
┌────────────────────────────────────────────────────────────────┐
│                   CONTEXTO (membership.role)                   │
│    Persona elige qué org+role activa (WF-02: multicontext)    │
└────────────────────────────────────────────────────────────────┘
                              ↓
┌────────────────────────────────────────────────────────────────┐
│              AUTORIZACIÓN (Policy Guard + RLS)                 │
│     ¿Qué puede hacer con qué recurso en ese contexto?         │
└────────────────────────────────────────────────────────────────┘
                              ↓
┌────────────────────────────────────────────────────────────────┐
│          ENCRIPTACIÓN DE DATOS (RLS en PostgreSQL)             │
│    La base solo devuelve filas donde org_id = contexto        │
└────────────────────────────────────────────────────────────────┘
```

---

## 2. Catálogo de Roles (Membresía en Organización)

| Role                          | Etiqueta UI                 | Organization Kind | Qué puede hacer                                                                                                                                 | No puede                                                                                        |
| ----------------------------- | --------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **gestor_institucional**      | Gestor institucional        | universidad       | • Ver necesidades de su org<br>• Crear/editar necesidades<br>• Estructurar necesidades<br>• Acceder a desafíos<br>• Ver auditoría de su org     | • Crear necesidades para otra org<br>• Ver membresías de otra org<br>• Admin de plataforma      |
| **gestor_regional**           | Gestor regional             | operador (ST)     | • Ver contexto de su region<br>• Cambiar contexto (si tiene N membresías)<br>• Ver auditoría<br>• **NO** bandeja de admisibilidad (P-05)        | • Crear/estructurar necesidades<br>• Acceder datos de otros operadores<br>• Admin de plataforma |
| **representante_empresarial** | Representante empresarial   | empresa           | • Registrar necesidades de su empresa<br>• Editar borrador de necesidad<br>• Ver su necesidad<br>• Ver desafío asociado                         | • Estructurar necesidades<br>• Ver necesidades de otra empresa<br>• Ver datos de universidades  |
| **platform_admin**            | Administrador de plataforma | —                 | • Crear organizaciones<br>• Invitar personas (VT-M01-RF-007)<br>• Revocar membresías<br>• Ver auditoría global<br>• Acceder a `/admin/platform` | —                                                                                               |

---

## 3. Matriz de Permisos por Recurso

### Lectura de Necesidades (`need.view`)

| Rol / Context                 | Propia Org            | Org Ajena         | Todos |
| ----------------------------- | --------------------- | ----------------- | ----- |
| **gestor_institucional**      | ✅ RLS                 | ❌ 404             | —     |
| **gestor_regional**           | ❌ (No en universidad) | ❌ (No en empresa) | —     |
| **representante_empresarial** | ✅ RLS (empresa)       | ❌ 404             | —     |
| **platform_admin**            | ✅ Admin               | ✅ Admin           | ✅     |

**Implementación:** `apps/api/src/guards/policy.guard.ts` → `need.view`  
**Protección:** PostgreSQL RLS `vt_app_runtime` (read-only role)

---

### Creación de Necesidades (`need.create`)

| Rol | Permitido | Condición |
|---|---|---|
| **gestor_institucional** | ✅ | org_kind = `universidad` |
| **gestor_regional** | ❌ | (Operador no crea necesidades) |
| **representante_empresarial** | ✅ | org_kind = `empresa` |
| **platform_admin** | ✅ | Cualquier org |

**Implementación:** `auth.controller.ts` + `policy.guard.ts`

---

### Edición de Necesidades (`need.update`)

| Rol | Puede editar | Quién puede estructura |
|---|---|---|
| **representante_empresarial** | ✅ Borrador propio | Empresa sola |
| **gestor_institucional** | ✅ Borrador de empresa | **Gestor** estructura (A7) |
| **gestor_regional** | ❌ | — |
| **platform_admin** | ✅ | Cualquiera |

**Nota:** Estructuración = PATCH `/needs/:id/convert` (promociona borrador)

---

### Acceso a Desafíos (`challenge.view`)

| Rol | Acceso | Scope |
|---|---|---|
| **gestor_institucional** | ✅ | Desafíos de necesidades en su org |
| **gestor_regional** | ❌ | (P-05: sin bandeja de admisibilidad) |
| **representante_empresarial** | ✅ | Su necesidad → su desafío |
| **platform_admin** | ✅ | Todos |

---

### Auditoría (`audit.view`)

| Rol | Acceso | Scope |
|---|---|---|
| **gestor_institucional** | ✅ | Eventos de su org |
| **gestor_regional** | ✅ | Eventos de su org (ST) |
| **representante_empresarial** | ✅ | Solo `MembershipGrantedByInvitation` propios |
| **platform_admin** | ✅ | Todos |

**Implementación:** `src/controllers/audit.controller.ts` + RLS

---

## 4. Membresía Multi-Contexto (WF-02)

Una persona puede tener N membresías. Al iniciar sesión, elige cuál activar:

```
María Fuentes (vt_identity_id: 60498581...)
├─ gestor_institucional @ UnACh (organization_id: xxx)
├─ gestor_regional @ ST Ñuble (organization_id: yyy)
└─ [Sesión activa: gestor_regional @ ST Ñuble]

GET /contexts → lista las 2 opciones
POST /context/:membershipId → activa `gestor_institucional @ UnACh`
```

**Protección:** RLS filtra por `vt_current_org()` (sesión actual)

---

## 5. Cambios Recientes (ONDA 1: Invitaciones)

**VT-M01-RF-007** agregó:

| Recurso | Policy | Quién puede |
|---|---|---|
| `membership.manage` | Invitar por email | `platform_admin` + `gestor_institucional` (en su org) |
| `membership_pendiente.invite` | Crear invitación | Quien tenga `membership.manage` |
| `membership_pendiente.revoke` | Revocar invitación pendiente | Solo quien la creó + platform_admin |

**Ciclo:**
1. Gestor invita por email → fila en `membership_pendiente`
2. Persona entra por Google → verifica email
3. Si email coincide → JIT materializa `membership` (activa)

---

## 6. Conflictos Documentados (C-11, C-12)

| Conflicto | Estado | Resolución |
|---|---|---|
| **C-11** Paquete dice "Usuario empresarial" vs Prototipo dice "representante_empresarial" | Resuelto | Usamos `representante_empresarial` (2 fuentes coinciden) |
| **C-12** DMR dice "ST es función" vs DDL dice "rol gestor_regional" | Resuelto | ST es la ORG (kind=operador), membresía es rol `gestor_regional` |

---

## 7. Brechas Abiiertas (Bloqueantes)

| Brecha | Impacto | Bloquea |
|---|---|---|
| **B-01** `ecosystem_id` sin tabla | Bajo | Reportes multi-región (A7) |
| **P-05** Sin visibilidad ST | Funcional | Bandeja de admisibilidad (A7) |
| **P-26** Sin org GORE/CORFO | Bajo | Integración estatal (fuera VS-01) |

---

## 8. Verificación de Autorización en el Código

### Policy Guard (Punto de entrada)

```typescript
@RequirePolicy("need.create")
async createNeed(@Body() body, @Req() req: Request) {
  const ctx = await domainCtx(req); // ctx.role = membership.role
  // Policy.guard verifica:
  // 1. membership.active? (via vt_app_runtime + RLS)
  // 2. role en [gestor_institucional|representante_empresarial]
  // 3. organization.kind compatible
}
```

### RLS en PostgreSQL

```sql
CREATE POLICY "need_visible_to_org" ON need
  FOR SELECT USING (organization_id = vt_current_org());

-- vt_current_org() lee la sesión de PostgreSQL
-- Sesión creada por API mediante:
-- SET app.current_organization_id = <org_id>
```

---

## 9. Próximas Mejoras (T-01+)

1. **T-07** Remover `admin`/`member` mock → validar solo 3 roles canonicos
2. **P-05** Agregar bandeja de admisibilidad (requiere tabla `challenge_assignment`)
3. **P-26** Permitir orgs GORE/CORFO (requiere destilación de roles financiamiento)
4. **A7** Visibilidad ST entre regiones (requiere `ecosystem_id` → tabla `ecosystem`)

---

## 10. Testing de Políticas

**Suite:** `apps/api/src/politicas-cableadas.test.ts`

```
✅ representante_empresarial NO puede crear en universidad
✅ gestor_institucional SI puede estructurar
✅ cambiar contexto revalida permisos
✅ membresía revocada → 403 CONTEXT_INVALID
✅ auditoría filtra por org
```

Correr: `pnpm test politicas-cableadas`

---

**Documento generado automáticamente desde:** `data/roles.md` + DDL + Policy Guard  
**Próxima revisión:** Cuando T-07 cierre (CHECK sql role canónico)
