# Validation Checklist

**Before implementing:** Confirm OpenAPI spec location decision  
**After implementing:** Run all checks before merge

## Pre-Implementation Decision

- [ ] **Decision made:** OpenAPI spec lives in `./specs/` (recommended) OR stays in `./docs/specs/specs/` (current)
  - Choice: _________________________________________

## Implementation Tasks

- [ ] Remove `working-directory: vinculaterritorio-repo` from `dast.yml` (4 occurrences: lines 42, 46, 53, 57)
- [ ] Remove `vinculaterritorio-repo/` prefix from `security-tests.yml` (4 paths: lines 36, 37, 38, 41)
- [ ] Update `swagger-validate.yml` path to match canonical OpenAPI location
- [ ] Update `ci.yml` path to match canonical OpenAPI location
- [ ] Change `dast.yml` pnpm version from `8` to `9`
- [ ] Verify no other workflows reference `vinculaterritorio-repo/`: `grep -r "vinculaterritorio-repo" .github/workflows`

## Automated Verification (After Push)

Run these on feature branch push:

```bash
# 1. No ghost directory in any workflow
grep -r "working-directory: vinculaterritorio-repo" .github/workflows && echo "FAIL: Ghost dir still present" || echo "PASS: No ghost dirs"

# 2. No ghost prefix in SQL paths
grep -r "vinculaterritorio-repo/" .github/workflows && echo "FAIL: Ghost prefix still present" || echo "PASS: No ghost prefixes"

# 3. OpenAPI spec path is consistent
SPEC_PATH=$(grep -oP './[^"]*openapi\.yaml' .github/workflows/*.yml | cut -d: -f2 | sort | uniq)
if [ $(echo "$SPEC_PATH" | wc -l) -eq 1 ]; then
  echo "PASS: Consistent spec path: $SPEC_PATH"
else
  echo "FAIL: Multiple spec paths detected: $SPEC_PATH"
fi

# 4. Spec file exists at canonical location
if [ -f "$SPEC_PATH" ]; then
  echo "PASS: Spec file exists at $SPEC_PATH"
else
  echo "FAIL: Spec file NOT found at $SPEC_PATH"
fi
```

## CI Verification (GitHub Actions)

After merge to `agents/plataforma-mejora-y-auditoria`:
- [ ] All 7 workflows pass on next push
- [ ] No "file not found" errors in logs
- [ ] Database migrations run successfully (security-tests.yml)
- [ ] OpenAPI validation succeeds (swagger-validate.yml)

## Sign-off

- [ ] All acceptance criteria met
- [ ] No regressions in existing workflows
- [ ] Team confirms CI/CD fully operational
