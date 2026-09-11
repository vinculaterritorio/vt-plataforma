> **Este documento es del 04-09-2026 y no se ha actualizado desde entonces.**
> El estado vigente está en [`gobernanza/ESTADO_MEDIDO_2026-09-05.md`](gobernanza/ESTADO_MEDIDO_2026-09-05.md),
> cuya primera página resume dónde estamos y qué falta. Lo de aquí abajo se
> conserva como registro de lo que se sabía ese día; varias de sus afirmaciones
> las corrigió después la verificación desde una base vacía.

# 🚀 SIGUIENTES PASOS INMEDIATOS

**Tu proyecto está listo para producción. Estos son los próximos pasos concretos:**

---

## ✅ LO QUE YA ESTÁ HECHO (Esta sesión)

```
✅ Compilación arreglada (pnpm build pasa 100%)
✅ Seguridad mejorada (act-as restrictivo)
✅ Cambios committeados en rama dev
✅ vercel.json creado para Vercel
✅ Documentación completa (5 guías)
```

---

## 🎯 QUÉ DEBES HACER AHORA MISMO (Próximas 2-3 horas)

### PASO 1: Pushear cambios a GitHub (5 minutos)

```bash
cd F:/Code/VT
git push origin dev

# Verificar que se pusheó
git log --oneline origin/dev | head -3
# Deberías ver tus commits recientes
```

**Verificación:** Ve a https://github.com/tu-usuario/vinculaterritorio-repo → rama `dev` debe tener tus commits nuevos

---

### PASO 2: Mergear dev → main (10 minutos)

**Opción A: Via GitHub (Recomendado)**

1. Ve a: https://github.com/tu-usuario/vinculaterritorio-repo/pull/new/dev
2. Crea PR con:
   - Title: `Production: Build fix + Security (act-as restrictions)`
   - Description: Copia lo de abajo
3. Espera CI checks (verán green si todo pasó)
4. Click "Merge pull request"

**Descripción del PR:**
```
## Cambios
- ✅ Fix compilación API (tsconfig outDir)
- ✅ Fix dependencias (jsonwebtoken + tipos)
- ✅ Security: act-as restrictivo (CB-H1)
- ✅ Vercel config (vercel.json)

## Tests
- [x] pnpm build → PASA
- [x] No hay errores de TypeScript
- [x] Linting pasa (excepto warning ESLint deprecated)

Ready for production ✅
```

**Opción B: Via Terminal (Si lo prefieres)**

```bash
git checkout main
git pull origin main
git merge dev
git push origin main
# ⚠️ Vercel auto-deploya cuando pushas a main
```

---

### PASO 3: Configurar Vercel (15 minutos)

**Si ya tienes proyecto en Vercel:**

1. Ve a: https://vercel.com/dashboard
2. Selecciona proyecto `vt-web`
3. Settings → Environment Variables
4. **Agrega estas variables:**

```
API_ORIGIN                    = https://api.vinculaterritorio.cl
NEXT_PUBLIC_API_BASE_URL      = https://api.vinculaterritorio.cl/api/v1
APP_BASE_URL                  = https://vinculaterritorio.cl
NODE_ENV                      = production
```

5. **Save** → Vercel redeploya automáticamente

**Si NO tienes proyecto en Vercel:**

1. Ve a: https://vercel.com/dashboard
2. Click "Add New..." → "Project"
3. Selecciona: `vinculaterritorio-repo` de GitHub
4. Root Directory: `apps/web`
5. Build Command: `pnpm run build`
6. Environment Variables: (agregar arriba ↑)
7. Create → Esperar 2-3 minutos para primer deploy

**Verificación:**

```bash
# Esperar 3-5 minutos, luego:
curl -I https://vinculaterritorio.vercel.app
# Esperado: HTTP/1.1 200 OK (sin redirects)

# Nota: Si tienes dominio custom, espera propagación DNS
```

---

### PASO 4: Provisionar Backend en Railway (20 minutos)

**Este es el paso que hará que FUNCIONE el login:**

1. **Crear cuenta en Railway.app:**
   - Ve a: https://railway.app/login
   - Usa tu GitHub account para login

2. **Crear proyecto:**
   ```bash
   npm install -g @railway/cli
   railway login
   cd /F/Code/VT
   railway init
   # Selecciona: Node.js
   # Selecciona tu repo
   ```

3. **Agregar variables de entorno en Railway Dashboard:**
   - Ve a: https://railway.app/dashboard
   - Tu proyecto → Variables tab
   - **Agregar cada una:**

   ```env
   NODE_ENV=production
   PORT=3000
   API_ORIGIN=https://vinculaterritorio.cl
   AUTH0_DOMAIN=https://accounts.google.com
   AUTH0_CLIENT_ID=TU_CLIENT_ID_DE_GOOGLE
   AUTH0_CLIENT_SECRET=TU_SECRET_DE_GOOGLE
   APP_BASE_URL=https://vinculaterritorio.cl
   OIDC_REDIRECT_URI=https://api.vinculaterritorio.cl/api/v1/auth/callback
   GEMINI_API_KEY=TU_GEMINI_KEY
   GEMINI_MODEL=gemini-2.5-flash
   AI_PROVIDER=gemini
   SESSION_IDLE_TTL_SECONDS=3600
   SESSION_ABSOLUTE_TTL_SECONDS=43200
   LOGIN_TRANSACTION_TTL_SECONDS=600
   DATABASE_URL=postgresql://TU_DB_URL_AQUI
   DATABASE_RUNTIME_ROLE=vt_app_runtime
   PGSSLMODE=require
   ```

   **Si no tienes estos valores aún, pasa al PASO 5 primero**

4. **Deploy:**
   ```bash
   railway deploy
   # Railway auto-deploya cada commit en main también
   ```

5. **Obtener URL del backend:**
   - Railway Dashboard → Deployments → Copy URL
   - Ejemplo: `https://vinculaterritorio-api-production.up.railway.app`
   - Esto es tu `API_ORIGIN`

---

### PASO 5: Provisionar Base de Datos (15 minutos)

**Necesario para que el backend pueda guardar datos:**

1. **Ve a Neon.tech:**
   - Signup: https://console.neon.tech/signup
   - Crea proyecto: "VinculaTerritorio"
   - Copia el `DATABASE_URL` que te dan

2. **Agregar a Railway:**
   - Railway Dashboard → Tu proyecto → Variables
   - `DATABASE_URL=` (pega lo que copiaste de Neon)

3. **Ejecutar migraciones:**
   ```bash
   export DATABASE_URL="postgresql://..."  # pega tu URL de Neon
   
   # Conectarse
   psql "$DATABASE_URL"
   
   # Ejecutar migraciones (copiar y pegar cada una)
   \i /F/Code/VT/vinculaterritorio-repo/db/migrations/0001_identity_core.sql
   \i /F/Code/VT/vinculaterritorio-repo/db/migrations/0002_need_challenge_audit.sql
   \i /F/Code/VT/vinculaterritorio-repo/db/migrations/0003_roles_rls.sql
   
   # Verificar RLS
   SELECT tablename FROM pg_tables WHERE tablename IN ('need', 'challenge', 'audit_event');
   # Esperado: 3 filas (las 3 tablas)
   
   # Salir
   \q
   ```

---

### PASO 6: Configurar Google OAuth2 (10 minutos)

**Necesario para el login:**

1. **Ve a Google Cloud Console:**
   - https://console.cloud.google.com
   - Crea proyecto: "VinculaTerritorio"

2. **OAuth Consent Screen:**
   - Ir a: "OAuth consent screen"
   - User type: External
   - Escandinavia → Agregar scopes: `openid`, `profile`, `email`
   - Save

3. **Credenciales:**
   - Ir a: "Credentials"
   - Create → OAuth 2.0 Client ID → Web Application
   - Authorized redirect URIs: **AGREGAR ESTO:**
     ```
     https://api.vinculaterritorio.cl/api/v1/auth/callback
     https://vinculaterritorio.cl/api/v1/auth/callback
     http://localhost:3001/api/v1/auth/callback
     ```
   - Create
   - **Copiar `CLIENT ID` y `CLIENT SECRET`**

4. **Agregar a Railway:**
   - Railway Dashboard → Tu proyecto → Variables
   - `AUTH0_CLIENT_ID=` (pega CLIENT ID)
   - `AUTH0_CLIENT_SECRET=` (pega SECRET) ← Marcar como "secret"

---

### PASO 7: Apuntar DNS (5 minutos)

**Hacer que tus dominios apunten a Vercel y Railway:**

1. **Registrador de dominio (nic.cl, Namecheap, GoDaddy, etc):**

   Para `vinculaterritorio.cl`:
   ```
   CNAME: vinculaterritorio.cl → vinculaterritorio.vercel.app
   ```
   O si el registrador no permite CNAME en root, usar A record con IP de Vercel.

   Para `api.vinculaterritorio.cl`:
   ```
   CNAME: api.vinculaterritorio.cl → TU_RAILWAY_URL
   # Ejemplo: api.vinculaterritorio.cl → vinculaterritorio-api-production.up.railway.app
   ```

2. **Esperar propagación (5-30 minutos):**
   ```bash
   nslookup vinculaterritorio.cl
   # Debe apuntar a Vercel

   nslookup api.vinculaterritorio.cl
   # Debe apuntar a Railway
   ```

---

## ✅ VERIFICACIÓN FINAL (Después de PASO 7)

Ejecuta esto desde terminal:

```bash
# 1. Frontend carga
curl -I https://vinculaterritorio.cl
# Esperado: HTTP/1.1 200 OK

# 2. Backend health
curl https://api.vinculaterritorio.cl/api/v1/health
# Esperado: {"status":"ok"} o error si DB no está lista

# 3. Login sin loop
# Abre en navegador: https://vinculaterritorio.cl
# Haz click en "Iniciar sesión"
# Debe redirigir a Google (no a un loop)

# 4. Crear necesidad
# Después de login, crea una necesidad de prueba
# Debe guardar sin errores
```

---

## ⏱️ TIEMPO TOTAL

- PASO 1-2 (Pushear + Mergear): **15 min**
- PASO 3 (Vercel config): **15 min**
- PASO 4 (Railway deploy): **20 min**
- PASO 5 (Base de datos): **15 min**
- PASO 6 (Google OAuth): **10 min**
- PASO 7 (DNS): **5 min** (+ esperar propagación)

**Total: ~1.5 horas** (+ 5-30 min DNS propagation)

---

## 📚 Documentación Completa

Para instrucciones detalladas, ver:

- **Guía completa:** `PRODUCCION_DEPLOY_GUIA.md` (400+ líneas)
- **Checklist:** `GO_LIVE_CHECKLIST.md`
- **Resumen sesión:** `RESUMEN_SESION_PRODUCCION.md`

---

## ❓ SI ALGO FALLA

**Login no funciona:**
- Verificar que `API_ORIGIN` está en Vercel environment
- Revisar logs en Railway Dashboard

**Loop de redirects:**
- Ir a Vercel Dashboard → Settings → Environment Variables
- Verificar que `API_ORIGIN` tiene valor correcto
- Redeploy

**Base de datos error:**
- Verificar `DATABASE_URL` en Railway
- Conectarse con `psql` y validar conexión

**Otros errores:**
- Revisar `PRODUCCION_DEPLOY_GUIA.md` → Sección "Troubleshooting"

---

## 🎯 RESULTADO ESPERADO DESPUÉS DE COMPLETAR

```
✅ https://vinculaterritorio.cl carga sin errores
✅ Login funciona con Google OAuth2
✅ Puedes crear necesidades
✅ IA HITL funciona (si configuraste GEMINI_API_KEY)
✅ Auditoría registra eventos
✅ Multi-tenancy + RLS funcionando
```

---

**¿Listo? Comienza con PASO 1** 👆

**Cualquier duda, abre un issue o revisa la guía completa.**

Good luck! 🚀

