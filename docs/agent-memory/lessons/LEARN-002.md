---
id: LEARN-002
date: 2026-09-23
task: TopBar responsive - Shell grid alignment
component: apps/web/src/components/Shell
type: RULE
memory: procedimental
title: Shell Grid Authority — Single Source of Truth for Column Widths
status: ACTIVE
confidence: HIGH
tags:
  - shell
  - grid
  - layout
  - architecture
  - sidenav
  - topbar
references:
  - "commit:0dab16f"
  - "commit:7dec49d"
  - "file:apps/web/src/components/Shell.module.css:30-50"
  - "issue:#199"
supersedes: []
symptoms:
  - "ancho de columna inconsistente (240px vs 256px)"
  - "los tamaños saltan cuando cambia el breakpoint del Shell"
---

# Shell Grid Authority — Single Source of Truth for Column Widths

## Observation

Components that live in the Shell grid (SideNav, TopBar, main content) each define their own widths independently:

**BEFORE (broken):**
```css
/* Shell.module.css */
grid-template-columns: 256px 1fr;

/* SideNav.module.css */
.nav { width: 240px; }  /* ❌ Defines own width */

/* TopBar.module.css */
grid-column: 1 / -1;  /* ✓ Uses grid correctly */
```

**Result:** 240px vs 256px inconsistency. In some screens, extra padding. In others, content overflows. Impossible to debug (defined in two places).

## Evidence

### Historical Defect

Width duplication (240px in SideNav, 256px in Shell) created:
- Visual misalignment at certain zoom levels
- Inconsistent hover areas
- Layout shift when SideNav changes visibility

**Root Cause:** Two sources of truth for the same dimension.

### Current Implementation (Verified)

```css
/* Shell.module.css — AUTHORITY */
@media (max-width: 767px) {
  grid-template-columns: 1fr;  /* Mobile: no sidebar */
}

@media (min-width: 768px) and (max-width: 1279px) {
  grid-template-columns: 64px 1fr;  /* Tablet: riel */
}

@media (min-width: 1280px) {
  grid-template-columns: 256px 1fr;  /* Desktop: full sidebar */
}

/* SideNav.module.css — LISTENS, doesn't declare */
.nav {
  grid-column: 1;  /* ✓ Occupies its cell */
  min-width: 0;    /* ✓ Can shrink if needed */
  /* ✓ NO width property — trusts grid */
}
```

**Validation:**
- ✅ Inspector DevTools shows SideNav in column 1 (64px or 256px, per breakpoint)
- ✅ No content overflow at any tested breakpoint (390/768/1024/1280)
- ✅ Automatic sizing when grid changes (no duplicate definitions)

## Lesson

**The Shell grid (`grid-template-columns`) is the SINGLE SOURCE OF TRUTH for column widths.**

Components that live in the Shell grid MUST NOT redefine their widths. They must:
1. Use `grid-column: N` to occupy their cell
2. Trust the grid to size them
3. Never write `width: XXXpx` in their own CSS

When you centralize the authority:
- One place to change (Shell)
- Automatic consistency (all children adapt)
- No misalignment (no conflicting declarations)
- Easier debugging (trace columns to one file)

## Rule

**For any component in Shell:**

1. **Read Shell.module.css FIRST.** Identify: How many columns? At what breakpoints?
2. **Determine YOUR CELL:** Grid-column 1, 2, or use `-1` for full span.
3. **Write grid-column, NOT width:**
   ```css
   /* ✓ Correct */
   grid-column: 1;
   
   /* ❌ Wrong */
   width: 64px;  /* Duplicates Shell's authority */
   ```
4. **Use min-width: 0 if needed** to allow shrinking (useful for overflow content).
5. **When Shell changes breakpoint, your component automatically sizes.** (No extra CSS needed.)

## Confidence Justification

**HIGH** because:
- ✅ Grid system is CSS spec behavior (verified in DevTools)
- ✅ Defect was real (240/256 mismatch, reproducible)
- ✅ Fix was applied to TWO components (SideNav, TopBar) independently
- ✅ No regressions in full suite
- ✅ Pattern aligns with responsive design best practices

## Application Examples

### Correct (following LEARN-002)
```css
/* New component in Shell grid */
.sidebar {
  grid-column: 1;     /* Trust Shell for width */
  overflow-y: auto;
}
```

### Incorrect (violates LEARN-002)
```css
/* Hardcodes width, duplicates Shell's authority */
.sidebar {
  width: 256px;  /* ❌ Conflicts with Shell's grid-template-columns */
}
```

## Related Lessons

- [[LEARN-001]]: Responsive Breakpoint Rule (breakpoint is 768px)
- Grid system authority pattern (applies to any CSS Grid architecture)

## Invalidation Criteria

This rule would be invalidated if:
- Components need width independent of Shell (unlikely in a unified design system)
- CSS Grid doesn't update automatically (but it does by spec)
- Centralized width creates new problems (hasn't happened yet)

---

**First Discovered:** 2026-09-23 (as missing pattern)  
**Validated:** 2026-09-23 (SideNav + TopBar aligned without width duplication)  
**Status:** L4 Verified
