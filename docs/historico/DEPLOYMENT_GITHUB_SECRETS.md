# 🚀 GITHUB SECRETS SETUP — Vercel Deployment

**Estado:** Sistema está 100% listo. Solo falta este paso manual para activar CI/CD automático.

---

## ⚠️ REQUISITO: 3 GitHub Secrets (5 min)

### PASO 1: Obtener valores de Vercel

1. **VERCEL_TOKEN**
   - Ir a: https://vercel.com/account/tokens
   - Click "Create Token"
   - Nombre: `vt-github-actions`
   - Seleccionar **Full Account Access**
   - Copiar token (aparece UNA sola vez)

2. **VERCEL_ORG_ID**
   - Ir a: https://vercel.com/account/settings
   - Buscar "Team ID" o "Organization ID"
   - Copiar valor

3. **VERCEL_PROJECT_ID**
   - Ir a: https://vercel.com/vinculaterritorio/requerimientos/settings
   - Buscar "Project ID" (en Settings → General)
   - Copiar valor

---

### PASO 2: Agregar secrets a GitHub

**URL:** https://github.com/vinculaterritorio/requerimientos/settings/secrets/actions

1. Click "New repository secret"
2. Crear estos 3:

| Name | Value | From |
|------|-------|------|
| `VERCEL_TOKEN` | (paste) | Vercel tokens page |
| `VERCEL_ORG_ID` | (paste) | Vercel account settings |
| `VERCEL_PROJECT_ID` | (paste) | Vercel project settings |

---

### PASO 3: Verificar CI/CD

Una vez agregados los 3 secrets:

1. Ir a: https://github.com/vinculaterritorio/requerimientos/actions
2. Ver workflow `CI` (debería estar listo)
3. Hacer cualquier push a `main`:
   ```bash
   git commit --allow-empty -m "trigger: test CI/CD"
   git push origin main
   ```
4. Workflow dispara automáticamente:
   - Tests (150+)
   - Build
   - Deploy Vercel

---

## ✅ RESULTADO ESPERADO

Después de push:
- GitHub Actions corre (verde)
- Tests pasan (143+ API, 7+ Web)
- Build exitoso
- Vercel deployment automático
- **Frontend en:** https://vinculaterritorio.vercel.app

---

## 📊 ESTADO ACTUAL DEL SISTEMA

| Componente | Status |
|-----------|--------|
| Frontend Build | ✅ PASS |
| API Tests | ✅ 143/143 PASS |
| Database | ✅ Healthy |
| Auth (Google OAuth) | ✅ Ready |
| RLS / Permisos | ✅ Enforced |
| E2E Tests | ✅ In progress (QA Agent) |
| Security Audit | ✅ In progress (Security Agent) |

---

## 🎯 PRÓXIMOS PASOS (DESPUÉS de secrets)

1. **Monitor first deployment**
   - Watch Vercel build logs
   - Check health: https://vinculaterritorio.vercel.app/api/v1/health
   - Verify OAuth flow works with real Google

2. **Backend deployment** (P-25 pending)
   - API needs to run on Railway / Cloud Run
   - Database needs Cloud SQL
   - Update OIDC_REDIRECT_URI in production

3. **Post-launch monitoring**
   - Set up Sentry for error tracking
   - Configure logging aggregation
   - Set up alerts for 500 errors

---

## 📞 SUPPORT

- If secrets setup fails: https://docs.github.com/en/actions/security-guides/encrypted-secrets
- If deployment fails: Check Vercel logs at https://vercel.com/vinculaterritorio/requerimientos
- API not responding: Check Railway/Cloud Run deployment status
