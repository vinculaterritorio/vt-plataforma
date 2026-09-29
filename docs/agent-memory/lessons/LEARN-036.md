---
id: LEARN-036
date: 2026-09-25
task: "#4 (T-TEST): el paso «tokens existen» de pnpm verify fallaba por tokens inventados en el CSS de VT-05, VT-09 y VT-15"
component: "pnpm verify — tokens existen step"
type: LESSON
memory: procedimental
title: "CSS Token Validation: Trust the Source File"
status: ACTIVE
confidence: MEDIUM
name: css-token-validation-against-source
description: "All CSS custom properties must exist in packages/ui/src/styles/tokens.css"
gate: "verify.sh → check-tokens.mjs"
tags:
  - css
  - tokens
references:
  - "issue:#4"
  - "file:packages/ui/src/styles/tokens.css"
  - "file:scripts/check-tokens.mjs"
supersedes: []
---

## CSS Token Validation: Trust the Source File

### The Trap

Inventing token names that sound right but don't exist in `tokens.css` breaks `pnpm verify` at the **tokens existen** step. This happened when adding CSS for VT-05, VT-09, VT-15:

**Invalid tokens used:**
```css
color: var(--vt-sem-feedback-danger);     /* ❌ not in tokens.css */
background: var(--vt-sem-bg-floating);     /* ❌ not in tokens.css */
box-shadow: var(--vt-shadow-md);           /* ❌ not in tokens.css */
border: var(--vt-border-default);          /* ❌ not in tokens.css, use 1px */
```

### The Fix

**Step 1:** Consult `packages/ui/src/styles/tokens.css` for the actual semantic layer:

```
--vt-sem-fb-danger-text        ← feedback danger text (line 58)
--vt-sem-bg-raised             ← floating surface alternative (line 30)
--vt-sem-elev-popover          ← popover shadow (line 64)
--vt-sem-border-default        ← border color, use 1px literal (line 40)
```

**Step 2:** Replace all references:

```css
color: var(--vt-sem-fb-danger-text);       /* ✅ exists */
background: var(--vt-sem-bg-raised);       /* ✅ exists */
box-shadow: var(--vt-sem-elev-popover);    /* ✅ exists */
border: 1px solid var(--vt-sem-border-default); /* ✅ exists */
```

### Why This Matters

- `tokens.css` is the **single source of truth** for semantic tokens
- The `verify.sh` gate runs `check-tokens.mjs` which greps every CSS file against the token list
- A fallback value (if token missing) only surfaces in the **opposite theme** — hidden during development
- Four-layer architecture: primitives (--vt-p-) → tenant (--vt-tenant-) → semantic (--vt-sem-) → components (--vt-cmp-)
- Components **never write primitives**, only consume semantic/space/radius/font/motion tokens

### Semantic Token Categories

```
--vt-sem-bg-*       (canvas, sunken, surface, raised, overlay, scrim)
--vt-sem-text-*     (primary, secondary, tertiary, disabled, on-fill, link)
--vt-sem-border-*   (subtle, default, strong, control) + --vt-sem-focus-ring
--vt-sem-int-*      (rest, hover, active, on-fill, subtle-rest/hover/active, selected, disabled)
--vt-sem-fb-*       (success/warning/danger/info: surface, border, text, solid)
--vt-sem-ai-*       (surface, border, text, marker)
--vt-sem-elev-*     (raised, overlay, modal, popover)
```

### Detection Pattern

```bash
# Find all custom properties in CSS
grep -r "var(--vt-" apps/web/src --include="*.css" | grep -o "var([^)]*)" | sort -u

# Verify each exists in tokens.css
for token in $(grep -r "var(--vt-" apps/web/src --include="*.css" | grep -o "var([^)]*)" | sort -u); do
  TOKEN_NAME=$(echo $token | sed 's/var(\(--vt-[^)]*\)).*/\1/')
  grep -q "^$TOKEN_NAME" packages/ui/src/styles/tokens.css || echo "❌ $TOKEN_NAME not found"
done
```

### Related Issues

- #4 (T-TEST): Token validation is a **mandatory gate** in pnpm verify
- Regression risk: components silently using fallbacks creates theme-specific bugs

---

**Lesson validated:** 2026-09-25, 7 invalid tokens replaced, verify → tokens existen step PASS ✓
