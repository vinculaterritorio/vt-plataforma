# 🚀 POST-DEPLOYMENT INSTRUCTIONS — VinculaTerritorio Live

**Deployment successful at:** 2026-09-07 ~17:00 UTC  
**Production URL:** https://vinculaterritorio-repo-p2v8e3lh9-c4-all.vercel.app  
**Alias URL:** https://vinculaterritorio-repo-nine.vercel.app  

---

## ⚡ IMMEDIATE ACTIONS (Next 30 minutes)

### 1. Configure Vercel Environment Variables

**URL:** https://vercel.com/c4-all/vinculaterritorio-repo/settings/environment-variables

**Variables to add/update:**

| Variable | Value | Scope |
|----------|-------|-------|
| `APP_BASE_URL` | `https://vinculaterritorio-repo-p2v8e3lh9-c4-all.vercel.app` | Production + Preview |
| `OIDC_REDIRECT_URI` | `https://vinculaterritorio-repo-p2v8e3lh9-c4-all.vercel.app/api/v1/auth/callback` | Production + Preview |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://xqhynzwcbzbzjwbokkym.supabase.co` | Production + Preview |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | *(from .env)* | Production + Preview |
| `SUPABASE_SERVICE_ROLE_KEY` | *(from .env)* | Production only |
| `DATABASE_URL` | *(from .env)* | Production only |
| `SUPABASE_JWT_SECRET` | *(from .env)* | Production only |
| `AUTH0_DOMAIN` | `https://accounts.google.com` | Production + Preview |
| `AUTH0_CLIENT_ID` | *(from .env)* | Production + Preview |
| `AUTH0_CLIENT_SECRET` | *(from .env)* | Production only |
| `GEMINI_API_KEY` | *(from .env, optional)* | Production + Preview |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Production + Preview |
| `VT_AI_PROVIDER` | `gemini` | Production + Preview |
| `NODE_ENV` | `production` | Production + Preview |

**Steps:**
1. Go to Settings → Environment Variables
2. Add each variable above (click "Add" for each)
3. Ensure scope is set correctly (Production vs Preview)
4. Click "Save"

### 2. Redeploy to Apply Environment Variables

**Option A (Recommended - via dashboard):**
1. Go to Deployments
2. Find latest deployment (should be the successful one)
3. Click "..." menu → "Redeploy"
4. Wait ~2-3 min for redeploy to complete

**Option B (via CLI):**
```bash
vercel deploy --prod
```

---

## ✅ VALIDATION TESTS (After redeploy)

### Test 1: Frontend Loads
```bash
curl -I https://vinculaterritorio-repo-p2v8e3lh9-c4-all.vercel.app
# Expected: 200 OK
```

### Test 2: API Health Endpoint
```bash
curl https://vinculaterritorio-repo-p2v8e3lh9-c4-all.vercel.app/api/v1/health
# Expected: 200 or 404 (depending on if endpoint exists)
```

### Test 3: Database Connection
```bash
curl -X GET https://vinculaterritorio-repo-p2v8e3lh9-c4-all.vercel.app/api/v1/session \
  -H "Cookie: vt_sid=invalid-uuid"
# Expected: 401 Unauthorized (BD conecta, sesión inválida)
```

### Test 4: OAuth2 Flow (Manual)
1. Open https://vinculaterritorio-repo-p2v8e3lh9-c4-all.vercel.app in browser
2. Click "Ingresar con Google" (or login button)
3. Should redirect to Google login
4. After authentication, should return to app with session
5. Should be able to navigate to /needs, /admin/dashboard, etc.

---

## 🚨 CRITICAL: Secret Rotation (24-hour deadline)

**⚠️ ALL CREDENTIALS BELOW WERE EXPOSED DURING DEPLOYMENT PROCESS**

### Supabase Credentials Rotation
1. **Reset Database Password:**
   - Go to https://app.supabase.com → Your Project
   - Settings → Database → "Reset password"
   - Copy new password
   - Update `DATABASE_URL` in Vercel (new password)

2. **Regenerate API Keys:**
   - Go to Settings → API
   - Copy new `anon_key` → update `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - Copy new `service_role_key` → update `SUPABASE_SERVICE_ROLE_KEY`
   - Update JWT secret if changed

### Google OAuth2 Credentials Rotation
1. Go to https://console.cloud.google.com → Your Project
2. APIs & Services → Credentials
3. Click on your OAuth2 application → Delete
4. Create New OAuth2 Credentials:
   - Application type: Web application
   - Name: VinculaTerritorio Production
   - Authorized redirect URIs: `https://vinculaterritorio-repo-p2v8e3lh9-c4-all.vercel.app/api/v1/auth/callback`
5. Copy new Client ID + Secret
6. Update `AUTH0_CLIENT_ID` + `AUTH0_CLIENT_SECRET` in Vercel

### Vercel OIDC Token Rotation
1. Go to https://vercel.com → Account Settings → Personal Tokens
2. Find and delete current `VERCEL_OIDC_TOKEN`
3. Create New → Copy to local `.env` (local development only)
4. Never commit `.env` or credentials to git

---

## 📊 Post-Deployment Monitoring

### Vercel Dashboard
- **URL:** https://vercel.com/c4-all/vinculaterritorio-repo
- Watch: Deployments (auto-redeploy on main push), Build logs, Function calls

### Supabase Logs
- **URL:** https://app.supabase.com → Logs
- Watch: Database queries, Auth attempts, RLS policy violations

### Google Cloud Logs
- **URL:** https://console.cloud.google.com → Logs
- Watch: OAuth2 token exchanges, authentication failures

---

## 🔄 Future Deployments

**Automatic redeploy on push to main:**
1. Any push to `main` branch automatically triggers Vercel build
2. Monitor at: Vercel Dashboard → Deployments
3. Expected build time: ~30-45s

**Manual redeploy (if needed):**
```bash
# From repo root:
cd F:\Code\VT\vinculaterritorio-repo
export VERCEL_OIDC_TOKEN="..." # Set your token
vercel deploy --prod
```

---

## 📝 Rollback Plan (if deployment breaks)

**Option 1: Previous deployment**
- Vercel Dashboard → Deployments
- Click on previous successful deployment → "Promote to production"

**Option 2: Revert code and redeploy**
- Git: `git revert <failing-commit>`
- Push to main
- Vercel auto-redeploys

---

## ✅ COMPLETION CHECKLIST

- [ ] Env vars configured in Vercel (13 variables)
- [ ] Redeploy completed successfully
- [ ] Frontend loads (GET / → 200)
- [ ] API responds (GET /api/v1/health)
- [ ] Database connects (Session check → 401)
- [ ] OAuth2 flow works (Login → Google → App)
- [ ] Secrets rotated (Supabase, Google, Vercel)
- [ ] Monitoring set up (Vercel, Supabase, GCP logs)

---

**Timeline:** ~30 min to complete all post-deployment steps.  
**Support:** If stuck, refer to DEPLOYMENT_JOURNAL.md for troubleshooting.

**Status:** ✅ DEPLOYMENT LIVE + READY FOR CONFIGURATION
