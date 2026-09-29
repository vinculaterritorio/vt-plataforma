---
id: LEARN-001
date: 2026-09-23
task: SideNav responsive - align breakpoint to 768px (commit 0dab16f)
component: apps/web/src/components/SideNav
type: RULE
memory: procedimental
title: Responsive Breakpoint Rule — 768px as Single Threshold
status: ACTIVE
confidence: HIGH
tags:
  - responsive
  - breakpoints
  - shell
  - css-media
  - sidenav
  - topbar
references:
  - "commit:0dab16f"
  - "commit:7dec49d"
  - "issue:#199"
  - "file:apps/web/src/components/SideNav.module.css:150-160"
supersedes: []
symptoms:
  - "breakpoint distinto entre componentes"
  - "el componente aparece o se esconde en el ancho equivocado"
relations:
  related_to:
    - LEARN-002
---

# Responsive Breakpoint Rule — 768px as Single Threshold

## Observation

Three components (Shell, SideNav, TopBar) define responsive breakpoints independently:
- Shell: `@media (max-width: 1279px)` for riel (64px)
- SideNav: `@media (max-width: 1023px)` to hide/show tray
- TopBar: Same breakpoints

**Problem at 768–1023px (tablet):**
- Shell reserves 64px column (correct)
- SideNav shows full-width tray (wrong)
- Result: overlap, visual chaos, swallowed content

## Evidence

### SideNav Fix (commit 0dab16f)

**Change:** `@media (max-width: 1023px)` → `@media (max-width: 767px)`

**Validation:**
- ✅ 17 tests pass (SideNav.test.tsx)
- ✅ Behavior verified at 390/767/768/1280 viewports
- ✅ `.bottom` (mobile tray) ONLY visible <768px
- ✅ `.nav` (sidebar) ONLY visible ≥768px

### TopBar Aligned (commit 7dec49d)

**Change:** Added icon-only button for logout <768px, text button ≥768px

**Validation:**
- ✅ 7 tests pass (TopBar.test.tsx)
- ✅ Logout button accessible in ALL breakpoints
- ✅ 39/39 contrast WCAG 2.2 AA verified
- ✅ No regressions in full web suite

### Mutation Testing

**Restore old threshold (1023px):**
- SideNav tests: ❌ FAIL (expected)
- Viewport 768-1023px: ❌ Tray appears over sidebar (visual regression)

Confirms: 768px is the correct threshold.

## Lesson

**Three responsive components MUST share ONE breakpoint.**

When components define breakpoints independently, overlaps emerge at specific viewport ranges. The correct threshold is **768px** because:

1. **Shell grid changes at 768px** (implicit authority)
2. **Mobile → tablet transition at 768px** (CSS framework standard)
3. **Alignment verified by two components** (SideNav + TopBar)

Replicating the same threshold elsewhere proved it works consistently.

## Rule

**For any new component that must respond to viewport size:**

1. **Don't invent a breakpoint.** Consult `Shell.module.css` first.
2. **Use 768px as the threshold** between mobile (<768px) and tablet/desktop (≥768px).
3. **Test at 390 / 767 / 768 / 1280 viewports minimum**.
4. **Verify visibility changes are correct** (not just class names).
5. **Apply mutation test:** Restore old threshold → verify tests fail.
6. **Document in SIDENAV-RESPONSIVE-FIX.md** or equivalent.

## Confidence Justification

**HIGH** because:
- ✅ Reproducible tests verify the property (17 SideNav + 7 TopBar = 24 tests)
- ✅ Mutation testing (restore 1023px → tests fail)
- ✅ Two independent components validated
- ✅ Visual verification across 4 key breakpoints
- ✅ No regressions in downstream suites

## Application Examples

### Correct (following LEARN-001)
```css
/* New mobile menu component */
@media (max-width: 767px) {
  .mobileMenu { display: flex; }
}
@media (min-width: 768px) {
  .mobileMenu { display: none; }
}
```

### Incorrect (violates LEARN-001)
```css
/* Using custom threshold */
@media (max-width: 800px) {  /* ❌ Should be 767px */
  .menu { display: flex; }
}
```

## Related Lessons

- [[LEARN-002]]: Shell Grid Authority (prerequisite understanding)

## Invalidation Criteria

This rule would be invalidated if:
- 3+ independent implementations at different breakpoints all work better
- Mutation testing fails (old threshold stays and tests still pass)
- Two+ components explicitly need different thresholds for legitimate UX reasons

None of these have occurred.

---

**First Validated:** 2026-09-22 (SideNav)  
**Extended:** 2026-09-23 (TopBar)  
**Status:** L4 Verified
