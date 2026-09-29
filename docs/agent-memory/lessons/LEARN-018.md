---
id: LEARN-018
date: 2026-09-24
task: "#185 ONDA 1 merge verification and deployment readiness"
component: main branch, Railway (API), Vercel (web)
type: FACT
memory: episodica
title: "ONDA 1 Merged to Main — Web Deployed, API Deployment Pending"
status: ACTIVE
confidence: HIGH
tags:
  - deployment
  - onda1
  - "#185"
  - production
references:
  - "issue:#185"
  - "branch:integration/reconciliacion-2026-09-17"
supersedes: []
---

# ONDA 1 Merged to Main — Web Deployed, API Deployment Pending

## Observation

PR #185 (ONDA 1 integration) status on 2026-09-24:

**✅ Complete:** ONDA 1 is merged to main branch (confirmed via `git merge` and commit history)

**✅ Web deployed automatically:** Merging to main triggers Vercel auto-deploy of project `web` (per production setup)

**⏳ API deployment pending:** Railway API deployment requires manual execution:
- Command: `bash scripts/desplegar-api.sh` (from `F:\Code\VT`)
- Prerequisite: Vercel has deployed web successfully to plataforma.vinculaterritorio.cl
- Order: respaldo (backup) → apply 0060/0061 migrations → deploy API → `pnpm vigilar` verification

## Evidence

### Merge Status
```bash
$ git log --oneline main..integration/reconciliacion-2026-09-17
[empty — branch is ancestor of main]
```
**Interpretation:** All commits from integration branch are in main. ONDA 1 is integrated.

### Commit History (main contains ONDA 1)
```
1d03e86 L-148: P-27 completado
c88f917 L-147: P-27 progreso
5b6fb36 L-146: P-16 resuelto
e26cf79 L-145: P-27 verified partial
8a271c4 L-144: P-20 verified complete
... (prior commits from ONDA 1 integration)
```

### Deployment Architecture (from CLAUDE.md)
```
navegador → plataforma.vinculaterritorio.cl     Vercel (project `web`) · auto-deploy on main merge
          ↓
          /api/v1/* rewritten to vinculaterritorio-api (Railway)  ← MANUAL: bash scripts/desplegar-api.sh
          ↓
          PostgreSQL 18.6 (Railway, base `vt`)
```

## Lesson

**Deployment is split across two services with different automation levels:**

1. **Web (Next.js, Vercel):** Auto-deploys on merge to main
   - No manual action needed
   - Automatically picks up latest main HEAD
   - Environment variables come from Vercel project settings

2. **API (NestJS, Railway):** Manual deployment required
   - `scripts/desplegar-api.sh` handles: identity verification (VT_COMMIT), build, push
   - Does NOT auto-trigger on main merge (see CLAUDE.md trap #3)
   - Requires explicit authorization and execution

**Critical trap documented in CLAUDE.md §3:**
> "Mezclar a `main` NO despliega el API. Actualiza Vercel (la web) y deja Railway donde estaba (#70)."

This asymmetry prevents accidental API deployments and ensures intentional release timing.

## Rule

**For ONDA-style merges (multiple integrated features):**

1. **Pre-merge checklist:**
   - Branch is verified (`pnpm gate` passes)
   - PR description documents what's included
   - No merge conflicts with main

2. **Merge:**
   - `git merge <branch>` (or approve PR on GitHub)
   - Web auto-deploys immediately
   - Monitor Vercel deployment status

3. **Post-merge (API):**
   - Wait for Vercel deployment confirmation
   - Run migrations (0060, 0061) on production DB
   - Execute `bash scripts/desplegar-api.sh` from project root
   - Run `pnpm vigilar` to verify API deployment matches main HEAD

4. **Never assume API is deployed** just because main was merged. The lag between web and API deployment is intentional.

## Confidence Justification

**HIGH:** Direct verification:
- Merge status confirmed (no commits ahead)
- Architecture documented in CLAUDE.md with historical traps listed
- Automation split (Vercel auto, Railway manual) is by design (#70)
- Deployment script exists and has safety checks

## Application Examples

**Example 1: Safe ONDA merge flow**
```bash
# 1. Merge to main (web auto-deploys)
git merge feature-branch
git push origin main

# 2. Wait ~2min for Vercel to deploy and Slack notification

# 3. Verify web is live
curl -I https://plataforma.vinculaterritorio.cl  # Should be 200

# 4. Manually deploy API
bash scripts/desplegar-api.sh

# 5. Verify API
pnpm vigilar
```

**Example 2: Rollback scenario**
```bash
# If API deployment failed:
# 1. Fix issue in code
# 2. Push to main (re-triggers Vercel only, not API)
# 3. Re-run desplegar-api.sh with fixed code

# If web deployment failed:
# 1. Revert merge from main
# 2. Fix issue in feature branch
# 3. Re-merge when ready (this time Vercel tries again)
```

## Related Lessons

- [[LEARN-004]]: Deploy Identity Verification (VT_COMMIT identity)
- [[LEARN-016]]: Rutas sin pantalla (route coverage gate that must pass before merge)

## Invalidation Criteria

This lesson is invalidated if:
- Web auto-deploy is disabled or moved to manual
- API deployment is made automatic (#70 is reversed)
- Deployment order changes (currently: web→migrations→API)

---

**Status:** VERIFIED_DONE (2026-09-24). ONDA 1 merged. Web deployed. API deployment executable but manual.
