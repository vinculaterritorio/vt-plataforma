# Gestión de secretos — Deployment VS-01

⚠️ **NUNCA commitear secretos a git. NUNCA pasarlos en Slack/email. NUNCA almacenarlos en archivos locales sin .gitignore.**

---

## 🔐 Secretos requeridos por entorno

### Vercel (Frontend Next.js :3000)

| Variable | Tipo | Origen | Scope |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | string | Supabase Dashboard | Public (navegador) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | JWT | Supabase Dashboard | Public (navegador) |
| `SUPABASE_URL` | string | Supabase Dashboard | Server (API routes) |
| `SUPABASE_SERVICE_ROLE_KEY` | JWT | Supabase Dashboard | Server (API routes) |

**Instalación en Vercel:**
1. Ir a `vercel.com` → Proyecto `web`
2. Settings → Environment Variables
3. Agregar cada variable con scope `Production` / `Preview` / `Development` (según necesidad)
4. Redeploy

### Railway (Backend NestJS :3001)

| Variable | Tipo | Origen | Scope |
|---|---|---|---|
| `DATABASE_URL` | PostgreSQL URI | Supabase o Railway Postgres | Pooler (PgBouncer) |
| `DATABASE_URL_NON_POOLING` | PostgreSQL URI | Supabase o Railway Postgres | Direct (migrations) |
| `NODE_ENV` | enum | Admin | `production` / `staging` / `development` |
| `API_PORT` | number | Admin | Default `3001` |
| `GOOGLE_CLIENT_ID` | string | Google Cloud Console | OAuth2 discovery |
| `GOOGLE_CLIENT_SECRET` | string | Google Cloud Console | Server-side only |
| `JWT_SECRET` | base64 | Generate (openssl) | RS256 signing |

**Instalación en Railway:**
1. Ir a `railway.app` → Proyecto
2. Variables → Add Variable
3. Agregar cada variable (Railway los inyecta en runtime)
4. Redeploy

### Local Development (archivo `.env.local`)

**Template `.env.local` (NUNCA commitear):**

```bash
# Supabase local o remoto dev
SUPABASE_URL="https://xqhynzwcbzbzjwbokkym.supabase.co"
SUPABASE_ANON_KEY="eyJhbGciOiJIUzI1NiI..."  # Desde Supabase Dashboard
SUPABASE_SERVICE_ROLE_KEY="eyJhbGciOiJIUzI1NiI..."

# PostgreSQL (local Docker o Supabase)
DATABASE_URL="postgres://user:pass@localhost:5432/vt_dev"

# Google OAuth (local, para mock use VT_OIDC_MOCK=1)
GOOGLE_CLIENT_ID="...apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="..."

# Gemini (opcional, falta GEMINI_API_KEY para GD-1b vivo)
# GEMINI_API_KEY="..."

# Development flags
NODE_ENV="development"
VT_OIDC_MOCK=1  # Usa mock Google, no real
```

**.gitignore (asegurar estas líneas):**

```
.env.local
.env.*.local
.env.development.local
.env.test.local
.env.production.local
.next
dist
node_modules
```

---

## 🔄 Rotación de secretos (POST-COMPROMISO)

**Si un secreto se expone (pasado en chat, logs, git history):**

### Supabase
1. Ir a `supabase.com` → Dashboard → Settings → API
2. Click "Regenerate" junto a `anon_public_key` y `service_role_key`
3. Copiar nuevas claves a Vercel + Railway environment
4. Redeploy Vercel y Railway

### Google OAuth
1. Ir a Google Cloud Console → Credentials
2. Click OAuth 2.0 Client → Delete viejo
3. Create New → Web application
4. Copiar CLIENT_ID y CLIENT_SECRET a Railway
5. Redeploy

### PostgreSQL (Supabase)
1. Ir a `supabase.com` → Settings → Database
2. Click "Reset database password"
3. Copiar nuevo password a `DATABASE_URL` en Vercel/Railway
4. Redeploy

---

## ✅ Verificación post-deploy

```bash
# 1. Vercel (verificar vars inyectadas)
curl https://your-vercel-app.vercel.app/api/health
# Debe responder 200 sin exponer secretos

# 2. Railway (verificar vars inyectadas)
curl https://your-railway-api.railway.app/health
# Debe responder 200

# 3. Validar conexión Supabase
pnpm run test:db  # Prueba SELECT COUNT(*) FROM person
# Debe pasar si DATABASE_URL es correcto
```

---

## 🚫 Antipatrones

| ❌ NO | ✅ SÍ |
|---|---|
| Commitear `.env` a git | Agregar `.env.local` a `.gitignore` |
| Pasar secretos en Slack/email | Usar Vercel/Railway dashboards |
| Hardcodear API keys en código | Inyectar via environment variables |
| Usar mismo secret dev+prod | Diferentes claves por entorno |
| Secretos en `public/` directorio | Solo keys públicas en `NEXT_PUBLIC_*` |

---

## 📞 Soporte

**Si necesitas regenerar secretos:**
1. Comunicar al equipo (puede romper integraciones)
2. Usar Vercel/Railway dashboards (nunca manual)
3. Usar AWS Secrets Manager o similar para prod (futuro)

---

**Última actualización:** 2026-09-07 (template sin valores)
