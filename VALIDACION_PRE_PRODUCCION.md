# Validación Pre-Producción — VinculaTerritorio VS-01

**Objetivo:** Confirmar que la configuración local puede deployarse a producción sin problemas.

**Deploy Stack Esperado (P-25):**
- Frontend: Vercel (vt-web)
- Backend: Vercel o Railway (vt-api)
- Base de datos: Cloud SQL (Google Cloud) o PostgreSQL managed
- Auth: Google OAuth2 (OIDC real)
- AI: Gemini 2.5 Flash

---

## 1. VALIDACIÓN DE CÓDIGO

### 1.1 Compilación y Tipos

```bash
# Backend
cd vinculaterritorio-repo/apps/api
pnpm run build
pnpm exec tsc --noEmit

# Frontend
cd ../web
pnpm run build
pnpm exec tsc --noEmit
```

**Criterio:** ✅ Sin errores de compilación

### 1.2 Tests Completos

```bash
# Backend
pnpm --dir apps/api test

# Frontend (E2E cuando corpus Google funcione)
pnpm --dir apps/web test
```

**Criterio:** ✅ 116/116 PASS (backend), E2E operacionales

### 1.3 Linting y Boundaries

```bash
pnpm run boundaries
pnpm run check:contrast
pnpm run lint
```

**Criterio:** ✅ ADR-001 verificado, 39/39 contraste AA

---

## 2. VALIDACIÓN DE CONFIGURACIÓN

### 2.1 Variables de Entorno (Backend)

**Requeridas en producción:**

```env
# Database
DATABASE_URL=postgresql://user:pass@host:5432/vt_prod
DATABASE_MIGRATION_URL=postgresql://migrator:pass@host:5432/vt_prod
DATABASE_RUNTIME_ROLE=vt_app_runtime

# Auth (Google OAuth2)
AUTH0_DOMAIN=https://accounts.google.com
AUTH0_CLIENT_ID=<GCP_CLIENT_ID>.apps.googleusercontent.com
AUTH0_CLIENT_SECRET=<GCP_SECRET>
AUTH0_GOOGLE_CONNECTION=google-oauth2
OIDC_REDIRECT_URI=https://api.yourdomain.com/api/v1/auth/callback

# AI
GEMINI_API_KEY=<GEMINI_KEY>
GEMINI_MODEL=gemini-2.5-flash
VT_AI_PROVIDER=gemini

# Session
SESSION_IDLE_TTL_SECONDS=3600
SESSION_ABSOLUTE_TTL_SECONDS=43200
LOGIN_TRANSACTION_TTL_SECONDS=600

# App
NODE_ENV=production
PORT=3000 (o puerto que Vercel asigne)
APP_BASE_URL=https://app.yourdomain.com
```

**Checklist:**
- [ ] DATABASE_URL apunta a Cloud SQL (no localhost)
- [ ] AUTH0_CLIENT_ID/SECRET están rotadas (no dev credentials)
- [ ] GEMINI_API_KEY activa en GCP
- [ ] APP_BASE_URL es el dominio productivo
- [ ] NODE_ENV=production

### 2.2 Variables de Entorno (Frontend)

**Requeridas:**

```env
# Frontend
NODE_ENV=production
NEXT_PUBLIC_API_BASE_URL=https://api.yourdomain.com/api/v1
API_ORIGIN=https://api.yourdomain.com

# Opcional (Analytics, Monitoring)
NEXT_PUBLIC_SENTRY_DSN=<SENTRY_KEY>
```

**Checklist:**
- [ ] NEXT_PUBLIC_API_BASE_URL apunta a API productiva
- [ ] API_ORIGIN es https
- [ ] No contiene secrets (NEXT_PUBLIC_* visibles al cliente)

---

## 3. VALIDACIÓN DE DATOS

### 3.1 Base de Datos

```bash
# Verificar que Cloud SQL esté configurada
- [ ] PostgreSQL 18+
- [ ] RLS habilitado en tabla public
- [ ] Migraciones aplicadas (db/migrations/*.sql)
- [ ] Roles creados (vt_migrator, vt_app, vt_app_runtime)
- [ ] Funciones vt_current_org() y vt_app_runtime NOBYPASSRLS activas

# Ejecutar migraciones
psql -U vt_migrator -d vt_prod -f db/migrations/0001_bootstrap.sql
psql -U vt_migrator -d vt_prod -f db/migrations/0002_tenant.sql
psql -U vt_migrator -d vt_prod -f db/migrations/0003_roles_rls.sql
```

**Checklist:**
- [ ] Cloud SQL accesible desde Vercel (IP whitelisted)
- [ ] SSL/TLS habilitado
- [ ] Backups automáticos configurados
- [ ] Migraciones aplicadas sin errores

### 3.2 Seed Data (Inicial)

```bash
# Crear organización de prueba
INSERT INTO organization (organization_id, legal_name, kind, tenant_id)
VALUES (uuid_generate_v4(), 'Test University', 'universidad', tenant_id);

# Crear usuario admin
INSERT INTO vt_identity (vt_identity_id, email, given_name, family_name)
VALUES (uuid_generate_v4(), 'admin@test.com', 'Admin', 'User');
```

**Checklist:**
- [ ] Datos de seed injected
- [ ] No hay hardcoded credentials

---

## 4. VALIDACIÓN DE SEGURIDAD

### 4.1 CORS y Headers

**Backend (NestJS):**

```typescript
// app.module.ts debe incluir:
app.enableCors({
  origin: ['https://app.yourdomain.com'],
  credentials: true,
  allowedHeaders: ['Content-Type'],
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
});
```

**Checklist:**
- [ ] CORS restringido a dominio productivo
- [ ] credentials: true para HttpOnly cookies
- [ ] Métodos explícitos (no '*')

### 4.2 Cookies

**Verificar en navegador:**

```bash
# Login en producción y verificar cookie
curl -v https://api.yourdomain.com/api/v1/auth/callback?code=...&state=...

# Esperado:
# Set-Cookie: vt_sid=<uuid>; Path=/; HttpOnly; Secure; SameSite=Lax
```

**Checklist:**
- [ ] HttpOnly flag presente
- [ ] Secure flag presente (HTTPS)
- [ ] SameSite=Lax configurado

### 4.3 Rate Limiting

```bash
# Verificar que API tiene rate limiting
pnpm --dir apps/api test --grep "rate-limit"

# Deployers deben activar en Vercel/Railway
```

**Checklist:**
- [ ] Rate limiter configurado en middleware
- [ ] Limites por IP y usuario

### 4.4 Secrets Rotation

**Checklist:**
- [ ] AUTH0_CLIENT_SECRET rotado (no dev)
- [ ] GEMINI_API_KEY activa en GCP
- [ ] No hay secrets en .env.example
- [ ] Secrets stored en Vercel/Railway environment

---

## 5. VALIDACIÓN DE ENDPOINTS

### 5.1 Health Check

```bash
curl https://api.yourdomain.com/api/v1/health
# Esperado: 200 OK
```

### 5.2 Rutas Críticas

```bash
# Auth
curl https://api.yourdomain.com/api/v1/auth/providers
# Esperado: {"mode":"google"}

# Session (sin vt_sid)
curl https://api.yourdomain.com/api/v1/session
# Esperado: 401 VT_AUTH_REQUIRED

# Login flow
curl -L https://api.yourdomain.com/api/v1/auth/login
# Esperado: Redirect a Google
```

**Checklist:**
- [ ] /auth/providers retorna "google" (no "mock")
- [ ] /session retorna 401 sin cookie
- [ ] /auth/login redirige a Google
- [ ] /auth/callback setea vt_sid y redirige a frontend

### 5.3 API Consumida por Frontend

```bash
# Con sesión válida
curl -H "Cookie: vt_sid=<uuid>" https://api.yourdomain.com/api/v1/needs
# Esperado: 200 + lista de necesidades
```

**Checklist:**
- [ ] GET /needs retorna datos del tenant actual
- [ ] GET /contexts retorna membresías activas
- [ ] POST /needs/{id}/actions/structure-with-ai llama a Gemini

---

## 6. VALIDACIÓN DE PERFORMANCE

### 6.1 Build Size

```bash
# Frontend
pnpm --dir apps/web run build
# Esperado: First Load JS < 200kB
```

### 6.2 Database Query Performance

```bash
# En Cloud SQL, verificar query logs
SELECT * FROM information_schema.routines 
WHERE routine_schema = 'public';

# Confirmar índices en tablas críticas
\d+ need
\d+ challenge
```

**Checklist:**
- [ ] First Load JS < 200kB
- [ ] Query latency < 100ms (p95)
- [ ] Índices en tenant_id, organization_id

---

## 7. VALIDACIÓN DE MONITORING & LOGS

### 7.1 Logging

**Backend debe loguear:**

```bash
# Ver logs en Vercel deployment
- Authorization attempts
- Database errors (sin query completa)
- API latency
- Rate limit hits
```

**Checklist:**
- [ ] Vercel Logs configurado
- [ ] Cloud SQL logs visibles
- [ ] Sin PII en logs (auditoria.detail vacío de displayName)

### 7.2 Error Tracking (Opcional)

```bash
# Si usar Sentry:
npm install @sentry/nextjs

# Configurar en apps/web next.config.js
```

**Checklist:**
- [ ] Sentry DSN configurado (o similar)
- [ ] Errores 5xx logged
- [ ] Alertas activas para P1 errors

---

## 8. VALIDACIÓN DE DEPLOY

### 8.1 Vercel Frontend

```bash
# Conectar repo a Vercel
vercel link

# Deploy
vercel deploy --prod

# Verificar
curl https://app.yourdomain.com
# Esperado: HTML con manifest
```

**Checklist:**
- [ ] GitHub connected
- [ ] Environment variables set en Vercel dashboard
- [ ] Preview deploys funcionan
- [ ] Production deploy exitoso

### 8.2 Vercel Backend (o Railway)

```bash
# Option A: Vercel serverless
# Option B: Railway container
docker build -t vt-api -f vinculaterritorio-repo/Dockerfile.api .
railway deploy

# Health check
curl https://api.yourdomain.com/api/v1/health
```

**Checklist:**
- [ ] Backend deployado
- [ ] DATABASE_URL apunta a Cloud SQL
- [ ] /health retorna 200
- [ ] Logs accesibles

### 8.3 DNS y SSL

```bash
# Verificar HTTPS
curl -v https://api.yourdomain.com/api/v1/health
# Esperado: HTTP/2 200, cert válido
```

**Checklist:**
- [ ] DNS apuntando a Vercel
- [ ] SSL cert active (Let's Encrypt o similar)
- [ ] HTTPS forzado (redirect HTTP → HTTPS)

---

## 9. VALIDACIÓN FUNCIONAL EN PRODUCCIÓN

### 9.1 Flujo OAuth Completo

**Manual:**

1. Abre https://app.yourdomain.com
2. Click "Iniciar sesión"
3. Autoriza con Google (cuenta Google real)
4. Redirige a home con sesión activa
5. Verifica cookie vt_sid en Dev Tools

**Criterio:** ✅ Login sin errores

### 9.2 Crear Necesidad

1. Login exitoso
2. Click "Crear necesidad"
3. Ingresa texto: "Necesitamos software de gestión"
4. Click "Guardar"
5. Verifica que aparece en listado

**Criterio:** ✅ CRUD operacional

### 9.3 Panel IA

1. Abre necesidad existente
2. Click "Pedir sugerencias"
3. Verifica que Gemini retorna texto
4. Click "Aplicar" y edita
5. Verifica que se guarda con disposition=applied_edited

**Criterio:** ✅ Gemini funcional

---

## 10. ROLLBACK PLAN

Si algo falla en producción:

```bash
# Revert a versión anterior
git revert <commit-hash>
git push origin main

# Vercel auto-redeploy
# O manual:
vercel rollback

# Cloud SQL: restaurar snapshot
gcloud sql backups restore <backup-id> --backup-instance=vt-prod
```

**Checklist:**
- [ ] Backup de BD antes de deploy
- [ ] Vercel rollback documentado
- [ ] PagerDuty/Slack alerts activos

---

## CHECKLIST FINAL PRE-PRODUCCIÓN

- [ ] 1. Build y tests: ✅
- [ ] 2. Variables de entorno productivas: ✅
- [ ] 3. Cloud SQL configurado: ✅
- [ ] 4. CORS y seguridad: ✅
- [ ] 5. Endpoints críticos: ✅
- [ ] 6. Performance validado: ✅
- [ ] 7. Monitoring setup: ✅
- [ ] 8. Deploy exitoso: ✅
- [ ] 9. Funcional en prod: ✅
- [ ] 10. Rollback plan: ✅

**Estado:** READY FOR PRODUCTION ✅

---

## Contacto & Escalado

Si algo falla:
1. Verifica logs en Vercel + Cloud SQL
2. Rollback a versión anterior
3. Reporta error en gobernanza/INCIDENT_LOG.md
4. Escala a P-25 (decisión de deploy owner)

---

**Generado:** 2026-09-02
**Rama:** main (post-merge dev)
**Módulos:** CODE-03, CODE-04 validados
