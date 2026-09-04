# 🚀 Setup Automatizado Producción - VinculaTerritorio

**Estado: Frontend en Vercel ✅ | Backend: POR CONFIGURAR ❌**

Este documento te guía para completar la infraestructura en ~2 horas.

---

## PASO 1: Crear Base de Datos (Neon) - 10 minutos

### 1.1 Crear proyecto en Neon
```bash
# Ir a https://console.neon.tech
# Signup con GitHub
# Crear proyecto: "VinculaTerritorio"
# Copiar DATABASE_URL:
export DATABASE_URL="postgresql://neon_user:password@ep-xxx.neon.tech/neon?sslmode=require"
```

### 1.2 Ejecutar migraciones
```bash
cd F:/Code/VT/vinculaterritorio-repo

# Verificar conexión
psql "$DATABASE_URL" -c "SELECT version();"

# Ejecutar migraciones en orden
psql "$DATABASE_URL" -f db/migrations/0001_identity_core.sql
psql "$DATABASE_URL" -f db/migrations/0002_need_challenge_audit.sql
psql "$DATABASE_URL" -f db/migrations/0003_roles_rls.sql

# Verificar RLS está FORCE
psql "$DATABASE_URL" -c "SELECT tablename FROM pg_tables WHERE tablename IN ('need', 'challenge', 'audit_event');"
```

### Script automatizado (ejecutar esto):
```bash
# Guardar en .env.production
cat > F:/Code/VT/.env.production <<'EOF'
NODE_ENV=production
DATABASE_URL=YOUR_NEON_URL_HERE
DATABASE_RUNTIME_ROLE=vt_app_runtime
PGSSLMODE=require
EOF

# Luego actualizar:
# 1. Copiar DATABASE_URL de Neon
# 2. Ejecutar migraciones
```

---

## PASO 2: Crear Backend (Railway) - 20 minutos

### 2.1 Crear proyecto en Railway
```bash
# Instalar CLI
npm install -g @railway/cli

# Login
railway login

# Crear proyecto
cd F:/Code/VT
railway init
# Seleccionar: Node.js

# Conectar repo
railway link
```

### 2.2 Agregar variables de entorno en Railway
```bash
# Railway Dashboard → Tu proyecto → Variables

# Copiar esto y agregar:
NODE_ENV=production
PORT=3000
API_ORIGIN=https://vinculaterritorio.cl
APP_BASE_URL=https://vinculaterritorio.cl

# Base de datos (de Neon)
DATABASE_URL=postgresql://...
DATABASE_RUNTIME_ROLE=vt_app_runtime
PGSSLMODE=require

# Auth (Google OAuth2 - ver PASO 3)
AUTH0_DOMAIN=https://accounts.google.com
AUTH0_CLIENT_ID=YOUR_GOOGLE_CLIENT_ID
AUTH0_CLIENT_SECRET=YOUR_GOOGLE_SECRET
AUTH0_GOOGLE_CONNECTION=google-oauth2
AUTH0_SCOPE=openid profile email
AUTH0_POST_LOGIN_PATH=/
OIDC_REDIRECT_URI=https://api.vinculaterritorio.cl/api/v1/auth/callback

# IA (opcional pero recomendado)
GEMINI_API_KEY=YOUR_GEMINI_KEY
GEMINI_MODEL=gemini-2.5-flash
VT_AI_PROVIDER=gemini

# Sesión
SESSION_IDLE_TTL_SECONDS=3600
SESSION_ABSOLUTE_TTL_SECONDS=43200
LOGIN_TRANSACTION_TTL_SECONDS=600
```

### 2.3 Deploy automático
```bash
# Railway auto-deploya cuando pushas a main
# Verificar: Railway Dashboard → Deployments → Should show "building"

# Obtener URL del backend
# Railway Dashboard → Copy URL
# Ejemplo: https://vinculaterritorio-api-production.up.railway.app
export API_URL="https://vinculaterritorio-api-production.up.railway.app"
```

### Script automatizado:
```bash
cat > F:/Code/VT/.railway.env <<'EOF'
NODE_ENV=production
PORT=3000
API_ORIGIN=https://vinculaterritorio.cl
DATABASE_URL=YOUR_NEON_URL_HERE
AUTH0_CLIENT_ID=YOUR_GOOGLE_CLIENT_ID
AUTH0_CLIENT_SECRET=YOUR_GOOGLE_SECRET
EOF

echo "Próximo: copiar variables a Railway Dashboard"
```

---

## PASO 3: Configurar Google OAuth2 - 10 minutos

### 3.1 Google Cloud Console
```bash
# Ir a: https://console.cloud.google.com
# Crear proyecto: "VinculaTerritorio"

# OAuth Consent Screen:
# - Usuarios externos
# - Agregar scopes: openid, profile, email

# Credenciales:
# - OAuth 2.0 Client ID → Web Application
# - Authorized redirect URIs:
#   https://api.vinculaterritorio.cl/api/v1/auth/callback
#   http://localhost:3001/api/v1/auth/callback (desarrollo)

# Copiar: CLIENT_ID y CLIENT_SECRET
export GOOGLE_CLIENT_ID="xxx.apps.googleusercontent.com"
export GOOGLE_CLIENT_SECRET="xxx"
```

### 3.2 Agregar a Vercel
```bash
# Vercel Dashboard → Settings → Environment Variables

# Agregar:
AUTH0_CLIENT_ID=<GOOGLE_CLIENT_ID>
AUTH0_CLIENT_SECRET=<GOOGLE_CLIENT_SECRET>
```

### 3.3 Agregar a Railway
```bash
# Railway Dashboard → Variables
# Agregar los mismos valores
```

### Script automatizado:
```bash
cat > F:/Code/VT/.google-oauth.env <<'EOF'
AUTH0_DOMAIN=https://accounts.google.com
AUTH0_CLIENT_ID=YOUR_CLIENT_ID
AUTH0_CLIENT_SECRET=YOUR_CLIENT_SECRET
AUTH0_GOOGLE_CONNECTION=google-oauth2
EOF

echo "Próximo: copiar a Vercel y Railway"
```

---

## PASO 4: Configurar Vercel - 15 minutos

### 4.1 Agregar variables de entorno
```bash
# Vercel Dashboard → Settings → Environment Variables

# Agregar TODAS estas:
NODE_ENV=production
API_ORIGIN=https://api.vinculaterritorio.cl
NEXT_PUBLIC_API_BASE_URL=https://api.vinculaterritorio.cl/api/v1
APP_BASE_URL=https://vinculaterritorio.cl
AUTH0_CLIENT_ID=YOUR_GOOGLE_CLIENT_ID
AUTH0_CLIENT_SECRET=YOUR_GOOGLE_SECRET
```

### 4.2 Redeploy
```bash
# Vercel Dashboard → Deployments → Click latest → Redeploy
# O ejecutar:
vercel deploy --prod
```

---

## PASO 5: Configurar DNS - 5 minutos

### 5.1 Registrador de dominio (nic.cl o Namecheap)
```
Para vinculaterritorio.cl:
CNAME: vinculaterritorio.cl → vinculaterritorio.vercel.app

Para api.vinculaterritorio.cl:
CNAME: api.vinculaterritorio.cl → <RAILWAY_URL>
Ejemplo: api.vinculaterritorio.cl → vinculaterritorio-api-production.up.railway.app
```

### 5.2 Verificar propagación (5-30 minutos)
```bash
nslookup vinculaterritorio.cl
# Debe apuntar a Vercel

nslookup api.vinculaterritorio.cl
# Debe apuntar a Railway
```

---

## PASO 6: Validar Que Todo Funciona - 10 minutos

### 6.1 Health checks
```bash
# Frontend
curl -I https://vinculaterritorio.cl
# Esperado: HTTP 200

# Backend
curl https://api.vinculaterritorio.cl/api/v1/health
# Esperado: {"status":"ok","checks":{...}}

# Login flow
curl -X POST https://api.vinculaterritorio.cl/api/v1/auth/login
# Esperado: HTTP 302 redirect a Google
```

### 6.2 Tests Playwright
```bash
cd F:/Code/VT/vinculaterritorio-repo/apps/web

# Ejecutar tests
pnpm test:e2e -- build-validation.spec.ts --project=chromium

# Esperado: ✓ 11 tests passed
```

### 6.3 Manual testing
```bash
# Abrir en navegador: https://vinculaterritorio.cl
# 1. Debe cargar sin errores
# 2. Click "Ingresar" → Google login
# 3. Seleccionar organización
# 4. Crear necesidad
# 5. Guardar (no publica)
```

---

## PASO 7: Monitoreo (Opcional pero recomendado)

### 7.1 Sentry para errores
```bash
# https://sentry.io → Crear proyecto
# Obtener DSN

# Agregar a Vercel:
SENTRY_DSN=https://...
SENTRY_AUTH_TOKEN=...
```

### 7.2 LogRocket para sesiones
```bash
# https://logrocket.com → Crear proyecto
# Obtener APP_ID

# Agregar a Vercel:
NEXT_PUBLIC_LOGROCKET_ID=...
```

---

## Checklist Completo

- [ ] Neon: BD creada + migraciones ejecutadas
- [ ] Railway: Proyecto creado + variables configuradas
- [ ] Google OAuth: Credenciales en Google Cloud Console
- [ ] Vercel: Variables de entorno agregadas + redeployado
- [ ] DNS: Records configurados en registrador
- [ ] Validación: curl health check pasa
- [ ] Testing: Playwright tests pasan
- [ ] Manual: Login → Crear necesidad → Guardar funciona

---

## Tiempo Total: ~1.5-2 horas

| Paso | Tiempo | Status |
|------|--------|--------|
| 1. Neon | 10 min | |
| 2. Railway | 20 min | |
| 3. OAuth | 10 min | |
| 4. Vercel | 15 min | |
| 5. DNS | 5 min | |
| 6. Validar | 10 min | |
| **TOTAL** | **~70 min** | |

---

## Troubleshooting

### "API retorna 503"
- [ ] DATABASE_URL configurado en Railway
- [ ] Migraciones ejecutadas en Neon
- [ ] Vercel puede alcanzar Railway (check firewall)

### "Login falla"
- [ ] AUTH0_CLIENT_ID y AUTH0_CLIENT_SECRET en Vercel y Railway
- [ ] Redirect URI autorizado en Google Cloud Console
- [ ] OIDC_REDIRECT_URI correcto en Railway

### "CORS error"
- [ ] API_ORIGIN correcto en Vercel
- [ ] NEXT_PUBLIC_API_BASE_URL correcto

### "BD sin datos"
- [ ] Migraciones ejecutadas
- [ ] Verificar con: `psql "$DATABASE_URL" -c "SELECT * FROM person;"`

---

## Siguientes Pasos Después de Setup

1. **Monitoreo**: Configurar Sentry + LogRocket
2. **Backups**: Configurar backups automáticos en Neon
3. **Scaling**: Ajustar Railway plan según carga
4. **CI/CD**: Agregar tests en GitHub Actions
5. **Docs**: Actualizar runbook operacional

---

**¿Necesitas ayuda con alguno de estos pasos? Pide ayuda específica.**
