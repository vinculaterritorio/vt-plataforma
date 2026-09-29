---
id: LEARN-004
date: 2026-09-23
task: Deployment identity verification (L-137, L-139)
component: scripts/desplegar-api.sh, scripts/vigilar-produccion.mjs, Railway API service
type: RULE
memory: procedimental
title: "En Producción" Exige Identidad Verificada — SHA main == Deployed Commit
status: ACTIVE
confidence: HIGH
tags:
  - deployment
  - production
  - identity
  - verify
  - ci-cd
references:
  - "commit:0389841"
  - "commit:a6989b7e"
  - "issue:#173"
  - "issue:#70"
  - "file:scripts/desplegar-api.sh"
  - "file:scripts/vigilar-produccion.mjs"
  - "ledger:L-137"
  - "ledger:L-139"
supersedes: []
relations:
  related_to:
    - LEARN-009
---

# "En Producción" Exige Identidad Verificada — SHA main == Deployed Commit

## Observation

Merging to `main` does NOT deploy to production. Vercel (frontend) deploys automatically; Railway (API) requires manual `bash scripts/desplegar-api.sh` from CLI.

**The problem:** No identity verification between deployed and declared.

**Before L-139:** A commit merged to `main` could sit undeployed for hours (20 hours observed on 2026-09-17). Meanwhile:
- Developers think it's in prod → test against prod
- Observers see "main is updated" → assume API is updated
- CI declares "merge success" → implies prod is updated
- Reality: API is old, frontend is new → mismatch

**Result:** Undetected divergence. Bugs invisible until someone compares SHAs.

## Evidence

### Historical: 20-Hour Deployment Gap (L-137)

**Date:** 2026-09-17, 18:44 UTC (image `87fef02c` deployed)  
**Event:** 8 merges to main over 20 hours, including:
- #165 (idempotency purge fix—under RLS, critical)
- #163 (auth callback half-fix)
- Other schema/UI changes

**Deployed state:** 20 hours behind.  
**How discovered:** Audit ran `vigilar-produccion.mjs` → compared `api_commit` (from log) vs `main_HEAD` (from git) → **API was old**.

**Code evidence:**
```bash
# scripts/desplegar-api.sh (exists, not auto-called)
# Output: "VT_COMMIT= <sha>. Deployment sent to Railway."

# scripts/vigilar-produccion.mjs (new, L-139)
# Output: "api=a6989b7e main=a6989b7e ✓ API runs main HEAD"
# or red: "api=87fef02c main=a6989b7e ✗ 20 hours behind"
```

### Current: Identity Chain

**What API publishes at boot (L-139):**
```
[build] commit=a6989b7e entorno=production arrancado=2026-09-23T…
```

Goes to **log, not `/health`** (that endpoint is public, doesn't expose versions).

**How to verify:**
```bash
ssh vt-pg 'Railway logs --service vinculaterritorio-api | grep "\\[build\\] commit"'
# Or locally:
./scripts/vigilar-produccion.mjs
# Outputs:
# api=<sha> main=<sha>
# ✓ match = "API runs main HEAD"
# ✗ mismatch = "API is <hours> behind"
```

## Lesson

**Empty commits, undeployed merges, and mismatched versions are indistinguishable to the naked eye.**

A merge to `main` that is **not deployed** is a claim without identity.

"In production" means:

1. **Deployed commit exists** (image running on Railway)
2. **Image commit is known** (logged at boot or via `VT_COMMIT` env var)
3. **Image commit == main HEAD** (verified by comparing `git rev-parse main` vs API's declared commit)

Without step 3, you cannot know what is in production.

## Rule

**Before declaring a change "in production":**

1. Deploy using `bash scripts/desplegar-api.sh`
2. Script outputs: `VT_COMMIT=<sha>` (the image tag)
3. After deploy, run: `pnpm vigilar`
4. Expect output: `✓ api=<sha> main=<sha> (match)` OR red if behind
5. If red: deployment incomplete; repeat

**Before merging to `main`:** Expect that merge ≠ deployment. You must manually deploy the API. Merging only updates the web (Vercel).

**For reviewers:** "Deployed to prod" requires evidence from `vigilar` output or log line `[build] commit=…`, not just "merged to main."

## Confidence Justification

**HIGH** because:
- ✅ Defect was real (20-hour gap, documented)
- ✅ Fix is automated (vigilar-produccion.mjs + check)
- ✅ Verification is reproducible (log line + git comparison)
- ✅ No external dependencies
- ✅ Tests exist (L-139 validates checker output vs actual state)

## Application Examples

### Correct (following LEARN-004)
```bash
# PR reviewed, ready to merge
git merge origin/feature-branch
git push

# Now deploy
bash scripts/desplegar-api.sh
# Output: "VT_COMMIT=a6989b7e. Deployment sent to Railway."

# Verify
pnpm vigilar
# Output: ✓ api=a6989b7e main=a6989b7e (API runs main HEAD)

# Now declare: "In production"
```

### Incorrect (violates LEARN-004)
```bash
# PR merged
git push

# Check: did it deploy?
# Assumed: "main updated, so prod updated"
# Reality: API is still old, web is new
# Result: mismatch undetected until audit
```

## Related Lessons

- [[LEARN-001]]: Breakpoint alignment (frontend concern)
- Deployment pipeline (backend, infrastructure) — no existing LEARN yet

## Invalidation Criteria

This rule would be invalidated if:
- Railway auto-deploys on main push (hasn't happened as of 2026-09-23)
- Vercel handles both frontend + API in one deploy (doesn't; #70)
- A process auto-runs vigilar and alerts on SHA mismatch (not yet implemented)

Until those conditions exist, the rule stands.

---

**First Violation Detected:** 2026-09-17  
**Verified:** Yes (vigilar-produccion.mjs tested + log comparison confirms 20-hour gap)  
**Fixed:** Yes (scripts now publish commit SHA; vigilar checks it)  
**Status:** L4 ACTIVE
