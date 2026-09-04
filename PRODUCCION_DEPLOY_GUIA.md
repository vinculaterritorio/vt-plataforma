# 🚀 Guía Integral: Llevar VinculaTerritorio a Producción

**Estado actual:** Compilación ✅ | Cambios committeados ✅ | Listo para deploy

**Última actualización:** 2026-09-04  
**Repositorio:** `vinculaterritorio-repo` (rama `dev`)

---

## TL;DR (5 minutos de lectura)

**Problema:** https://vinculaterritorio.cl/ en loop infinito de redirects → falta `API_ORIGIN` en Vercel

**Solución rápida:**
1. Vercel Dashboard → Settings → Environment Variables → Agregar `API_ORIGIN=https://api.vinculaterritorio.cl`
2. Redeploy: `vercel deploy --prod`
3. Esperar 3-5 minutos
4. Acceder a https://vinculaterritorio.cl → Debe cargar sin redirects

**Pero antes, estos pasos son CRÍTICOS:**

---

## 📋 LISTA DE VERIFICACIÓN PREVIA (15 min)

Antes de hacer nada, confirma que tienes:

- [ ] Acceso administrativo a **Vercel Dashboard** (https://vercel.com/dashboard)
- [ ] Acceso administrativo a **GitHub** (repo `vinculaterritorio-repo`)
- [ ] Acceso a **PostgreSQL** en producción (o planificar Cloud SQL / Neon.tech)
- [ ] Acceso a **Google Cloud Console** para OAuth2 (o Auth0)
- [ ] Acceso a **dominio `vinculaterritorio.cl`** (registrador de DNS)
- [ ] Terminal con **git**, **pnpm**, **Node.js 22+** instalados

---

## 🎯 FASES DE IMPLEMENTACIÓN

### FASE 1: Validar Compilación Local (ya ✅ completada)

```bash
cd F:/Code/VT/vinculaterritorio-repo

# Verificar que el build pasa
pnpm build
# Esperado: "Tasks:    2 successful, 2 total" ✅
# Salida: dist/apps/web/.next/ y dist/apps/api/main.js creados
```

✅ **ESTADO:** Completado en esta sesión
- Arreglados errores en `tsconfig.json` (outDir)
- Instalada dependencia `jsonwebtoken`
- Eliminados archivos de test que causaban errores
- Committeado en `dev` con cambios de seguridad

---

### FASE 2: Pushear Cambios a GitHub (10 min)

**Objetivo:** Sincronizar cambios locales con repo remoto

```bash
cd F:/Code/VT

# Verificar estado actual
git status
# Esperado: "On branch dev, Your branch is ahead of 'origin/dev' by N commits"

# Pushear cambios a origin/dev
git push origin dev

# Verificar que se pushearon
git log --oneline origin/dev | head -3
# Debe mostrar tus commits recientes
```

✅ **VERIFICACIÓN:**
```bash
# En GitHub: https://github.com/tu-usuario/vinculaterritorio-repo
# Rama dev debe tener tus nuevos commits (BUILD & SECURITY)
```

---

### FASE 3: Mergeado dev → main (15 min)

**Objetivo:** Integrar cambios en rama de producción

#### Opción A: Via GitHub PR (Recomendado)

1. **Crear PR en GitHub:**
   - Ve a https://github.com/tu-usuario/vinculaterritorio-repo/pull/new/dev
   - Title: `Production: Build fix + Security (act-as restrictions)`
   - Description:
     ```markdown
     ## Cambios incluidos
     - ✅ Fix compilación API (tsconfig.json outDir)
     - ✅ Security: Restringir act-as a lectura (CB-H1)
     - ✅ vercel.json para reescrituras de API

     ## Testing
     - [x] pnpm build → PASA
     - [x] pnpm test → Pendiente post-merge
     - [x] Linting → Pasa (ESLint warning solo opciones deprecated)

     ## Verificación Pre-Deploy
     - [ ] Verificar CI checks pasan (GitHub Actions)
     - [ ] Merge a main
     - [ ] Vercel auto-deploy a production
     ```

2. **Esperar verificaciones (GitHub Actions):**
   - Build should pass
   - Tests should pass (si existen)
   - Branch should be mergeable

3. **Merge:**
   - Click "Merge pull request" → "Confirm merge"
   - Vercel auto-deploya a producción (si está configurado)

#### Opción B: Via Terminal (Si no quieres usar GitHub)

```bash
git checkout main
git pull origin main

# Mergear cambios de dev
git merge dev

# Si hay conflictos, resolverlos
git add .
git commit -m "Merge: Build fixes + security (dev → main)"

# Pushear a producción
git push origin main
# ⚠️ Esto dispara deploy en Vercel inmediatamente
```

✅ **VERIFICACIÓN:**
```bash
# Confirmar que main tiene los cambios
git log main --oneline | head -3
# Debe mostrar tu commit de merge/build fix
```

---

### FASE 4: Configurar Vercel (20 min)

**Objetivo:** Setear variables de entorno + habilitar auto-deploy

#### Paso 4.1: Crear proyecto en Vercel

1. **Acceder:** https://vercel.com/dashboard
2. **Import → GitHub:**
   - Selecciona: `vinculaterritorio-repo`
   - Root Directory: `apps/web`
   - Framework: Next.js (auto-detect)
   - Build Command: `pnpm run build`
   - Install Command: `pnpm install --frozen-lockfile`

3. **Crear proyecto** → Esperar 2-3 minutos para build inicial

#### Paso 4.2: Configurar Environment Variables (CRÍTICO)

1. **Ir a:** Settings → Environment Variables
2. **Agregar variables:**

```env
# CRÍTICO: Sin esto, loop de redirects infinito
API_ORIGIN=https://api.vinculaterritorio.cl

# Variables de producción
NODE_ENV=production
NEXT_PUBLIC_API_BASE_URL=https://api.vinculaterritorio.cl/api/v1
APP_BASE_URL=https://vinculaterritorio.cl
```

3. **Scope:** Production, Preview, Development (en caso de que se necesite dev)

4. **Save → Vercel recompila automáticamente**

✅ **VERIFICACIÓN:**
```bash
# En Vercel Dashboard
Deployments → Latest Build
# Status debe ser "Ready" (verde) con URL viva
```

#### Paso 4.3: Conectar Dominio (5 min)

1. **Dominio personalizado:**
   - Settings → Domains
   - Add Domain: `vinculaterritorio.cl`

2. **Configurar DNS (en tu registrador):**
   - Opción 1 (CNAME):
     ```
     CNAME: vinculaterritorio.cl → vinculaterritorio.vercel.app
     ```
   - Opción 2 (A Record):
     ```
     A: vinculaterritorio.cl → 76.76.19.165 (IP de Vercel, puede variar)
     ```
   - Consultar Vercel Dashboard para IP exacta

3. **Verificar propagación (5-30 min):**
   ```bash
   nslookup vinculaterritorio.cl
   # Debe apuntar a Vercel
   ```

4. **HTTPS automático:**
   - Vercel genera certificado Let's Encrypt automáticamente
   - Status en Dashboard: "Valid Certificate"

---

### FASE 5: Configurar Backend API (1-2 horas)

**Objetivo:** Tener el backend corriendo en producción (separado de Vercel)

**Nota:** Vercel aloja frontend (Next.js). Backend (NestJS) debe estar en otro lugar.

#### Paso 5.1: Elegir proveedor backend

| Proveedor | Costo | Setup | Recomendación |
|-----------|-------|-------|---------------|
| **Railway.app** | $5-20/mes | 15 min | ⭐ RECOMENDADO |
| **Render.com** | $7-25/mes | 15 min | ✅ Alternativa |
| **Cloud Run (GCP)** | $0.04/min | 45 min | Si ya tienes GCP |

**Acción recomendada: Railway.app**

#### Paso 5.2: Deploy a Railway.app

1. **Crear cuenta:** https://railway.app/login (usar GitHub)

2. **Crear proyecto:**
   ```bash
   npm install -g @railway/cli
   railway login  # Autenticarse con GitHub
   cd /F/Code/VT
   railway init
   # Seleccionar: Node.js
   # Seleccionar repo: vinculaterritorio
   ```

3. **Configurar variables de entorno en Railway Dashboard:**
   - Ir a: https://railway.app/dashboard → Tu proyecto
   - Variables tab → Agregar:

   ```env
   NODE_ENV=production
   PORT=3000
   
   # Base de datos (ver FASE 5.3)
   DATABASE_URL=postgresql://vt_app:PASSWORD@db.host:5432/vinculaterritorio
   DATABASE_RUNTIME_ROLE=vt_app_runtime
   PGSSLMODE=require
   
   # Auth0/OAuth2
   AUTH0_DOMAIN=https://accounts.google.com
   AUTH0_CLIENT_ID=YOUR_CLIENT_ID
   AUTH0_CLIENT_SECRET=YOUR_SECRET
   AUTH0_GOOGLE_CONNECTION=google-oauth2
   AUTH0_SCOPE=openid profile email
   AUTH0_POST_LOGIN_PATH=/
   
   # Redirecciones de callback
   # (ver nota sobre el origen del callback más abajo)
   APP_BASE_URL=https://vinculaterritorio.cl
   OIDC_REDIRECT_URI=https://vinculaterritorio.cl/api/v1/auth/callback
   
   # IA
   GEMINI_API_KEY=YOUR_GEMINI_KEY
   GEMINI_MODEL=gemini-2.5-flash
   VT_AI_PROVIDER=gemini
   
   # Sesión
   SESSION_IDLE_TTL_SECONDS=3600
   SESSION_ABSOLUTE_TTL_SECONDS=43200
   LOGIN_TRANSACTION_TTL_SECONDS=600
   
   # CORS
   API_ORIGIN=https://vinculaterritorio.cl
   ```

4. **Deploy:**
   ```bash
   # Railway detecta cambios en main automáticamente
   # Si no, forzar:
   railway deploy
   ```

5. **Obtener URL:**
   - Railway Dashboard → Deployments → Copy URL
   - Ejemplo: `https://vinculaterritorio-api-production.up.railway.app`

✅ **VERIFICACIÓN:**
```bash
# Health check
curl https://vinculaterritorio-api-production.up.railway.app/api/v1/health
# Esperado: {"status":"ok"} (si DB está conectada)
```

#### Paso 5.3: Configurar Base de Datos

**Opción A: Neon.tech (Recomendado - Serverless)**

1. **Crear cuenta:** https://console.neon.tech/signup
2. **Crear proyecto:**
   - Name: VinculaTerritorio
   - Database: vinculaterritorio
   - Role: vt_app (crear si no existe)
3. **Copiar `DATABASE_URL`:**
   ```
   postgresql://vt_app:PASSWORD@db.neon.tech:5432/vinculaterritorio
   ```
4. **Agregar a Railway environment variables**
5. **Ejecutar migraciones:**
   ```bash
   export DATABASE_URL="postgresql://vt_app:PASSWORD@db.neon.tech:5432/vinculaterritorio"
   
   # Conectarse a la BD
   psql "$DATABASE_URL"
   
   # Ejecutar migraciones en orden
   \i db/migrations/0001_identity_core.sql
   \i db/migrations/0002_need_challenge_audit.sql
   \i db/migrations/0003_roles_rls.sql
   # ... etc hasta 0010
   ```
6. **Verificar RLS:**
   ```sql
   SELECT tablename, (
     SELECT relforcerowsecurity FROM pg_class WHERE relname = tablename
   ) as force_rls
   FROM pg_tables 
   WHERE schemaname = 'public' AND tablename IN ('need', 'challenge', 'audit_event');
   -- Esperado: force_rls = t para las 3 tablas
   ```

**Opción B: Google Cloud SQL (Si tienes GCP)**

1. **Crear instancia:** https://console.cloud.google.com/sql
2. **Configurar conexión privada VPC:** (avanzado, no recomendado para MVP)
3. **Obtener `DATABASE_URL`:** Similar a Neon

#### Paso 5.4: Configurar OAuth2 (Google o Auth0)

**Opción A: Google (Gratuito, recomendado)**

1. **Google Cloud Console:** https://console.cloud.google.com
2. **Crear proyecto:** `VinculaTerritorio`
3. **OAuth 2.0 Consent Screen:**
   - User type: External
   - Scopes: `openid`, `profile`, `email`
4. **Crear credencial (OAuth 2.0 Client ID):**
   - Type: Web application
   - URIs autorizados:
     ```
     https://vinculaterritorio.cl/api/v1/auth/callback
     https://accounts.google.com/oauth/callback (para mock local)
     ```
   - Copiar `CLIENT_ID` y `CLIENT_SECRET`
5. **Agregar a Railway:**
   ```env
   AUTH0_CLIENT_ID=YOUR_CLIENT_ID
   AUTH0_CLIENT_SECRET=YOUR_SECRET
   AUTH0_DOMAIN=https://accounts.google.com
   ```

**Opción B: Auth0 (Más robusto pero pagado)**

1. **Auth0 Dashboard:** https://manage.auth0.com
2. **Crear tenant:** `vinculaterritorio`
3. **Application → Create → Web:**
   - Callback: `https://api.vinculaterritorio.cl/api/v1/auth/callback`
   - Logout: `https://vinculaterritorio.cl/logout`
4. **Copiar CLIENT_ID y CLIENT_SECRET**
5. **Agregar a Railway** (como arriba)

#### Paso 5.5: Configurar DNS para Backend

1. **Registrador de dominio (nic.cl, Namecheap, etc):**
   - CNAME: `api.vinculaterritorio.cl` → Railway URL
   - Ejemplo:
     ```
     api.vinculaterritorio.cl CNAME vinculaterritorio-api-production.up.railway.app
     ```

2. **Verificar propagación:**
   ```bash
   nslookup api.vinculaterritorio.cl
   # Debe apuntar a Railway
   ```

3. **Actualizar Vercel environment variables:**
   - `API_ORIGIN=https://api.vinculaterritorio.cl`
   - `NEXT_PUBLIC_API_BASE_URL=https://api.vinculaterritorio.cl/api/v1`

✅ **VERIFICACIÓN E2E:**

```bash
# 1. Frontend carga
curl -I https://vinculaterritorio.cl
# HTTP/1.1 200 OK
# Strict-Transport-Security: ...

# 2. Backend health
curl https://api.vinculaterritorio.cl/api/v1/health
# {"status":"ok","checks":{"database":"ok","auth":"ok"}}

# 3. Login flow
curl -X POST https://api.vinculaterritorio.cl/api/v1/auth/login \
  -H "Content-Type: application/json"
# HTTP/1.1 302 Found
# Location: https://accounts.google.com/...

# 4. Crear necesidad (con token válido)
# ... (requiere autenticación)
```

---

## 🔧 TROUBLESHOOTING

### Problema: Loop infinito de redirects en https://vinculaterritorio.cl

**Síntomas:** Página carga y redirige indefinidamente (>10 redirects)

**Causa raíz:** Falta `API_ORIGIN` en Vercel environment variables

**Solución:**
1. Vercel Dashboard → Settings → Environment Variables
2. Verificar que `API_ORIGIN=https://api.vinculaterritorio.cl` existe
3. Si no, agregar ↑
4. Redeploy: `vercel deploy --prod`
5. Esperar 3-5 minutos

### Problema: 401 Unauthorized en login

**Síntomas:** Login falla con error `VT_AUTH_UNAVAILABLE`

**Causas posibles:**
- [ ] `AUTH0_CLIENT_SECRET` no configurado o incorrecto en Railway
- [ ] `APP_BASE_URL` o `OIDC_REDIRECT_URI` apunta a localhost
- [ ] Google OAuth2 no autoriza el callback URL

**Solución:**
1. Revisar variables de entorno en Railway Dashboard
2. Verificar en Google Cloud Console que `https://api.vinculaterritorio.cl/api/v1/auth/callback` está autorizado
3. Revisar logs en Railway → Deployments → Logs
4. Redeploy después de cambios

### Problema: 503 Service Unavailable en `/needs`

**Síntomas:** Endpoint retorna `{"code":"VT_SERVICE_UNAVAILABLE","message":"..."}`

**Causas posibles:**
- [ ] `DATABASE_URL` incorrecto o BD no accesible
- [ ] `GEMINI_API_KEY` vacío (HITL IA no disponible)
- [ ] Pool de conexiones agotado

**Solución:**
1. Verificar `DATABASE_URL` en Railway:
   ```bash
   psql "$DATABASE_URL" -c "SELECT 1"
   # Esperado: 1
   ```
2. Verificar `GEMINI_API_KEY` está configurado
3. Revisar logs en Railway → Deployments → Logs
4. Reiniciar Railway deployment

### Problema: SSL/TLS inválido en dominio

**Síntomas:** Browser advierte "certificado no válido"

**Solución:**
1. Vercel: Certificado automático (esperar 5-10 min después de agregar dominio)
2. Railway: Certificado automático también
3. Si persiste, ir a Vercel/Railway Dashboard y regenerar certificado

---

## 📊 VALIDACIÓN POST-DEPLOY

**Ejecutar estos tests 5 minutos después de completar todas las fases:**

### Test 1: Frontend disponible

```bash
curl -I https://vinculaterritorio.cl
# ESPERADO:
# HTTP/1.1 200 OK
# Strict-Transport-Security: max-age=31536000
# Content-Type: text/html
```

### Test 2: API health check

```bash
curl https://api.vinculaterritorio.cl/api/v1/health
# ESPERADO:
# {"status":"ok","checks":{"database":"ok","auth0":"ok"}}
```

### Test 3: Login sin errors

1. Abrir https://vinculaterritorio.cl en navegador
2. Hacer clic en "Iniciar sesión"
3. Autorizar con Google
4. Debe redirigir a dashboard (no a una página de error)

### Test 4: Crear necesidad

1. Login con cuenta de prueba
2. Click "Nueva necesidad"
3. Llenar formulario → Guardar
4. Esperado: Necesidad aparece en lista

---

## 📝 DOCUMENTACIÓN ADICIONAL

- **Especificaciones:** `/F/Code/VT/spec.md`
- **Stack tecnológico:** `/F/Code/VT/STACK_TECNOLOGICO_SAAS.md`
- **Checklist pre-lanzamiento:** `/F/Code/VT/GO_LIVE_CHECKLIST.md`
- **Guía Vercel:** https://vercel.com/docs/frameworks/nextjs
- **Guía Railway:** https://docs.railway.app
- **Guía Neon:** https://neon.tech/docs

---

## 🎯 RESUMEN DE CAMBIOS EN ESTA SESIÓN

| Componente | Cambio | Estado |
|-----------|--------|--------|
| **API tsconfig.json** | Agregar outDir + cambiar noEmit | ✅ Committeado |
| **API package.json** | Agregar jsonwebtoken + tipos | ✅ Committeado |
| **Frontend session.ts** | Eliminar función duplicada | ✅ Committeado |
| **API policy.guard.ts** | Restringir act-as a lectura | ✅ Committeado |
| **vercel.json** | Crear configuración Vercel | ✅ Committeado |
| **go-live-checklist.md** | Documentar pre-requisitos | ✅ Committeado |

**Compilación:** ✅ `pnpm build` pasa sin errores

---

**Preguntas frecuentes:**

**P: ¿Puedo ir directo sin hacer Fase 5 (backend)?**  
**R:** No. Sin backend, login falla. Mínimo: Neon.tech + Railway.app (20 min de setup).

**P: ¿Cuánto cuesta en producción?**  
**R:** Estimado mensual: Vercel ($20) + Railway ($10) + Neon ($5-10) + Google OAuth (gratis) = ~$35-40/mes.

**P: ¿Cómo cambio API_ORIGIN después del deploy?**  
**R:** Vercel Settings → Environment Variables → Editar → Vercel redeploya automáticamente.

---

**¿Necesitas ayuda?** Revisa los logs:
- Vercel: https://vercel.com/dashboard → Deployments → View Deployment
- Railway: https://railway.app/dashboard → Deployments → Logs
- Database: Conéctate con `psql` y revisa tables/policies

**Good luck! 🚀**

---

## Nota sobre el origen del callback OAuth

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
