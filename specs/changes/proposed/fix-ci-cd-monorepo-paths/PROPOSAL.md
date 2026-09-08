# Proposal: fix-ci-cd-monorepo-paths

**Status:** proposed  
**Date proposed:** 2026-09-08  
**Proposed by:** Cristóbal Herrera (CI/CD audit)  
**Issue:** 8/9 workflows fail due to structural path misalignment after monorepo migration

---

## Problem

After migration to monorepo (apps/, packages/, db/), workflows contain three critical misalignments:

### 1. Ghost Directory References (`vinculaterritorio-repo/`)

**dast.yml** (lines 42, 46, 53, 57) and **security-tests.yml** (lines 36-41) use:
```yaml
working-directory: vinculaterritorio-repo
```

This directory does not exist. GitHub Actions checkout places code in workspace root, not a subdirectory.

**Reproduction (measured 2026-09-08):**
```bash
$ find . -maxdepth 1 -type d -name "vinculaterritorio-repo"
# (no output)
```

### 2. Inconsistent OpenAPI Spec Paths

**swagger-validate.yml** (line 25) searches for:
```yaml
./docs/specs/001-vs01/contracts/openapi.yaml
```

But actual file location (measured):
```
./docs/specs/specs/001-vs01/contracts/openapi.yaml
```

**ci.yml** (line 79) searches differently:
```yaml
../specs/001-vs01/contracts/openapi.yaml
```

Two workflows, two different paths, one file. Inconsistent CI contract.

**Reproduction (measured 2026-09-08):**
```bash
$ find . -type f -path "*/001-vs01/contracts/openapi.yaml"
./docs/specs/specs/001-vs01/contracts/openapi.yaml
```

### 3. Node Version Inconsistency (Minor)

**dast.yml** uses `version: 8`, other workflows use `version: 9` (defined in root package.json as `9.12.0`).

---

## Change Scope (ONLY items listed)

### Fix 1: Remove Ghost Directory References
- **dast.yml**: Remove `working-directory: vinculaterritorio-repo` from all steps (lines 42, 46, 53, 57)
- **security-tests.yml**: Remove `vinculaterritorio-repo/` prefix from all SQL file paths (lines 36-41); use `db/migrations/`, `db/tests/`

### Fix 2: Normalize OpenAPI Spec Path
- **swagger-validate.yml** (line 25): Change path from `./docs/specs/001-vs01/...` to `./docs/specs/specs/001-vs01/...` OR
- **Move spec**: Standardize to `./specs/001-vs01/contracts/openapi.yaml` (single level, clear)
- **ci.yml** (line 79): Update path to match chosen canonical location
- **Decision needed**: Where should OpenAPI spec live? `./specs/` or `./docs/specs/`?

### Fix 3: Align pnpm Version (Optional)
- **dast.yml** (line 38): Change `version: 8` to `version: 9` to match package.json default

---

## What Is NOT Changed

- Workflow logic (test commands, DB setup, etc.) — those are correct
- Monorepo structure (apps/, packages/, db/) — already good
- Turbo configuration
- pnpm workspaces

---

## Acceptance Criteria

| # | Criterion | Verification |
|---|---|---|
| a | Ghost directory removed from dast.yml | `grep -c "working-directory: vinculaterritorio-repo" .github/workflows/dast.yml` = 0 |
| b | Ghost directory removed from security-tests.yml | `grep -c "vinculaterritorio-repo/" .github/workflows/security-tests.yml` = 0 |
| c | swagger-validate.yml path matches actual spec location | `test -f $(grep -oP '\./\K[^"]*openapi\.yaml' .github/workflows/swagger-validate.yml)` = 0 |
| d | ci.yml path matches swagger-validate.yml path (or both point to canonical) | No path mismatch in docs |
| e | All workflows use consistent pnpm version | `grep "version:" .github/workflows/*.yml \| sort \| uniq` shows consistent version |
| f | CI runs without "file not found" errors on next push | GitHub Actions logs show no path errors |

---

## Out of Scope

- Rewriting workflow logic
- Adding new security checks
- Changing test framework
- Database schema changes
- Monorepo restructuring

---

## Implementation Timeline

**Time estimate:** 30 minutes  
1. Identify canonical OpenAPI path (decision: where should `openapi.yaml` live?)
2. Fix dast.yml + security-tests.yml
3. Fix swagger-validate.yml + ci.yml
4. Test on feature branch (push to trigger CI)
5. Merge to agents/plataforma-mejora-y-auditoria

---

## Decision: Where Should OpenAPI Spec Live?

Current state:
- **Actual location:** `./docs/specs/specs/001-vs01/contracts/openapi.yaml`
- **swagger-validate.yml expects:** `./docs/specs/001-vs01/contracts/openapi.yaml`
- **ci.yml expects:** `../specs/001-vs01/contracts/openapi.yaml`

**Recommendation:** Move spec to `./specs/001-vs01/contracts/openapi.yaml` (single level, canonical, clear).

**Alternative:** Keep as is, update both workflows to `./docs/specs/specs/...` (requires fixing the directory duplication).

**Choose one before implementation.**
