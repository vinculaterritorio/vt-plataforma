# Railway Setup - Conectar Backend Sin Romper Frontend

Estado: Frontend en Vercel [ONLINE] | Backend: Railway [SETUP]

Este documento describe cómo conectar Railway (backend) SIN afectar el frontend que ya está corriendo.

---

## Fase 1: Preparar Base de Datos

1. Neon: Crear PostgreSQL
   ```bash
   # https://console.neon.tech
   # Crear proyecto: VinculaTerritorio
   # Copiar DATABASE_URL
   
   export DB_URL="postgresql://user:pass@host/db?sslmode=require"
   ```

2. Ejecutar migraciones
   ```bash
   psql "$DB_URL" -f db/migrations/0001_identity_core.sql
   psql "$DB_URL" -f db/migrations/0002_need_challenge_audit.sql
   psql "$DB_URL" -f db/migrations/0003_roles_rls.sql
   ```

3. Verificar RLS está activo
   ```bash
   psql "$DB_URL" -c "SELECT tablename FROM pg_tables WHERE tablename IN ('need', 'challenge', 'audit_event');"
   # Debe retornar 3 filas
   ```

---

## Fase 2: Deploy Backend (Railway)

1. Crear proyecto en Railway
   ```bash
   npm install -g @railway/cli
   railway login
   cd F:/Code/VT
   railway init
   # Seleccionar: Node.js
   railway link
   ```

2. Agregar variables de entorno EN RAILWAY DASHBOARD (NO EN VERCEL AÚN)
   
   Ve a: https://railway.app/dashboard → Tu proyecto → Variables
   
   Agregar:
   ```
   NODE_ENV=production
   PORT=3000
   API_ORIGIN=https://vinculaterritorio.cl
   APP_BASE_URL=https://vinculaterritorio.cl
   DATABASE_URL=postgresql://... (de Neon)
   DATABASE_RUNTIME_ROLE=vt_app_runtime
   PGSSLMODE=require
   
   AUTH0_DOMAIN=https://accounts.google.com
   AUTH0_CLIENT_ID=your_google_client_id
   AUTH0_CLIENT_SECRET=your_google_client_secret
   AUTH0_GOOGLE_CONNECTION=google-oauth2
   AUTH0_SCOPE=openid profile email
   OIDC_REDIRECT_URI=https://vinculaterritorio.cl/api/v1/auth/callback
   
   SESSION_IDLE_TTL_SECONDS=3600
   SESSION_ABSOLUTE_TTL_SECONDS=43200
   LOGIN_TRANSACTION_TTL_SECONDS=600
   
   VT_AI_PROVIDER=gemini
   GEMINI_API_KEY=your_gemini_key
   GEMINI_MODEL=gemini-2.5-flash
   ```

3. Esperar que Railway deploya
   - Railway auto-deploya cuando pushas a main
   - Monitorear: Railway Dashboard → Deployments → Status
   - Esperado: "Deployment successful"
   - Obtener URL: https://vinculaterritorio-api-production.up.railway.app

---

## Fase 3: Verificar Backend Funciona (SIN cambiar Vercel aún)

```bash
# Verificar que Railway responde
curl https://vinculaterritorio-api-production.up.railway.app/api/v1/health

# Esperado: {"status":"ok","checks":{...}}
```

Si falla:
- Revisar Railway Dashboard → Logs
- Verificar DATABASE_URL está correcta
- Verificar todos los secrets están configurados

---

## Fase 4: Actualizar Vercel (SIN Romper Frontend)

SOLO cuando Railway esté funcional:

1. Vercel Dashboard → Settings → Environment Variables

2. Agregar/actualizar ESTAS variables:
   ```
   API_ORIGIN=https://vinculaterritorio-api-production.up.railway.app
   ```

3. Vercel auto-redeploya
   - Esperar a que termine el build
   - Si falla: reversar el cambio y revisar Railway logs

---

## Fase 5: Configurar Google OAuth2

DESPUÉS de que Railway esté funcionando:

1. Google Cloud Console → Crear proyecto
2. OAuth Consent Screen → Agregar scopes
3. Web App OAuth2 → Crear credenciales
4. Authorized redirect URIs:
   ```
   https://vinculaterritorio.cl/api/v1/auth/callback
   https://vinculaterritorio.vercel.app/api/v1/auth/callback
   http://localhost:3001/api/v1/auth/callback
   ```
5. Copiar CLIENT_ID y CLIENT_SECRET

> **El callback va en el origen de la app, no en el de la API.** La cookie de
> sesión es `HttpOnly`, `SameSite=Lax` y se emite sin atributo `domain`, así que
> queda ligada al host que respondió el callback. Si el callback responde en
> `api.vinculaterritorio.cl` o en el host de Railway, la cookie se guarda ahí y
> la app en `vinculaterritorio.cl` no la ve: el usuario completa el login de
> Google y vuelve deslogueado, sin ningún error visible.
>
> Por eso `apps/web/next.config.js` reescribe `/api/v1/:path*` hacia `API_ORIGIN`:
> para que la API conteste en el mismo origen público que la aplicación. El
> `OIDC_REDIRECT_URI` tiene que apuntar a ese origen público.


6. Actualizar Railway variables:
   ```
   AUTH0_CLIENT_ID=<GOOGLE_CLIENT_ID>
   AUTH0_CLIENT_SECRET=<GOOGLE_CLIENT_SECRET>
   ```

7. Railway auto-redeploya

---

## Fase 6: Actualizar Vercel con OAuth

DESPUÉS de que Google esté configurado en Railway:

1. Vercel Dashboard → Environment Variables
2. Agregar:
   ```
   AUTH0_CLIENT_ID=<GOOGLE_CLIENT_ID>
   AUTH0_CLIENT_SECRET=<GOOGLE_CLIENT_SECRET>
   ```
3. Vercel auto-redeploya

---

## Fase 7: Validar Todo Funciona

```bash
# 1. Frontend carga
curl -I https://vinculaterritorio.cl
# HTTP 200

# 2. Backend responde
curl https://api.vinculaterritorio.cl/api/v1/health
# {"status":"ok"}

# 3. Login funciona (abrir en navegador)
# https://vinculaterritorio.cl
# Click "Ingresar" → debe ir a Google login

# 4. Crear necesidad (después de login)
# Debe guardar sin errores

# 5. Tests
cd F:/Code/VT/vinculaterritorio-repo/apps/web
pnpm test:e2e -- build-validation.spec.ts
```

---

## Rollback Plan (Si algo rompe)

Si el frontend deja de funcionar:

1. Vercel Dashboard → Deployments → Seleccionar último deployment que funcionaba
2. Click "Redeploy"
3. Esperar a que termine

El frontend volvería a funcionar en ~3 minutos.

---

## Troubleshooting

Problema: "API_ORIGIN retorna 503"
Causa: DATABASE_URL no configurado o BD no accesible
Solución:
  1. Verificar DATABASE_URL en Railway
  2. Verificar migraciones ejecutadas: psql "$DB_URL" -c "\dt"
  3. Revisar Railway logs

Problema: "Login falla"
Causa: Google OAuth no configurado
Solución:
  1. Verificar AUTH0_CLIENT_ID y AUTH0_CLIENT_SECRET en Railway
  2. Verificar redirect URI autorizado en Google Cloud Console
  3. Revisar Railway logs

Problema: "Frontend sigue cargando pero roto"
Causa: Vercel cached versión anterior
Solución:
  1. Vercel Dashboard → Settings → Purge Cache
  2. Redeploy

---

## Tiempo

Fase 1 (BD):         10 min
Fase 2 (Railway):    20 min (incluye tiempo de deploy)
Fase 3 (Validar):     5 min
Fase 4 (Vercel):      5 min
Fase 5 (OAuth):      10 min
Fase 6 (Vercel+Auth):10 min
Fase 7 (Tests):      10 min

TOTAL:               70 minutos

---

## Checklist

- [ ] Neon: BD creada
- [ ] Migraciones: Ejecutadas
- [ ] Railway: Proyecto creado
- [ ] Railway: Variables agregadas
- [ ] Railway: Deploy completo
- [ ] Backend: /health responde
- [ ] Google OAuth: Credenciales en Google Cloud
- [ ] Railway: OAuth variables agregadas
- [ ] Vercel: API_ORIGIN actualizado
- [ ] Vercel: OAuth variables agregadas
- [ ] Frontend: Carga sin errores
- [ ] Login: Funciona con Google
- [ ] Crear necesidad: Guarda sin errores
- [ ] Tests: Todos pasan
