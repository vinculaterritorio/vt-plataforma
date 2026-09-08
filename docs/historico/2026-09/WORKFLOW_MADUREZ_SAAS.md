# Workflow de Maduración SaaS — VinculaTerritorio VS-01

**Objetivo:** Completar la plataforma SaaS real (multi-tenant con roles, UI completa, tests honestos, producción).

**Orden del dueño:** `gobernanza/OBJETIVO_SAAS.md` — "Lograr que esta plataforma sea realmente SaaS, y tenga manejo de diferentes roles."

**Estado:** Workflow ejecutándose en background (ID: `wf_1d2285dd-3cf`)

---

## 📋 Fases del Workflow

### **1️⃣ DIAGNÓSTICO** (5 min)
Snapshot del estado actual:
- ✅ Backend: ¿endpoints S-005..008?
- ✅ Frontend: ¿S-005 UI? ¿Tanda 2?
- ✅ Datos: ¿migraciones 0001..0010?
- ✅ CI/CD: ¿Vercel/Railway online?

**Output:** Tabla de módulos con estado, bloqueadores, próxima acción.

---

### **2️⃣ IMPLEMENTACIÓN (Paralela)** (30-60 min)

#### **R-2 UI — CRUD Membresías**
```typescript
// Qué construir:
- Pantalla lista de miembros (tabla: nombre, rol, estado, acciones)
- Modal alta (email, rol, botón invitar)
- Validaciones: email único, rol ∈ {gestor_institucional, gestor_regional, representante_empresarial}
- Accesibilidad: WCAG AA, teclado completo, axe sin violaciones
- Referencia: specs/001-vs01-ui/design/30-shell.html
```
**Entrega:** Componente React + tests + regla de uso.

---

#### **T-05 — Tests Honestos**
```bash
# Auditoría:
1. Quitar: expect(true), tests vacíos, mocks triviales
2. Agregar: E2E multi-tenant (org-andes cross-tenant)
3. Cobertura: necesidad → draft → conversión → challenge
4. Reportar: % coverage before/after
```
**Entrega:** Suite limpia + reporte de cobertura.

---

#### **T-08/T-09 — Panel IA HITL**
```typescript
// S-006 UI (necesidad con IA):
- Card con sugerencia de Gemini (fondo/borde distinguible)
- Editor editable debajo
- Botones: Aplicar (disposition=applied), Rechazar, Regenerar
- Si fue editado: disposition=applied_edited
- Tests: audit_event payload correcto

Referencia: specs/001-vs01-ui/design/33-necesidad-ia.html
```
**Entrega:** Componente HITL + tests + integración Gemini.

---

#### **GD-1 — Gestión Documental**
```typescript
// Gestión de archivos (necesidad puede tener adjuntos):

// Backend:
POST   /needs/{id}/attachments       // Guardar bajo RLS
GET    /needs/{id}/attachments       // Listar
DELETE /attachments/{id}             // Eliminar si propietario

// Frontend:
- File input (validar: tamaño, tipos, permisos)
- Lista de archivos
- Botón descargar

// Tests: E2E completo (upload → lista → descarga → RLS bloquea)
```
**Entrega:** Endpoints + UI + E2E tests.

---

#### **S-005..008 Backend — Endpoints Faltantes**
```typescript
// S-005: Necesidad en borrador (need draft)
POST   /needs/{id}/actions/structure-with-ai
       Llama a Gemini si VT_AI_PROVIDER=gemini, retorna sugerencia

// S-007: Conversión need → challenge
POST   /needs/{id}/convert-to-challenge
       Transacción atómica, retorna 409 si ya existe

// S-008: Auditoría
GET    /needs/{id}/audit-events      Historial de cambios

Todos bajo:
- RequestContext (tenant desde cookie)
- PolicyGuard (validar rol)
- RLS (bloquear cross-tenant)
```
**Entrega:** Endpoints + OpenAPI + tests + contratos.

---

### **3️⃣ VALIDACIÓN** (15 min)
Ejecutar y reportar cada comando:

```bash
# Tests
pnpm --dir apps/api test              # Backend unit + integration
pnpm --dir apps/web test              # Frontend unit
pnpm --dir apps/web test:e2e          # E2E Playwright

# Linting
pnpm run lint                          # ESLint + formatting
pnpm run check:contrast                # WCAG AA (47/47)
pnpm run boundaries                    # ADR-001 dependencias

# Tipos
pnpm --dir apps/api exec tsc --noEmit
pnpm --dir apps/web run typecheck

# Seguridad
pnpm audit --audit-level=high
curl http://localhost:3001/api/v1/health

# Contratos
swagger-cli validate ./specs/001-vs01/contracts/openapi.yaml
```

**Criterios de éxito:**
- ✅ Tests: >90% cobertura, 0 fallos
- ✅ ESLint: 0 errores
- ✅ TypeScript: 0 errores
- ✅ Accesibilidad: 47/47 AA
- ✅ Seguridad: pnpm audit clean (sin high/critical)
- ✅ API health: 200 OK

---

### **4️⃣ PRODUCCIÓN** (30 min)
Go-live checklist:

#### **Vercel (Frontend)**
```env
API_ORIGIN=https://api.vinculaterritorio.cl
NEXT_PUBLIC_API_BASE_URL=https://api.vinculaterritorio.cl/api/v1
APP_BASE_URL=https://vinculaterritorio.cl
```
```bash
vercel deploy --prod
# Verificar: curl https://vinculaterritorio.cl (sin redirect loop)
```

#### **Railway/Vercel (API)**
```env
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://vt_app:pass@cloud-sql:5432/vt_prod
DATABASE_MIGRATION_URL=postgresql://vt_migrator:pass@cloud-sql:5432/vt_prod
AUTH0_DOMAIN=https://accounts.google.com
AUTH0_CLIENT_ID=<de GCP>
AUTH0_CLIENT_SECRET=<de GCP>
GEMINI_API_KEY=<de Google Cloud>
```
```bash
# Verificar migrations corrieron
# Verificar health: curl https://api.vinculaterritorio.cl/api/v1/health
```

#### **Cloud SQL (Base de Datos)**
- [ ] Backup automático configurado
- [ ] RLS habilitado en public.
- [ ] Roles creados: vt_migrator, vt_app, vt_app_runtime
- [ ] SSL/TLS: PGSSLMODE=require
- [ ] Acceso desde Vercel IP whitelisted

#### **Checklist Go-Live**
- [ ] S-001..008 contratos verificados (OpenAPI)
- [ ] Roles funcionan: representante_empresarial, gestor_institucional, gestor_regional
- [ ] RLS bloquea cross-tenant
- [ ] audit_events registrando correctamente
- [ ] Tests: >90% cobertura
- [ ] Accesibilidad: 47/47 WCAG AA
- [ ] DNS apuntando a Vercel
- [ ] HTTPS válido (Let's Encrypt)
- [ ] Logs estructurados (Vercel + Cloud SQL)
- [ ] Rollback plan documentado
- [ ] Soporte hotline listo

#### **Decisiones Humanas Pendientes (No automáticas)**
- [ ] **P-03:** BI firma métricas (tableros M10)
- [ ] **P-04:** Ley 21.719 compliance
- [ ] **P-05:** Matriz de permisos Secretaría Técnica
- [ ] **P-26:** Cómo entran GORE/CORFO/SERCOTEC
- [ ] **H-2:** Rotación de secret Google
- [ ] **A6:** Auth0 tenant real (no mock)

---

## 🎯 Orden de Ejecución

| Orden | Módulo | Depende De | Estado |
|---|---|---|---|
| 1 | Diagnóstico | — | EN CURSO |
| 2 | R-2 UI | Diagnóstico | En paralelo |
| 2 | T-05 Tests | Diagnóstico | En paralelo |
| 2 | T-08/09 IA HITL | Diagnóstico | En paralelo |
| 2 | GD-1 Documentos | Diagnóstico | En paralelo |
| 2 | S-005..008 Backend | Diagnóstico | En paralelo |
| 3 | Validación | Todos implementación | Secuencial |
| 4 | Producción | Validación OK | Secuencial |

---

## 📊 Métricas de Éxito

| Métrica | Actual | Meta | Status |
|---|---|---|---|
| Tests backend | 11/116 PASS | >90% | ⏳ |
| Tests frontend | 7/7 PASS | 100% | ✅ |
| ESLint errors | 2 | 0 | ⏳ |
| TypeScript errors | 0 | 0 | ✅ |
| Contraste AA | 47/47 | 47/47 | ✅ |
| Vulnerabilidades | 0 critical/high | 0 | ✅ |
| Cobertura | ~60% | >90% | ⏳ |
| Endpoints S-001..008 | 80% | 100% | ⏳ |
| Roles implementados | R-1, R-1b, R-2 API | R-2 UI, R-3 API | ⏳ |

---

## 🚀 Próximos Pasos Después del Workflow

1. **Revisar output del workflow** (cuando complete)
2. **Resolver decisiones P-03..P-26** (humanas, no automáticas)
3. **Deploy a staging** (Cloud SQL, Railway, Vercel)
4. **Prueba de carga** (si hay presupuesto)
5. **Capacitación de soporte**
6. **Go-live** con rollback plan listo

---

**Generado:** 2026-09-02  
**Versión:** 1.0  
**Referencia:** `gobernanza/OBJETIVO_SAAS.md`  
**Autor:** Claude Haiku 4.5 + Workflow Multi-Agente
