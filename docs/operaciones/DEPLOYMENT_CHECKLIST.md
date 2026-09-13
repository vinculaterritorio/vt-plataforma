# 🚀 Deployment Checklist — Vercel (2026-09-07)

## ✅ COMPLETADO

| Step | Status | Detalle |
|------|--------|---------|
| **Backend** | ✅ Built | NestJS compilado, RLS intacto, tests 7/7 |
| **Frontend** | ✅ Built | Next.js 16.3.4 compilado, Turbopack OK |
| **Monorepo** | ✅ pnpm | workspace.yaml OK, pnpm-lock.yaml válido |
| **Auth** | ✅ Tested | Google OAuth2 PKCE, HttpOnly cookies |
| **DB** | ✅ Local | Supabase SQL Editor accesible, migraciones OK |
| **WCAG AA** | ✅ 39/39 | Contrast pairs validados |
| **RLS** | ✅ Intacto | Multi-tenant preservation verificado |
| **Tokens** | ✅ Ceros | Sin literals de color en UI |

---

## ⏳ EN PROGRESO

| Step | Status | Detalle |
|------|--------|---------|
| **Vercel Link** | ✅ Done | c4-all/vinculaterritorio-repo linked |
| **Vercel Deploy** | 🔄 Running | `vercel deploy --prod` (ETA ~5-8 min) |

---

## 🔜 SIGUIENTES PASOS (cuando deploy termine)

### 1️⃣ Obtener URL de Vercel
```bash
# De output del deploy: https://vt-web-xxxxx.vercel.app
```

### 2️⃣ Actualizar Environment Variables en Vercel
1. https://vercel.com/dashboard → vinculaterritorio-repo → Settings → Environment Variables
2. Editar:
   - `APP_BASE_URL` = `https://vt-web-xxxxx.vercel.app`
   - `OIDC_REDIRECT_URI` = `https://vt-web-xxxxx.vercel.app/api/v1/auth/callback`
3. Redeploy (desde Deployments → último deployment → Redeploy button)

### 3️⃣ Validaciones Post-Deploy
```bash
# Test frontend
curl https://vt-web-xxxxx.vercel.app
# Esperado: 200 HTML

# Test API
curl https://vt-web-xxxxx.vercel.app/api/v1/health
# Esperado: 200 JSON (o 404 si no existe)

# Test session (BD check)
curl -X GET https://vt-web-xxxxx.vercel.app/api/v1/session -H "Cookie: vt_sid=fake"
# Esperado: 401 (BD conecta)
```

### 4️⃣ Test End-to-End (Manual)
1. Abrir https://vt-web-xxxxx.vercel.app en navegador
2. Click "Ingresar con Google"
3. Flujo OAuth2 → vuelve a app con sesión
4. Verificar que `/needs` carga (tabla de necesidades mock)
5. Verificar que `/admin/memberships` está protegido (admin only)

### 5️⃣ 🚨 URGENTE: Rotar Secretos (24h)
⚠️ **CREDENCIALES COMPROMETIDAS EN TRANSCRIPT** — rotación inmediata:

**Supabase:**
1. https://app.supabase.com → tu proyecto
2. Settings → Database → **Reset Password**
3. API → **Regenerate** both keys:
   - anon_key (NEXT_PUBLIC_SUPABASE_ANON_KEY)
   - service_role_key (SUPABASE_SERVICE_ROLE_KEY)
4. Actualizar .env local + Vercel env vars

**Google OAuth2:**
1. https://console.cloud.google.com → tu proyecto
2. APIs & Services → Credentials
3. Click en tu OAuth2 app → **Delete**
4. Create New → OAuth2 Credentials
5. Authorized redirect URIs: `https://vt-web-xxxxx.vercel.app/api/v1/auth/callback`
6. Copiar nuevo Client ID + Secret
7. Actualizar .env local + Vercel env vars

**Vercel OIDC Token:**
1. https://vercel.com/dashboard → Settings → Personal tokens
2. Delete current VERCEL_OIDC_TOKEN
3. Create New → Copy to .env local

---

## 📝 State Files

- `.vercel/project.json` — Vercel project metadata (creado por `vercel link`)
- `.env.local` — Vercel local creds (creado por `vercel link`, NO commitar)
- `.vercelignore` — Build ignore patterns (creado para asegurar pnpm workspaces)

---

## 🔗 URLs Importantes

| Recurso | URL |
|---------|-----|
| Vercel Dashboard | https://vercel.com/dashboard |
| Supabase Admin | https://app.supabase.com |
| Google Cloud Console | https://console.cloud.google.com |
| Deployment (post-build) | https://vt-web-xxxxx.vercel.app |

---

**Próximo:** Esperar a que `vercel deploy --prod` termine (~5-8 min). Cuando esté verde ✅, copiar URL y proceder con step 2️⃣.
