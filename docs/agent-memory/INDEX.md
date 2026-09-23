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

---

## Por Síntoma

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

---

## Por Issue

### #199 (TopBar responsive alignment)
- **LEARN-001:** Applied (aligned TopBar to 768px breakpoint)
- **LEARN-002:** Applied (TopBar uses grid-column, no width duplication)
- **LEARN-006:** Applied (no re-ask after order)
- **Validation:** 7 tests pass, 39/39 contrast AA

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
| ACTIVE | 4 | LEARN-001, LEARN-002, LEARN-004, LEARN-006 |
| SUPERSEDED | 0 | — |
| INVALIDATED | 0 | — |

---

## Run Receipts (Task Executions)

| Date | Task | Verdict | New Lessons |
|------|------|---------|-------------|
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
