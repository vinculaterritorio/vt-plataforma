# Índice — Agent Memory Knowledge Base

Descubre lecciones rápidamente sin leer toda la base.

---

## Por Componente

### TopBar (`apps/web/src/components/TopBar`)
- **LEARN-001:** Responsive Breakpoint Rule — 768px as single threshold
- **LEARN-002:** Shell Grid Authority — grid-template-columns is source of truth
- **LEARN-006:** No re-ask after explicit owner order

### SideNav (`apps/web/src/components/SideNav`)
- **LEARN-001:** Responsive Breakpoint Rule — 768px as single threshold (original discovery)
- **LEARN-002:** Shell Grid Authority — don't define width, use grid-column

### Shell (`apps/web/src/components/Shell`)
- **LEARN-002:** Shell Grid Authority — this component defines all column widths

### Deployment (`scripts/desplegar-api.sh`, Railway)
- **LEARN-004:** "En Producción" exige identidad verificada (SHA commit == main HEAD)

### Agent Learning Loop System (`docs/agent-memory/`, `scripts/check-agent-learning.mjs`)
- **LEARN-012:** Run Receipt Schema Must Be Strict — no optional fields in phases/links/verdict
- **LEARN-013:** Test Instability — UserEvent Timing and Input Corruption (AiPanel)

### AI Panel Component (`packages/ui/src/components/ai-panel/`)
- **LEARN-013:** UserEvent timing causes test timeout + input corruption — document fix pattern

### Iconography and Visual System (`packages/ui/`, design tokens, Lucide)
- **LEARN-014:** Lucide Iconography Already Applied — verify implementation vs. decision pending status (P-20)

### Admin/Organizations (`apps/api/src/controllers/admin-memberships.controller.ts`)
- **LEARN-003:** Contexto (organizationId) ≠ Autoridad (puesto); validar ambos ejes
- **LEARN-006:** Orden explícita del dueño ≠ re-pedir confirmación

### Agent memory / gates (`scripts/check-agent-learning.mjs`, `scripts/agent-learning-store.mjs`)
- **LEARN-014:** Una puerta que no corre no informa — validador en `verify.sh`, import sin efectos, contar pruebas coleccionadas
- **LEARN-041:** Un merge «keep local» cambió la implementación por stubs: 24/24 en rojo, no 1; contar con reporter antes de diagnosticar (#232)

### Migraciones y RLS (`db/migrations/`, `db/tests/`)
- **LEARN-039:** Unicidad sobre una tabla con historia: parcial o ninguna; migración nueva e idempotente, nunca editar la vieja (#250)
- **LEARN-040:** SECURITY DEFINER no salta FORCE RLS si el dueño no es superusuario; no auditar en la base lo que la API ya audita (#252)

### Vigilancia de producción (`scripts/vigilar-produccion.mjs`)
- **LEARN-042:** Tres estados ACREDITADO / FALLA / NO MEDIDO; NO MEDIDO nunca es verde; atacar el vigía con QA/CONTRA (#236)

### Proceso: construcción + QA + supervisor + integración a main (`.claude/agents/`)
- **LEARN-043:** Dos agentes (construcción y QA), re-medición del supervisor, merge a main sin ramas persistentes; `COMPOSE_PROJECT_NAME=vt` para la puerta fuera de F:CodeVT

---

## Por Síntoma

### "La puerta dice 1 fallo / verde pero algo no cuadra"
- **LEARN-041:** Cuenta con `--test-reporter=tap`; busca stubs en el validador
- **LEARN-042:** ¿Hay catch que marcan «no medido» sin afectar al exit code?

### "500 / duplicate key tras logout o al cambiar de contexto"
- **LEARN-039:** Constraint UNIQUE que incluye filas revocadas

### "new row violates row-level security policy" desde un trigger SECURITY DEFINER
- **LEARN-040:** El dueño de la función está sujeto a FORCE RLS

### "Breakpoint mismatch: component visible at wrong viewport size"
- **LEARN-001:** Use 768px consistently
- **Diagnosis:** Check @media queries — should all use (max-width: 767px) and (min-width: 768px)

### "Width inconsistent: 240px in one file, 256px in another"
- **LEARN-002:** Shell is authority, use grid-column
- **Diagnosis:** Grep for `width:` in component CSS. Should find zero matches.

### "Component sizes jump when Shell breakpoint changes"
- **LEARN-002:** Likely duplicate width definition
- **Solution:** Remove width, trust grid

### "Adding new responsive component breaks layout"
- **LEARN-001 + LEARN-002:** Follow both rules for new components
- **Checklist:** Read Shell first, use 768px, use grid-column, test at 390/768/1280

### "pnpm check:learning rojo y nadie se enteró" / "un archivo de pruebas no carga"
- **LEARN-014:** Ningún paso de la puerta corría el validador; el test importaba funciones inexistentes
- **Diagnosis:** `grep -n check-agent-learning scripts/verify.sh`; comparar `# tests` antes/después

### "User with membership in org A creates org B (unauthorized)"
- **LEARN-003:** Validate BOTH membership (context) AND role (authority)
- **Diagnosis:** Check Guard requirements + @RequirePolicy + handler ctx.role validation
- **Solution:** Three gates: Has membership? Has policy? Has sufficient role?

---

## Por Issue

### #199 (S-010 Escalas: /admin/organizations access control)
- **LEARN-003:** CORREGIDA 2026-09-23 (#209): platform_admin es capacidad (`@RequirePolicy("platform.admin")`), no `membership.role`; la versión que comparaba `ctx.role` creó un handler duplicado que denegaba siempre
- **LEARN-006:** Applied (implemented without re-asking)
- **Validation:** Type-checked, lint-passed, test written (organizations-admin.test.ts)

### #168 (Test idempotence)
- Related to responsive behavior but not primary focus
- No dedicated lesson yet

### #173 (Deployment identity verification) / L-139
- **LEARN-004:** Applied (implemented vigilar-produccion.mjs SHA checker)
- **Validation:** API commit == main HEAD verified

### #70 (Railway auto-deploy from GitHub) — BLOCKED
- Would contradict LEARN-004 (requires manual desplegar-api.sh)
- Decision: Keep manual process; automation belongs at P1 level

---

## Por Tag

### responsive
- LEARN-001 (primary)
- LEARN-002 (secondary—grid indirectly responsive)

### breakpoints
- LEARN-001 (main lesson)

### shell
- LEARN-002 (primary)
- LEARN-001 (secondary—Shell defines threshold)

### grid
- LEARN-002 (CSS Grid architecture)

### css-media
- LEARN-001 (media query threshold)

### sidenav
- LEARN-001 (tested first)
- LEARN-002 (applied)

### topbar
- LEARN-001 (tested second)
- LEARN-002 (applied)

### architecture
- LEARN-002 (pattern)

### layout
- LEARN-002 (grid layout)

---

## Status Summary

| Status | Count | Lessons |
|--------|-------|---------|
| ACTIVE | 27 | LEARN-001, LEARN-002, LEARN-003, LEARN-004, LEARN-006, LEARN-007, LEARN-008, LEARN-009, LEARN-011, LEARN-012, LEARN-013, LEARN-014, LEARN-015, LEARN-024, LEARN-025, LEARN-026, LEARN-027, LEARN-028, LEARN-029, LEARN-030, LEARN-031, LEARN-032, LEARN-033, LEARN-035, LEARN-036, LEARN-037, LEARN-038 |
| SUPERSEDED | 0 | — |
| INVALIDATED | 0 | — |

### Lecciones Recientes (2026-09-25)
- **LEARN-035:** TypeScript Parameter Ordering — required params before optional in NestJS (@Res before @Query)
- **LEARN-036:** CSS Token Validation — all --vt-* must exist in tokens.css, not invented
- **LEARN-037:** Small-N Protection for Cross-Tenant Aggregates — #99 closed, inter-org queries don't publish totals
- **LEARN-038:** Script Tests vs. Product Code — meta-layer validation distinct from product correctness

### Sesión Anterior (2026-09-24)
- **LEARN-024:** Integración sin verificación — errores de método
- **LEARN-025:** Testing exhaustivo en producción (landing)
- **LEARN-026:** Auditoría UX/UI en plataforma autenticada
- **LEARN-027:** CRÍTICO — GD-1b implementado pero bloqueado por bug de `params.id` (diagnosticado)
- **LEARN-028:** FIX APLICADO — useParams() hook para client components en Next.js 13+
- **LEARN-029:** Auditoría Completa 2026-09-24 (resumen de brechas y fixes)
- **LEARN-030:** TopBar Grid Placement Verified — 3 breakpoints (1440, 1024, 390px)
- **LEARN-031:** ONDA 2 already merged — diseno/40-topbar & login already in main
- **LEARN-032:** Session summary 2026-09-24 — status producción + próximas tareas
- **LEARN-033:** R-3 Implementation — POST /organizations endpoint (tests pendientes)

---

## Run Receipts (Task Executions)

| Date | Task | Verdict | New Lessons |
|------|------|---------|-------------|
| 2026-09-24 | P-20 verification: Lucide already applied | KEEP | LEARN-014 |
| 2026-09-24 | Gate blocked: AiPanel tests + metrics routes | PARTIAL | LEARN-013 |
| 2026-09-24 | Fix broken run receipts schema | KEEP | LEARN-012 |
| 2026-09-23 | L4 protocol installation | KEEP | LEARN-004, LEARN-006 |
| 2026-09-23 | TopBar responsive (commit 7dec49d) | KEEP | LEARN-001 (replicated), LEARN-002 (replicated) |
| 2026-09-22 | SideNav responsive (commit 0dab16f) | KEEP | LEARN-001 (discovered), LEARN-002 (discovered) |

---

## How to Use This Index

**I'm fixing a responsive bug:**
→ Go to "Por Síntoma", find your issue → read relevant LEARN-###

**I'm building a new component for Shell:**
→ Read LEARN-001 (breakpoint) and LEARN-002 (grid)

**I'm reviewing a PR that touches CSS media queries:**
→ Check "Por Tag: responsive" → ensure LEARN-001 is followed

**I'm wondering if something is already known:**
→ Use Ctrl+F to search this file by symptom or component name

---

## Next Steps (When More Lessons Exist)

This index grows as new LEARN-### entries are added.

When adding a lesson:
1. Update the relevant "Por Componente" section
2. Update "Por Síntoma" if it applies
3. Add tags to "Por Tag"
4. Reference in run receipt

The validat script (`scripts/check-agent-learning.mjs`) verifies this index stays consistent with actual lessons.

---

**Last Updated:** 2026-09-23  
**Automated By:** `pnpm check:learning`  
**Status:** Active (L4 in construction)
