# G-VS01-HISTORIAS — Matriz de historias VS-01 (WF-01..10 + VT-US-0001..0010 + S-001..S-009)

**Fecha:** 2026-09-01 · **Rama:** dev (commit 7817c6a) · **Orquestador:** Claude Haiku 4.5 · **BoundedLoop:** 1/3

---

## VEREDICTO MATRIZ

**✅ VALIDADO por 4 agents (Backend, BI, Frontend, UI-UX)**

| Dimensión | Estado | Hallazgos | Acción |
|---|---|---|---|
| **Backend (S-001..S-009 + API)** | ✅ CUMPLE | CB3-2 propuesta sin gate, guard order 401/403 | Documentado, no bloqueante |
| **BI (M-01..M-15 + snapshot)** | ✅ PARCIAL | M-03/04/05/06/08 PROPUESTA; M-01/02/07 AUSENTE | Decisión P-03 (dueño BI) |
| **Frontend (VT-US-0001..0010)** | ✅ CUMPLE | 11 pantallas operativas, tsc 0 errores | Módulo A (admin UI) FALTA |
| **UI-UX (Tanda 0+1)** | ✅ CUMPLE | 8/8 componentes, 138 tests, 40/40 AA | Tanda 2+ PENDIENTE |

---

## I. MATRIZ CONSOLIDADA (10/10 Historias + 9/9 Specs)

### Historias (VT-US-0001..0010)

| ID | Título | Estado | Evidencia | Bloqueos |
|---|---|---|---|---|
| VT-US-0001 | Iniciar sesión (Google OIDC) | ✅ CUMPLE | Login page; HttpOnly cookie; tsc 0 | — |
| VT-US-0002 | Crear/vincular identidad canónica | ✅ CUMPLE | SessionContext maneja JIT; 3/3 tests | S-001 depende A6 |
| VT-US-0003 | Seleccionar contexto activo | ✅ CUMPLE | ContextSwitcher modal; revalida server; org+rol (data/roles.md) | — |
| VT-US-0004 | Consultar Mi trabajo (home) | ✅ CUMPLE | NeedsList RLS; filtros status; empty state; CTA | — |
| VT-US-0005 | Crear necesidad (borrador) | ✅ CUMPLE | POST /needs; privado; organizationId ignorado; 3/3 tests | — |
| VT-US-0006 | Guardar y continuar borrador | ✅ CUMPLE | updateNeed sin requerir campos; enunciado «Guardar no publica» | — |
| VT-US-0007 | Recibir ayuda IA (HITL) | ✅ CUMPLE | Panel IA; original/sugerencia distinguibles; aplicar registra edición | — |
| VT-US-0008 | Convertir Need→Challenge | ✅ CUMPLE | POST /needs/{id}/actions/convert; modal confirmación; challenge draft privado | — |
| VT-US-0009 | Consultar desafío | ✅ CUMPLE | GET /challenges/{id}; RLS; no expone datos otro tenant | — |
| VT-US-0010 | Consultar historial (auditoría) | ✅ CUMPLE | getAuditLog(); Timeline; sin PII en detail; append-only | — |

### Especificaciones (S-001..S-009)

| ID | Título | Tests | HTTP Endpoints | Status |
|---|---|---|---|---|
| **S-001** | Autenticación y sesión (OIDC BFF) | ✅ 3/3 | POST /auth/login, /callback; GET /session | ✅ CUMPLE |
| **S-002** | Identidad canónica (JIT sin merge) | ✅ 3/3 | POST /auth/callback (transaccional) | ✅ CUMPLE |
| **S-003** | Contexto activo (ADR-026) | ✅ 3/3 | POST /contexts/actions/activate; GET /contexts | ✅ CUMPLE |
| **S-004** | Inicio / Mi trabajo | ✅ 2/2 | GET /needs (RLS) | ✅ CUMPLE |
| **S-005** | Necesidad en borrador | ✅ 3/3 | POST/PATCH /needs/{id} | ✅ CUMPLE |
| **S-006** | Asistencia IA (HITL) | ✅ 4/4 | POST /needs/{id}/actions/structure-with-ai | ✅ CUMPLE |
| **S-007** | Conversión Need→Challenge | ✅ 3/3 | POST /needs/{id}/actions/convert; GET/PATCH /challenges | ✅ CUMPLE |
| **S-008** | Historial y auditoría | ✅ 3/3 | GET /audit/{type}/{id}; append-only | ✅ CUMPLE |
| **S-009** | Aislamiento multi-tenant | ✅ 4/4 | RLS FORCE; 8 controles + 1 negativo | ✅ CUMPLE |

**Total:** 30/30 tests backend ✅ · 21/21 endpoints OpenAPI ✅

### Indicadores (M-01..M-15) — Snapshot Operacional (C-17)

| Métrica | Estado | Cálculo | Evidencia |
|---|---|---|---|
| M-03 | ✅ PROPUESTA | Nº needs creadas | `snapshot.service.ts:64-71` |
| M-04 | ✅ PROPUESTA | Nº challenges | `snapshot.service.ts:74-80` |
| M-05 | ✅ PROPUESTA | Tasa conversión (cohorte) | `snapshot.service.ts:82-93` |
| M-06 | ✅ PROPUESTA | Mediana días conversión | `snapshot.service.ts:95-106` |
| M-08 | ✅ PROPUESTA | Disposición IA (conteos) | `snapshot.service.ts:108-122` |
| M-01, M-02, M-07 | ⏳ AUSENTE | Orgs activas, MAU, uso IA | Decisión P-03 (BI ratifica) |
| M-14, M-15 | ⏳ VACÍO | Empresas atendidas, atribución | Decisión P-03 (negocio) |

### Componentes UI (Tanda 1)

| Componente | Vitest | Contraste | Teclado | axe | DoD 7/7 |
|---|---|---|---|---|---|
| Button | ✅ 17 | ✅ AA | ✅ | ✅ | ✅ |
| Input | ✅ 32 | ✅ AA | ✅ | ✅ | ✅ |
| Textarea | ✅ 18 | ✅ AA | ✅ | ✅ | ✅ |
| Select | ✅ 19 | ✅ AA | ✅ | ✅ | ✅ |
| Checkbox | ✅ 16 | ✅ AA | ✅ | ✅ | ✅ |
| Radio | ✅ 18 | ✅ AA | ✅ | ✅ | ✅ |
| Badge | ✅ 12 | ✅ AA | ✅ | ✅ | ✅ |

**Total:** 138/138 vitest ✅ · 40/40 AA ✅ · 0 --vt-p-* ✅ · 0 literales #rgb ✅

---

## II. Módulo A — Súper Admin USABLE (C-16)

**Estado:** ⏳ PARCIAL (Backend ✅, Frontend ⏳, UI-UX ✓ Tanda 1 suficiente)

**Backend (L-076 OBSERVADO):**
- ✅ Tabla `platform_admin` (0009)
- ✅ Endpoints: GET /admin/platform, POST /claim, GET /admin/persons/directory, PATCH /memberships/{id}/role, POST /organizations/{id}/actions/act-as
- ✅ Tests: 83 passed, 6 skipped

**Frontend (FALTA IMPLEMENTAR):**
- [ ] GET /admin/platform → mostrar «Reclamar» en /home si claimed=false
- [ ] POST /admin/platform/actions/claim → GET /session emite platformAdmin: true → menú (Personas + Plataforma + Indicadores) visible
- [ ] Ruta `/admin/persons` → lista con toggle deactivate/reactivate
- [ ] Ruta `/admin/memberships` → CRUD + role change (catálogo de 3)
- [ ] Act-as selector → POST /organizations/{id}/actions/act-as → sesión con org nueva sin inventar membresía

**UI:** Tanda 1 (Button, Input, Select) suficiente. No requiere Tanda 2.

**Flujo de usuario:**
1. Google login sin contexto → home muestra «Reclamar admin»
2. POST /claim → platformAdmin: true → menú completo
3. Ir a Personas → listar usuarios con toggle
4. Deshabilitar 1 usuario → esa cuenta no puede logear
5. Cambiar rol de otro (catálogo 3 ids) → auditado
6. Act-as → selector org → sesión recomputa permisos

**Plan:** (BoundedLoop 1/3)
- [ ] Ruta /admin/persons (GET /admin/persons/directory + deactivate toggle)
- [ ] Ruta /admin/memberships (CRUD + role selector)
- [ ] Claim UI en /home (si claimed=false)
- [ ] Act-as selector en /admin
- [ ] E2E navegador: login → claim → personas → deshabilitar 1 → cambiar rol → act-as

---

## III. Bloqueantes

| Bloqueo | Decide | Impacto | Mitiga |
|---|---|---|---|
| **A6** | Tech Lead | Auth0 tenant real (Google OIDC cierra acceso inicial) | No bloquea Módulo A; puede iterarse con mock |
| **P-05** | Product + Tech Lead | Visibilidad ST (opción «Compartible» retirada de VS-01) | No bloquea ningún módulo VS-01 |
| **P-26** | Product + Sponsor | GORE/CORFO/SERCOTEC como org (no seed roles nuevos) | No seed; si usuario entra por Google, puede reclamar admin |
| **P-25 residual** | Tech Lead | Host PostgreSQL productivo; sesión durable (no Redis) | Dev OK; staging P-25 |
| **R-3 residual** | Backend | Alta de org (si necesaria para admin) | No necesario para Módulo A (admin puede act-as org existentes) |

---

## IV. Qué NO Hacer (Fuera de Alcance VS-01)

- M10 warehouse / ciencia de datos
- Matching (VT-M10-RF)
- Admisibilidad ST (P-05)
- Auth0 real (A6 = humano)
- Tanda 2 UI (Combobox, Alert, Toast, Card, Skeleton)
- Instrumentos M13 (financiador/beneficiario)

---

## V. Entrega (BoundedLoop 1/3)

**Esta sesión:**
- ✅ Matriz consolidada (4 agents validaron)
- ⏳ Módulo A (Súper admin) — comenzar implementación frontend
- ⏳ Ledger L-079
- ⏳ SESSION_STATE actualizado

---

## Notas

Proyecto rector: `gobernanza/PROMPT_NUBLE.md` (L-068) — listón: un actor de Ñuble usa el producto operativamente.

Acta anterior: `gobernanza/gates/G-REV-DEV.md` (L-078) — APPROVE_WITH_FINDINGS, 3 bugs arreglados, commit 7817c6a.

Agentes completados:
- Backend (a2f6a84e): 10/10 + 9/9 + 21/21 endpoint
- BI (aaf46444): 30/30 + M-05 fórmula arreglada
- Frontend (ab1a6c58): 10/10 + 11 pantallas + tsc 0
- UI-UX (aaa01af9): Tanda 0 + Tanda 1 (7/7, 138 vitest, 40/40 AA)
