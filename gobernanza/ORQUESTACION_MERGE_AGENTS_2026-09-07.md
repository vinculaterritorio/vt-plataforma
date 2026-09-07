# Orquestación: Merge agents/strict-execution-audit-process

**Objetivo:** Integración quirúrgica del commit 9e2815e (Tanda 2 UI + auditoría v2)

**Estrategia:** 4 agentes auditan en paralelo → veredictos independientes → decisión de merge

---

## Fase 1: Auditoría paralela (EN CURSO)

### Agentes convocados

| Agente | ID | Tarea | Deadline |
|---|---|---|---|
| **Backend** | a66031f24a60acd5f | DDL migración 0011 + conflicto audit.service.ts + RLS + tests | ~ 5-10m |
| **Frontend** | ad72bd82b7782da00 | Tanda 2 componentes + callback elimination + routing | ~ 5-10m |
| **BI** | aae6eb70f2db95f58 | Compliance P-22 + data/privacidad.md + audit trail | ~ 5-10m |
| **UI/UX** | a23874e0b65a5e61b | WCAG 2.2 AA + contraste + tokens semánticos | ~ 5-10m |

### Preguntas de auditoría (qué responden)

**Backend:**
- ¿auth_event DDL es segura? (RLS, FK, columnas)
- ¿Separar audit_event/auth_event suma? (SÍ/NO)
- ¿Si SÍ, qué entidad es SessionStarted?
- ¿cross-tenant.sql sigue válido?
- Veredicto: MERGE_SAFE | MERGE_WITH_CONFLICTS | MERGE_RISKY | REJECT

**Frontend:**
- ¿Tanda 2 (combobox, toast, alert) completa DoD?
- ¿Eliminar callback/route.ts rompe OAuth2 flow? (crítico)
- ¿Page route reemplaza API route?
- ¿Services integran bien?
- Veredicto: MERGE_SAFE | MERGE_WITH_CONFLICTS | MERGE_RISKY | REJECT

**BI:**
- ¿auth_event contiene PII? (debe ser NO)
- ¿Ambas tablas append-only + RLS FORCE?
- ¿P-22 se responde?
- ¿Métricas siguen funcionando?
- Veredicto: COMPLIANT | COMPLIANT_WITH_GAPS | NON_COMPLIANT

**UI/UX:**
- ¿Contraste post-merge sigue siendo 45+ pares WCAG AA?
- ¿Combobox/Toast/Alert usan solo tokens (cero hex)?
- ¿DoD Tanda 2 completado?
- Veredicto: WCAG_AA_COMPLIANT | WCAG_AA_PARTIAL | WCAG_AA_NON_COMPLIANT

---

## Fase 2: Consolidación de veredictos (PENDIENTE NOTIFICACIONES)

**Matriz de decisión:**

```
Todos SAFE/COMPLIANT/WCAG_AA → MERGE_GO ✅
  └─ Resolve conflicto audit.service.ts (Backend decide qué lado)
  └─ Validar callback routing (Frontend decide consolidación)
  └─ Run tests: pnpm typecheck + test + boundaries + check:contrast
  └─ Create PR: feature/merge-agents-audit → main

Alguno RISKY/NON_COMPLIANT → MERGE_NO_GO ❌
  └─ Document hallazgos críticos
  └─ Proponer cherry-pick de componentes seguros (Tanda 2 solo)
  └─ O: ignorar agents, hacer Tanda 2 en R-2b (post-VS-01)

Alguno CONFLICTS → MERGE_CONDITIONAL 🔴
  └─ Listar conflictos explícitos
  └─ Backend/Frontend proponen resolución
  └─ Si resoluble sin cambios de lógica → MERGE_GO
  └─ Si requiere trade-offs → USER DECIDE (A/B/C opciones)
```

---

## Fase 3: Ejecución de merge (POST VEREDICTOS)

### Si MERGE_GO:

```bash
# 1. Crear rama limpia
git checkout -b feature/merge-agents-audit

# 2. Mergear
git merge agents/strict-execution-audit-process

# 3. Resolver conflictos según backend/frontend proposal
# (audit.service.ts: cual tabla gana?
#  callback: api vs page route?)

# 4. Validar todo
pnpm typecheck          # tsc --noEmit
pnpm test              # vitest (debe pasar 189+ tests)
pnpm boundaries        # ADR-001
pnpm check:contrast    # WCAG AA (debe ser 45+ pares)

# 5. Si todo ✅: commit + PR
git add .
git commit -m "feat: Integrate agents/strict-execution-audit-process

Tanda 2 UI (Combobox, Toast, Alert)
Auditoría v2 (auth_event separada de audit_event)
Migración 0011 SessionStarted events

Veredictos:
  - Backend: $BACKEND_VEREDICTO
  - Frontend: $FRONTEND_VEREDICTO
  - BI: $BI_VEREDICTO
  - UI/UX: $UI_UX_VEREDICTO

Co-Authored-By: Claude Haiku 4.5 <noreply@anthropic.com>"

git push origin feature/merge-agents-audit
```

### Si MERGE_NO_GO:

```bash
# 1. Document hallazgo crítico
cat > gobernanza/MERGE_AGENTS_REJECTION_2026-09-07.md << EOF
# Rechazo: agents/strict-execution-audit-process

Veredicto: NO MERGEAR

Hallazgo bloqueante:
  - [Agente]: [Descripción crítica]

Alternativa:
  - Opción B (cherry-pick): Extraer solo compoentes seguros
  - Opción C: Ignorar agents, hacer Tanda 2 en R-2b (post-VS-01)
EOF

# 2. Proponer cherry-pick si es viable
```

---

## Fase 4: Gate final (POST MERGE o REJECT)

**Acta:** `gobernanza/gates/G-AGENTS-MERGE-2026-09-07.md`

| Veredicto | Criterio | Siguiente |
|---|---|---|
| ✅ APPROVE | Todos agentes OK, tests pasan, PR merged | R-2 UI (membresías) |
| ⚠️ APPROVE_WITH_FINDINGS | RISKY que se resolvió; gaps menores documentados | R-2 UI + remediate findings |
| ❌ REJECT | Bloqueante crítico sin solución | Cherry-pick o ignorar agents |

---

## Timeline

| Fase | Tiempo | Bloqueador |
|---|---|---|
| **Auditoría** (ahora) | ~10-15m | Notificaciones agentes |
| **Consolidación** | ~5m | Veredictos recibidos |
| **Ejecución** (si GO) | ~15-20m | Sin bloqueos si auto-merge |
| **Tests post-merge** | ~3m | pnpm suite |
| **Acta** | ~5m | Gate formal |

**Total estimado:** 30-50 minutos (sin sorpresas)

---

## Documentos generados (a llenar post-auditoría)

- `gobernanza/gates/G-AGENTS-MERGE-2026-09-07.md` (acta)
- `gobernanza/MERGE_AGENTS_REJECTION_2026-09-07.md` (si NO)
- Feature branch `feature/merge-agents-audit` (si SÍ)

---

**Status:** 🟡 EN AUDITORÍA PARALELA  
**Esperando:** Notificaciones de 4 agentes  
**Próximo paso:** Consolidar veredictos → ejecutar (GO) o documentar (NO_GO)
