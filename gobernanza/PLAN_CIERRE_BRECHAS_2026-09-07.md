# Plan de cierre de brechas (B-01..B-09)

**Fecha:** 2026-09-07  
**Contexto:** Post-integración Tanda 2 UI. Evaluar qué brechas cerrar ahora vs. cuáles esperan decisión.

---

## 📊 Matriz de integrabilidad

| Brecha | Qué falta | Bloqueador | Fase | Integrabilidad | Acción |
|---|---|---|---|---|---|
| **B-01** | `ecosystem` tabla | P-31 (multi-región: opción A/B/C?) | VS-01 | 🔴 NO | Espera decisión dueño |
| **B-02** | `territory` enum/controlada | B-01 + P-31 | VS-01 | 🔴 NO | Depende B-01 |
| **B-03** | `unit` jerarquía | VT-M01-RF-002 P0 | VS-02 | 🟡 SÍ pero NO | P0 pero outside scope VS-01 |
| **B-04** | Persistencia último contexto | Tech Lead decide si entra | VS-01 | 🟢 AHORA | Feature pequeño, integrable |
| **B-05** | `challenge_assessment` | VT-M03-RF-004 P1 | VS-02 | ✅ N/A | Out of scope |
| **B-06** | `updated_at` trigger + optimistic lock | Tech Lead decide | VS-01 | 🟢 AHORA | Feature técnico, integrable |
| **B-07** | Transactional outbox | ADR-029 | Sprint 0 WP16 | ✅ N/A | Out of scope |
| **B-08** | Entidades M02–M13 | ANX-08 | VS-02+ | ✅ N/A | Out of scope |
| **B-09** | `session` / auth events | E1-WP14 | VS-01 | 🟢 ✅ HECHO | auth_event en agentes (pendiente RLS) |

---

## 🎯 Estrategia por grupo

### **GRUPO 1: Esperan decisión (B-01, B-02)**

Dependen de **P-31 Multi-región**.

**P-31 opciones:**
- **A:** Ecosystem tabla (SaaS centralizado) → resuelve B-01 + B-02
- **B:** Región como atributo → frágil
- **C:** Multi-instancia → out of SaaS scope

**Acción:** Documentar que B-01/B-02 están en HOLD esperando P-31. **No bloquea VS-01.**

---

### **GRUPO 2: Integrable ahora (B-04, B-06)**

Pueden cerrarse **sin esperar decisión**.

#### **B-04: Persistencia último contexto**

**Qué es:** Cuando usuario cierra/reabre app, mostrar el contexto (org) que usaba antes.

**Cómo:** Pequeña columna en `membership` o nueva tabla `user_preference(vt_identity_id, last_organization_id)`.

**Esfuerzo:** 2-3h backend (DB + API) + 1h frontend.

**Valor:** Mejora UX. No es bloqueante técnico.

**Integrable:** ✅ SÍ — no afecta a multi-tenant, RLS sigue intacta.

---

#### **B-06: `updated_at` trigger + optimistic lock**

**Qué es:** Tabla `need` y `challenge` tienen `updated_at` columna pero nada la actualiza en UPDATE. Más: evitar sobrescritura silenciosa (versionado/optimistic lock).

**Cómo:**
1. Trigger en PostgreSQL: `updated_at = now()` en UPDATE (automático)
2. Agregar `version` INT a need/challenge, incrementar en UPDATE
3. Precondición en API: cliente envía `expectedVersion`, si no coincide → 409 CONFLICT

**Esfuerzo:** 2-3h backend (DDL + servicios + tests).

**Valor:** Évita race conditions. P0 según B3 §50.

**Integrable:** ✅ SÍ — es refactor interno, no afecta contratos existentes.

---

### **GRUPO 3: Out of scope VS-01 (B-03, B-05, B-07, B-08)**

- **B-03:** `unit` — P0 pero VS-02
- **B-05:** `challenge_assessment` — VS-02
- **B-07:** Transactional outbox — Sprint 0
- **B-08:** M02–M13 entities — VS-02+

**Acción:** Documentar. No tocar.

---

### **GRUPO 4: Completado (B-09)**

**auth_event** — auditoría de sesión.

**Estado actual:**
- Migración 0011 creada en agentes (sin RLS/organizationId — RECHAZADA)
- Código de `registrarEventoSesion` existe en audit.service.ts (main)
- SessionStarted se emite en auth.controller.ts

**Qué falta:** Implementar B-09 de forma segura = crear auth_event tabla CON RLS + organizationId.

**Integrable:** ⚠️ CONDICIONADO — requiere fixes de seguridad. Pospuesto a iteración específica (T-R3).

---

## 🚀 Plan de acción

### **Ahora (paralelo)**

Convocar agentes para cerrar B-04 + B-06:

1. **Backend:** Implementar B-04 (último contexto) + B-06 (updated_at + optimistic lock)
   - Migración DB
   - Servicios actualizados
   - Tests

2. **Frontend:** Integrar último contexto en UI
   - SessionContext: cargar preferencia
   - Auto-activate si existe

### **Esperar decisión**

1. **P-31 (Dueño):** ¿Ecosystem tabla (A) o multi-instancia (C)?
   - Si A → B-01 + B-02 siguen
   - Si C → rearchitecture necesaria (out of scope)

### **Post-VS-01 (documentado)**

1. **B-03:** `unit` table (VT-M01-RF-002 P0) — R-5 o R-6
2. **B-09:** auth_event segura (con RLS) — T-R3
3. **Resto:** VS-02+

---

## 📋 Dependencias mapeadas

```
P-31 (Ecosystem decision)
  ↓
B-01 (ecosystem tabla)
  ↓
B-02 (territory enum)

B-04 (last context) → no depende de nada, AHORA
B-06 (optimistic lock) → no depende de nada, AHORA
B-09 (auth_event) → requiere RLS fix, T-R3
```

---

## ✅ Recomendación

**Ejecuta B-04 + B-06 en paralelo ahora.** No requieren decisión del dueño, suman valor, son técnicamente seguras.

**Pospón B-01/B-02 a P-31 resolution.** No bloquean VS-01.

**Documenta B-03/B-05/B-07/B-08 como VS-02+.** No VS-01.

---

**Siguiente:** Convocar agentes backend + frontend para B-04 + B-06.
