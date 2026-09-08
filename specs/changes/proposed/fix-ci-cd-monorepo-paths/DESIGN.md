# Design: fix-ci-cd-monorepo-paths

## Problem Summary

Three structural misalignments in CI/CD workflows post-monorepo migration:

1. **Ghost directory references** — workflows reference `vinculaterritorio-repo/` which doesn't exist (8/9 workflows fail)
2. **Inconsistent API contract paths** — two workflows expect OpenAPI spec in different locations
3. **Version mismatch** — dast.yml uses pnpm v8, package.json declares v9 as default

## Root Cause Analysis

| Issue | Root Cause | Impact |
|---|---|---|
| Ghost dir in dast.yml, security-tests.yml | Workflows written for different CI environment (maybe GitLab + subdirectory artifact?) | Tests + security validation skip silently or fail |
| Inconsistent spec paths | Spec directory created with extra nesting (`docs/specs/specs/`) during refactoring; workflows not updated in sync | OpenAPI validation fails (swagger-validate.yml) even if spec exists |
| pnpm version drift | dast.yml wasn't updated when package.json was standardized on v9 | Minor: different pnpm behavior, potential cache miss |

## Architecture Decision

### 1. Fix Ghost Directory (Straightforward)

**Before:**
```yaml
# dast.yml, line 42
working-directory: vinculaterritorio-repo
```

**After:**
```yaml
# Removed entirely (GitHub Actions checkout places code in workspace root)
```

**Rationale:** GitHub Actions `actions/checkout@v4` clones into the current working directory by default. The subdirectory name is never created unless explicitly specified in the `path:` argument (which isn't used here).

### 2. Fix OpenAPI Spec Path (Requires Decision)

**Current state:**
```
./docs/specs/specs/001-vs01/contracts/openapi.yaml  (actual file)
```

**swagger-validate.yml expects:**
```
./docs/specs/001-vs01/contracts/openapi.yaml  (path mismatch)
```

**ci.yml expects:**
```
../specs/001-vs01/contracts/openapi.yaml  (different path entirely)
```

**Two options:**

#### Option A: Flatten Directory (Recommended)
Move spec from `docs/specs/specs/` to `specs/` (single level, canonical):
```
./specs/001-vs01/contracts/openapi.yaml
```
- Pros: Clear, simple, convention (specs at repo root level)
- Cons: Requires moving files + testing that all references update
- Effort: 15 min (move + update 2 workflows)

#### Option B: Keep Current, Update Workflows
Keep spec at `docs/specs/specs/` (current), fix both workflows:
```yaml
# swagger-validate.yml line 25
run: npx -y @apidevtools/swagger-cli@4 validate ./docs/specs/specs/001-vs01/contracts/openapi.yaml

# ci.yml line 79
if [ -f "./docs/specs/specs/001-vs01/contracts/openapi.yaml" ]; then
```
- Pros: No file moves, faster
- Cons: Perpetuates the directory duplication smell
- Effort: 5 min (2 path edits)

**Recommendation:** Option A (flatten). Here's why:
- `./specs/` is conventional (monorepo root for contracts/schemas)
- `./docs/` is for documentation (guides, architecture, etc.) — specs belong in contracts folder
- Reduces future path confusion
- Aligns with industry standard (Next.js, NestJS, monorepo conventions)

### 3. Fix pnpm Version Consistency

**Before:**
```yaml
# dast.yml line 38
version: 8
```

**After:**
```yaml
# dast.yml line 38
version: 9
```

**Rationale:** Root package.json declares `packageManager: "pnpm@9.12.0"`. All workflows should match.

---

## Migration Path

**If choosing Option A (recommended):**

1. Move file: `./docs/specs/specs/001-vs01/contracts/openapi.yaml` → `./specs/001-vs01/contracts/openapi.yaml`
2. Update workflows (swagger-validate.yml + ci.yml)
3. Search entire repo for references: `grep -r "docs/specs/specs" .`
4. Update any docs/references
5. Test on feature branch

**If choosing Option B:**

1. Just update workflow paths
2. No file moves
3. Done in 5 min

**Decision:** User confirms Option A or B → proceed

---

## Testing Strategy

**Local validation (before push):**
```bash
# Verify spec file exists at canonical path
test -f ./specs/001-vs01/contracts/openapi.yaml && echo "✅ Spec found" || echo "❌ Spec missing"

# Run OpenAPI validation locally
npx @apidevtools/swagger-cli@4 validate ./specs/001-vs01/contracts/openapi.yaml

# Verify workflows don't reference ghost directories
grep -r "vinculaterritorio-repo" .github/workflows && echo "❌ Ghost refs found" || echo "✅ No ghost refs"
```

**CI validation (on push):**
- All 7 workflows trigger
- 0 path-not-found errors
- OpenAPI validation passes
- DB migrations succeed
- Tests pass

---

## Risk Assessment

| Risk | Likelihood | Mitigation |
|---|---|---|
| Breaking existing builds | Medium (if path choice is wrong) | Validate locally before push; test on feature branch |
| Forgotten references to old path | Low | `grep -r` search for `docs/specs/specs` or old paths |
| Workflow file syntax error | Low | Visual inspection + test run |
| DB migration failures unrelated to paths | Very low | DB setup is unchanged; only paths fixed |

---

## Rollback Plan

If implementation fails:
1. Revert: `git reset --hard origin/agents/plataforma-mejora-y-auditoria`
2. Identify specific failure in GitHub Actions logs
3. Fix and retry
4. (Spec file moves are easy to reverse; just move back if wrong)

---

## Acceptance Criteria Met By This Design

✅ Removes all ghost directory references  
✅ Establishes single canonical OpenAPI path  
✅ Aligns pnpm version  
✅ Clear rollback strategy  
✅ No changes to workflow logic (only paths)  
✅ Testable before merge
