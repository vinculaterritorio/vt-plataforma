# Diagnóstico de Fallos de Deployment (2026-09-23)

## Estado Actual

**Verificación Local**: ✅ PASS (pnpm verify:quick)
- Lint: OK
- Tipos: OK
- Tokens CSS: OK
- Tests (web/ui): OK

**Commits en Main**: 5 últimos
- e051410: L-135 Checkpoint
- 405581c: L-134 Autonomous loop
- ba9dd04: Deployment checklist
- 38dfe9c: #133 Reconciliation
- d33d31e: #131-132 BI/M10 verification

## Posibles Causas de Fallo

### 1. **Vercel (Frontend Deployment)**
   - Build task timeout
   - TypeScript errors en build (distinto del local)
   - Next.js build issues
   - Env variables missing in Vercel
   
   **Acción**: Revisar logs en dashboard Vercel

### 2. **Railway (API Deployment)**
   - Migration failures (0066-0067 no aplicadas)
   - Docker build issues
   - Service startup errors
   - Database connection failures
   
   **Acción**: Revisar logs via `railway logs --service vinculaterritorio-api`

### 3. **Post-Deploy Verification**
   - vigilar-produccion.mjs timeout
   - Health check failing
   - Commit mismatch (VT_COMMIT vs actual)
   
   **Acción**: Run `pnpm vigilar` manually

## Required Information

Para diagnosticar, necesitamos:

```bash
# 1. Vercel build logs (últimos 24h)
vercel logs --follow=false

# 2. Railway API logs (últimos 100 líneas)
railway logs --service vinculaterritorio-api -n 100

# 3. Railway deployment status
railway deployment list --service vinculaterritorio-api --json

# 4. Manual health check
curl -i https://plataforma.vinculaterritorio.cl/api/v1/session

# 5. Check commit in prod
curl https://plataforma.vinculaterritorio.cl/api/v1/health
```

## Status

🔴 **DEPLOY BLOCKED** — Awaiting error logs from Vercel/Railway

---

**Next Steps**:
1. Provide Vercel build error logs
2. Provide Railway deployment logs  
3. Run health checks manually
4. Apply fix based on root cause
5. Re-deploy with `bash scripts/desplegar-api.sh`
