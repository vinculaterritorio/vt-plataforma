# 📋 Deployment Journal — VinculaTerritorio to Vercel (Sept 7, 2026)

## Timeline

| # | Time | Strategy | Result | Fix |
|---|------|----------|--------|-----|
| 1 | 15:10 | CLI `vercel deploy --prod --scope c4-all` | ❌ "No Next.js detected" | Need pnpm config |
| 2 | 15:20 | Retry with `--scope` | ❌ Same error | Root dir detection broken |
| 3 | 15:35 | Root `vercel.json` build config | ❌ Still no detection | Dashboard overrides |
| 4 | 15:50 | Link from `apps/web` | ❌ npm install error | npm vs pnpm mismatch |
| 5 | 16:05 | `apps/web` + local `vercel.json` | ❌ No Next.js (256 files only) | Monorepo not downloaded |
| 6 | 16:20 | Unlink/relink root + full config | ❌ pnpm OK but no detection | Framework detection phase issue |
| **7** | **16:35** | **Add Next.js to root devDependencies** | ⏳ **IN PROGRESS** | **Framework detection will find it** |

## Key Learnings

### What Failed
- ❌ Dashboard config doesn't auto-apply vercel.json settings
- ❌ Subdirectory links don't pull parent lockfiles
- ❌ Framework detection runs BEFORE buildCommand execution
- ❌ `vercel.json` buildCommand can't fix framework detection issues

### What Worked
- ✅ Full monorepo download (738 files with pnpm-lock.yaml)
- ✅ pnpm install --recursive resolved all 829 workspace packages
- ✅ Vercel CLI authentication with OIDC token
- ✅ Turbo + TypeScript compilation locally

### Solution
Add Next.js as devDependency to root `package.json` so Vercel's framework detector finds it during pre-build phase, then buildCommand runs from `apps/web`.

---

## Files Modified for Deployment

```
vercel.json (root)        — pnpm install + buildCommand to apps/web
package.json (root)       — Added next@16.3.4 devDependency
vercel.json (apps/web)    — Fallback pnpm config (for direct deploy)
.vercelignore (root)      — Exclude docs/specs, keep pnpm-lock.yaml
DEPLOYMENT_CHECKLIST.md   — Post-deploy steps
DEPLOYMENT_STATUS_FINAL.md — Strategy doc
```

---

## Environment & Context

**Monorepo Structure:**
```
vinculaterritorio-repo/
  ├── apps/
  │   ├── web/              ← Next.js 16.3.4 (frontend)
  │   └── api/              ← NestJS (backend)
  ├── packages/
  │   ├── ui/               ← Design system components
  │   └── auth/             ← Auth logic
  ├── package.json          ← Root workspace
  ├── pnpm-lock.yaml        ← Monorepo lockfile
  └── vercel.json           ← Deployment config
```

**Deployment Target:**
- **Platform:** Vercel (full-stack Next.js + API routes)
- **Database:** Supabase (PostgreSQL + Row Level Security)
- **Auth:** Google OAuth2 PKCE + HttpOnly cookies
- **Region:** Washington DC (iad1)

---

## Next Steps (Upon Success)

1. **Obtain Deployment URL** from `Production:` line in output
2. **Configure Vercel Environment Variables:**
   - `APP_BASE_URL` = deployment URL
   - `OIDC_REDIRECT_URI` = `{URL}/api/v1/auth/callback`
3. **Redeploy** to activate new env vars
4. **Test:**
   - Frontend load: GET /
   - OAuth flow: Click login → Google → callback
   - API health: GET /api/v1/health
   - Session DB: GET /api/v1/session (401 expected)
5. **Rotate Secrets** (24h deadline):
   - Supabase: Reset database password + regenerate API keys
   - Google: Delete old OAuth2, create new credentials
   - Vercel: Regenerate OIDC token

---

## Credential Rotation Checklist

🚨 **CRITICAL:** All credentials below were exposed in transcript during deployment process.

- [ ] VERCEL_OIDC_TOKEN → Regenerate in Vercel dashboard
- [ ] NEXT_PUBLIC_SUPABASE_ANON_KEY → Regenerate in Supabase
- [ ] SUPABASE_SERVICE_ROLE_KEY → Regenerate in Supabase
- [ ] DATABASE_URL (POSTGRES_PASSWORD) → Reset in Supabase
- [ ] GOOGLE CLIENT_SECRET → Create new OAuth2 in Google Cloud
- [ ] AUTH0_CLIENT_SECRET → Regenerate (if using)
- [ ] GEMINI_API_KEY → Rotate if used in production

**Deadline:** 24 hours after deployment goes live.

---

**Status:** Awaiting Deploy #7 outcome (~5-10 min). Will update upon completion.
