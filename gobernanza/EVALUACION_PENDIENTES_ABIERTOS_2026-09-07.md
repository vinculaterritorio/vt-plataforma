# Evaluación de estados abiertos (P-*, Capitalizados, Hallazgos)

**Fecha:** 2026-09-07  
**Contexto:** Post-integración Tanda 2. Qué de los pendientes se puede integrar ahora vs. qué espera decisión humana.

---

## 📋 PREGUNTAS ABIERTAS (P-01..P-31)

Clasificación por integrabilidad:

### **🟢 Integrable sin decisión (puedo resolver)**

#### P-20: Ratificar Lucide
- **Estado:** Default de trabajo (adoptado L-023)
- **Acción:** Solo firma formal
- **Bloqueador:** Ninguno técnico
- **Recomendación:** Cierra con Steering próxima semana. NO bloquea.

#### P-25: Host PostgreSQL productivo
- **Estado:** Vercel (deploy web OK)
- **Pendiente:** PG 18+RLS en... ¿Cloud SQL, Railway, Neon?
- **Integrabilidad:** ⚠️ **No es técnica, es operativa**. Requiere decisión del dueño.
- **Mitigación:** Local PG en `F:\tools\pgsql :55432` funciona hoy. Tests pasan.
- **Recomendación:** Documentar opciones, decidir en pre-producción.

---

### **🟡 Esperan decisión producto (bloqueado hasta respuesta)**

#### P-05: Matriz permisos Secretaría Técnica
- **Pregunta:** ¿Diferenciación admin vs. gestor? ¿ST ve todo o solo su región?
- **Integrabilidad:** 🔴 **NO** — afecta políticas de autorización
- **Impacto:** R-2 UI (membresías) puede proponer matriz, pero no implementar sin aprobación
- **Recomendación:** Documentar 3 opciones, proponerlas a Product, iterar R-2 UI después.

#### P-26: GORE/CORFO/SERCOTEC como orgs
- **Pregunta:** ¿En VS-01 o después? ¿Cómo entran (operador manual vs. seed)?
- **Integrabilidad:** 🔴 **NO** — es decisión de onboarding de actores de Estado
- **Impacto:** Seed data, roles, membresías
- **Recomendación:** P-26 abierto. R-3 (provisioning) puede estructurar, pero sin entrada hasta decisión.

#### P-31: Multi-región (Ñuble → Nacional)
- **Pregunta:** Opción A (Ecosystem SaaS) / B (atributo) / C (multi-instancia)?
- **Integrabilidad:** 🔴 **NO** — afecta arquitectura de datos. Propuesta documentada.
- **Impacto:** B-01, B-02, landing page, selector región
- **Recomendación:** Documentar opciones, decisión en pre-VS-02 (post-VS-01).

---

### **🔵 Técnicos, sin bloqueador**

#### P-21: Framework HTTP e2e (Supertest vs Playwright)
- **Estado:** Abierto (C-01 identifica necesidad)
- **Integrabilidad:** ✅ **SÍ** — decisión técnica, no de producto
- **Recomendación:** Backend elige (Supertest = rápido, Playwright = real). Proponer a Tech Lead.

#### P-22: Auditoría scope (toda modificación vs. solo hitos)
- **Estado:** Abierto (C-02 plantea)
- **Integrabilidad:** ✅ **SÍ** — decisión técnica de cobertura
- **Recomendación:** Proponer enfoque mínimo (solo conversión + IA en VS-01), expandir en VS-02.

---

## 🔴 HALLAZGOS CAPITALIZADOS (C-01..C-04)

### Bloqueantes CERRADOS

| C# | Titulo | Estado | Acción |
|---|---|---|---|
| **C-01** | HTTP e2e seguridad | 🟡 ABIERTO | P-21 (framework). Tests SQL OK (cross-tenant.sql 8/8). HTTP falta. |
| **C-02** | Auditoría real nunca invocada | ✅ CERRADO | L-048/L-049 — eventos se registran, compliance verificada |
| **C-03** | Sesión mock vs Auth0 | ✅ PARCIAL | OAuth2 PKCE local funciona. A6 (Auth0 real) = HUMANO. |
| **C-04** | Workflows CI | ✅ CERRADO | Commit 2026-09-07 — 4 workflows creados (.github/workflows/) |

### Abiertos menores

- **C-01 (HTTP e2e):** No bloquea VS-01. Pospón a T-05 (tests honestos).
- **C-02 (auditoría scope):** P-22 decide cobertura.
- **C-03 (Auth0 real):** A6. Google OIDC local basta para ahora.

---

## 📊 MATRIZ DE DECISIÓN FINAL

```
INTEGRABLE AHORA (sin esperar):
  ✅ B-04 (último contexto)
  ✅ B-06 (optimistic lock)
  ✅ P-21 (proponer framework, Tech Lead elige)
  ✅ P-22 (proponer cobertura mínima)

BLOQUEADO POR P-* (dueño decide):
  🔴 P-05 (matriz ST)
  🔴 P-26 (GORE/CORFO/SERCOTEC)
  🔴 P-31 (multi-región)
  🔴 P-25 (host PG productivo — operativa)

OUT OF SCOPE VS-01:
  ⏸️ B-03 (unit — VS-02 P0)
  ⏸️ B-05 (challenge_assessment — VS-02 P1)
  ⏸️ B-07 (transactional outbox — Sprint 0)
  ⏸️ B-08 (M02–M13 entities — VS-02+)

FIRMADO/CIERRE:
  ✅ P-20 (Lucide — ratificación formal)
  ✅ P-13 (PROMPT_ARRANQUE restaurado)
  ✅ P-15 (tokens propios entregados)
```

---

## 🎯 Plan de integración de pendientes

### **Fase 1 (AHORA):** Cerrar B-04 + B-06

Agentes implementando:
- Backend: DDL 0012 + servicios
- Frontend: SessionContext auto-activación

**Timeline:** ~10-15 min (agentes en background)

**Validación:** Tests + gates verdes

---

### **Fase 2 (SIN ESPERAR):** Propuestas técnicas

1. **P-21 (Framework e2e):** Backend propone Supertest, documenta en ADR-070
2. **P-22 (Auditoría scope):** BI propone "conversión + IA solamente" en VS-01, expandir VS-02

**Timeline:** 1-2 horas (documentación + propuesta)

**Validación:** No requiere merge, es propuesta para decisión

---

### **Fase 3 (ESPERA P-*):** Bloqueados

Documentar 3 opciones cada uno, entregar a Sponsor:

1. **P-31 (Multi-región):** Opciones A/B/C documentadas (ya hecho en PROPUESTA_P-31_MULTI-REGION.md)
2. **P-05 (Matriz ST):** Proponer 3 matrices, dejar como PROPUESTA en R-2 UI
3. **P-26 (GORE/CORFO/SERCOTEC):** Definir canales de provisioning, documentar en R-3

**Timeline:** Mientras se resuelven decisiones

---

## ✅ Recomendación

**Ejecuta:**
1. ✅ B-04 + B-06 (agentes) → merge si verdes
2. ✅ P-21 + P-22 (propuestas documentadas) → no bloquean

**Pospón (documentado):**
- P-05, P-26, P-31 → documentación lista, espera decisión dueño

**Out of scope:**
- B-03, B-05, B-07, B-08 → VS-02

---

**Próximo:** Consolidar agentes B-04 + B-06 cuando terminen.
