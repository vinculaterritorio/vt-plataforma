# BI/M10 Production Deployment Checklist

**Date**: 2026-09-23  
**Status**: ✅ READY FOR DEPLOYMENT  

## Pre-flight Verification

- [x] `pnpm verify:quick` → EXIT 0 (lint, types, tokens, tests)
- [x] `pnpm verify` → EXIT 0 (full: + API tests, SQL, builds, contract)
- [x] BI/M10 migrations integrated to main (0066_metrics_fact, 0067_metric_aggregates)
- [x] API endpoints (GET/POST /metrics) with AuthGuard + RLS
- [x] Dashboard component (MetricsDashboard) responsive
- [x] E2E tests declared (25 Playwright cases in metrics.spec.ts)
- [x] #27 Reconciliation complete (67 migrations verified)

## Production State

**Current**: 61 migrations applied (audited 23-09-2026)  
**Deploy Target**: 67 migrations (adds 0066-0067)  
**Database Backup**: Required before deploy  

## Deployment Steps (in order)

### Step 1: Backup Production Database
```bash
ssh vt-pg 'pg_dump -Fc "${DATABASE_URL%/*}/vt" > /tmp/vt-pre-bi-m10.dump'
```

### Step 2: Apply Migrations (0066, 0067) to Production Database
```bash
ssh vt-pg "psql \"${DATABASE_URL%/*}/vt\" -f db/migrations/0066_metrics_fact.sql"
ssh vt-pg "psql \"${DATABASE_URL%/*}/vt\" -f db/migrations/0067_metric_aggregates.sql"
```

### Step 3: Deploy API to Railway
```bash
bash scripts/desplegar-api.sh
# Verifies:
#   - Commits on main branch
#   - Sets VT_COMMIT in Railway service
#   - Pushes to Railway
```

### Step 4: Verify Deployment
```bash
pnpm vigilar
# Checks:
#   - Homepage loads (Vercel)
#   - API responds (/api/v1/session → 401, sign of working proxy)
#   - Commit in API log matches main HEAD
#   - All 4 health checks pass
```

### Step 5: Test BI/M10 in Production

**GET /api/v1/metrics** (authenticated user):
```bash
curl -H "Cookie: vt_sid=<session>" http://plataforma.vinculaterritorio.cl/api/v1/metrics
# Expected: { organizationId, total_needs, total_challenges, total_users, avg_resolution_time, last_updated }
```

**POST /api/v1/metrics** (with test data):
```bash
curl -X POST \
  -H "Content-Type: application/json" \
  -H "Cookie: vt_sid=<session>" \
  -d '{"metric_key":"test","metric_value":100,"measurement_date":"2026-09-23"}' \
  http://plataforma.vinculaterritorio.cl/api/v1/metrics
```

## Rollback Plan

If deployment fails:
1. Revert API to previous Railway snapshot (via Railway dashboard)
2. Roll back database migrations:
   ```bash
   ssh vt-pg "psql \"${DATABASE_URL%/*}/vt\" -c 'DROP TABLE IF EXISTS metrics_fact, metric_aggregates CASCADE;'"
   ```
3. Restore from backup if needed

## Approval & Authorization

⏳ **Awaiting user authorization to deploy to production**

Once approved, run in order:
```bash
# 1. Backup
ssh vt-pg 'pg_dump -Fc "${DATABASE_URL%/*}/vt" > /tmp/vt-pre-bi-m10.dump'

# 2. Migrations (if using manual path; desplegar-api.sh includes setup)
ssh vt-pg "psql \"${DATABASE_URL%/*}/vt\" -f db/migrations/0066_metrics_fact.sql"
ssh vt-pg "psql \"${DATABASE_URL%/*}/vt\" -f db/migrations/0067_metric_aggregates.sql"

# 3. Deploy
bash scripts/desplegar-api.sh

# 4. Verify
pnpm vigilar
```

---

**Next Steps After Deployment**:
1. Monitor production for 24h (check /api/v1/metrics health)
2. Integrate BI/M10 dashboard into web shell (/metrics route)
3. Run full E2E suite against production
4. Close out BI/M10 roadmap documentation
