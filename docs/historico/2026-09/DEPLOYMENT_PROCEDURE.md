# Deployment Procedure — Vercel (Full Stack) + Supabase (2026-09-07)

**Objetivo:** Deploy VERCEL (frontend + backend NestJS) + SUPABASE (base de datos).

---

## 🎯 PASO 1: Vercel (Frontend + Backend)

### 1.1 Conectar repositorio
1. Ir a https://vercel.com/dashboard
2. Click **"Add New..."** → **"Project"**
3. Seleccionar repositorio GitHub (conectar si es necesario)
4. Seleccionar rama **`main`**
5. Framework Preset: **Next.js**
6. Root Directory: **apps/web** (para frontend)
7. Click **"Import"**

### 1.2 Configurar Environment Variables
Vercel → **Settings** → **Environment Variables**

Agregar UNA POR UNA (valores de tu `.env` local):

```
# Frontend (Next.js)
NEXT_PUBLIC_SUPABASE_URL="https://xqhynzwcbzbzjwbokkym.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="eyJhbGciOiJIUzI1NiI..."  # Copiar exacto de .env

# Backend (NestJS API routes / serverless functions)
SUPABASE_SERVICE_ROLE_KEY="eyJhbGciOiJIUzI1NiI..."      # Copiar exacto de .env
SUPABASE_JWT_SECRET="W0nV70c2uteYoqe25eZs2wQjThnVyj0oCrAlShYcyQgzqw/NUkmZ0yBpajD70MbgFHSh5qJ7B3svqo4P3KWRpw=="
DATABASE_URL="postgres://postgres.xqhynzwcbzbzjwbokkym:NGFSXOlpjc4kPjUD@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true"

# Auth (Google OAuth)
AUTH0_DOMAIN="https://accounts.google.com"
AUTH0_CLIENT_ID="1000810742199-k0e80vkoeb9ior22o5snt4d5li68i428.apps.googleusercontent.com"
AUTH0_CLIENT_SECRET="«REVOCADO-Y-PENDIENTE-DE-ROTAR»  # el valor real estuvo aquí hasta el 09-09-2026; ver docs/operaciones/SECRETO-FILTRADO.md"
APP_BASE_URL="https://your-app.vercel.app"  # Se generará después del deploy
OIDC_REDIRECT_URI="https://your-app.vercel.app/api/v1/auth/callback"

# Gemini IA (opcional)
GEMINI_API_KEY="«REVOCADA-Y-PENDIENTE-DE-ROTAR — el valor real estuvo aquí hasta el 13-09-2026; ver docs/operaciones/SECRETO-FILTRADO.md»"
GEMINI_MODEL="gemini-2.5-flash"
VT_AI_PROVIDER="gemini"

# Server
NODE_ENV="production"
```

**Scope:** Seleccionar **Production** + **Preview** para todas

**Click "Save"**

### 1.3 Deploy
1. Vercel desplegará automáticamente
2. Esperar ~5-10 min (build Next.js + API routes)
3. Verificar: Dashboard → **Deployments** (debe estar verde ✅)
4. Copiar URL (ej: `https://vt-web-abc123.vercel.app`)

### 1.4 Actualizar OIDC_REDIRECT_URI
Una vez tengas la URL de Vercel:
1. Vuelve a **Settings** → **Environment Variables**
2. Edita:
   - `APP_BASE_URL` = tu URL de Vercel
   - `OIDC_REDIRECT_URI` = `{APP_BASE_URL}/api/v1/auth/callback`
3. **Redeploy** (Deployments → último deployment → redeploy)

---

## 🎯 PASO 2: Supabase (Base de datos)

**Ya está configurada.** Vercel se conecta directamente a Supabase usando `DATABASE_URL`.

### 2.1 Verificar conexión
1. Ir a https://app.supabase.com → Tu proyecto
2. SQL Editor → **New Query**
3. Pegar:
```sql
SELECT COUNT(*) FROM organization;
```
4. Click **"Run"** — debe retornar 0 (vacío, porque es BD nueva)

### 2.2 Aplicar migraciones (si es necesario)
Si necesitas crear tablas:
```bash
# Local (desde vinculaterritorio-repo/)
pnpm run db:migrate

# O manualmente en Supabase SQL Editor copiar contenido de:
# db/migrations/0001_*.sql, 0002_*.sql, etc.
```

---

## ✅ VALIDACIONES POST-DEPLOY

### Test 1: Frontend carga
```bash
curl https://your-app.vercel.app
# Debe responder 200 HTML
```

### Test 2: API backend responde
```bash
curl https://your-app.vercel.app/api/v1/health
# Debe responder 200 JSON (o 404 si route no existe)
```

### Test 3: Auth fluye (manual)
1. Abrir https://your-app.vercel.app
2. Click "Ingresar con Google"
3. Debe redirigir a `accounts.google.com`
4. Ingresa credentials Google
5. Debe volver a tu app con sesión

### Test 4: Base de datos conecta
```bash
curl -X GET https://your-app.vercel.app/api/v1/session \
  -H "Cookie: vt_sid=fake"
# Debe responder 401 (sin sesión válida) — significa BD está OK
```

---

## 🚨 TROUBLESHOOTING

| Problema | Solución |
|---|---|
| **Build falla en Vercel** | Ver Vercel Logs → Build step → Search "error" → Fix localmente + push |
| **API 404** | Verificar que rutas existen en `apps/api/src/controllers/` |
| **Auth error 503** | Verificar ALL 4 AUTH0_* variables en Vercel Environment Variables |
| **DB timeout** | Verificar `DATABASE_URL` en Vercel (user/pass correcto, red conecta) |
| **CORS error en navegador** | Verificar `APP_BASE_URL` matchea Vercel URL exactamente |

---

## 📝 CHECKLIST FINAL

- [ ] Vercel project creado + rama main conectada
- [ ] 10 Environment variables en Vercel (copiar de `.env` exacto)
- [ ] Build completó exitosamente
- [ ] URL de Vercel obtenida (ej: `https://vt-web-abc123.vercel.app`)
- [ ] OIDC_REDIRECT_URI actualizado con URL Vercel
- [ ] Redeploy ejecutado
- [ ] Frontend carga en navegador ✅
- [ ] Google login fluye end-to-end ✅
- [ ] API `/api/v1/health` responde ✅
- [ ] Base de datos conecta (sin errors 5xx) ✅

---

## 🔄 DESPUÉS DE GO LIVE

1. **Rotación de secretos** (URGENTE — están comprometidos en transcript)
   - Supabase: Settings → Database → **Reset Password**
   - Supabase: API → **Regenerate** anon_key + service_role_key
   - Google: Console → OAuth2 → **Create New** credentials
   - Vercel: Regenerate OIDC token

2. **Monitoreo**
   - Vercel: Observability → Function calls, errors
   - Supabase: Logs → Queries, auth attempts

3. **Futuros deploys**
   - Push a `main` → Vercel redeploy automático
   - Sin manual steps

---

**Duración estimada:** 10-15 minutos  
**Soporte:** Vercel docs (https://vercel.com/docs), Supabase docs (https://supabase.com/docs)
