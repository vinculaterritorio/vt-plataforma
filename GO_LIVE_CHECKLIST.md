# GO-LIVE CHECKLIST — VinculaTerritorio

**Versión:** 1.0  
**Fecha:** 2026-09-02  
**Estado:** Pre-lanzamiento (VS-01)  
**Propietario:** Cristobal Herrera Jara

---

## Resumen ejecutivo

Esta lista de verificación **debe completarse en orden** antes de llevar VinculaTerritorio a producción. Los elementos están organizados por dominio técnico y se alinean con el stack definido en `STACK_TECNOLOGICO_SAAS.md` v1.3 (Vercel, NO GCP por ahora).

| Dominio | Estado | Propietario | Deadline |
|---------|--------|-------------|----------|
| Infraestructura (Vercel + DB) | ⬜ | Devops | — |
| Configuración de secretos | ⬜ | Security | — |
| Contratos OpenAPI | ⬜ | Backend | — |
| Seguridad & Autenticación | ⬜ | Backend/Security | — |
| Base de datos (RLS, Backups) | ⬜ | DBA | — |
| Dominio & HTTPS | ⬜ | DevOps | — |
| Monitoreo & Alertas | ⬜ | DevOps/SRE | — |
| Rollback & Disaster Recovery | ⬜ | DevOps | — |

---

## 1. Infraestructura — Vercel

### 1.1 Crear proyecto en Vercel

- [ ] **Vercel Account**: Acceso administrativo confirmado (`@anthropic.com` / `@territorio.local`)
- [ ] **Proyecto vt-web** (apps/web):
  - [ ] Conectar repo de GitHub (`main` branch protegida)
  - [ ] Configurar build: `pnpm install --frozen-lockfile && pnpm run build`
  - [ ] Documentación: [Vercel Next.js Guide](https://vercel.com/docs/frameworks/nextjs)
- [ ] **Proyecto vt-api** (apps/api):
  - [ ] ⚠️ **ADVERTENCIA**: NestJS no es serverless nativo en Vercel
  - [ ] Alternativas evaluadas:
    - [ ] **Opción A** (recomendada): Railway.app o Render.com para vt-api (vs. Cloud Run de GCP)
    - [ ] **Opción B**: Vercel con adaptador personalizado (más trabajo, menos coste)
  - [ ] **Decisión tomada**: _____________________ (completar)

### 1.2 Configuración build & preview

- [ ] **Root `package.json`**: `pnpm` workspace configurado correctamente
  - [ ] Comando: `pnpm --dir apps/web build`
  - [ ] Comando: `pnpm --dir apps/api build`
- [ ] **Vercel.json** (si es necesario):
  - [ ] Rutas de la API redirigidas a vt-api (no Vercel Serverless)
  - [ ] Configuración CORS para dominio de producción
- [ ] **Build cache**: Habilitado en Vercel settings
- [ ] **Concurrencia máxima** (Next.js): Ajustada según carga esperada

---

## 2. Configuración de secretos (Environment Variables)

### 2.1 Vercel — Variables de entorno

**Ubicación**: Vercel Dashboard → Settings → Environment Variables

#### Frontend (vt-web)

- [ ] `NEXT_PUBLIC_API_BASE_URL`
  - **Valor**: `https://api.vinculaterritorio.cl/api/v1` (o URL de Railway/Render)
  - **Alcance**: Production, Preview, Development
  - **Notas**: Prefijo `NEXT_PUBLIC_` = expuesto en cliente (seguro para URL pública)

- [ ] `APP_BASE_URL`
  - **Valor**: `https://vinculaterritorio.cl`
  - **Alcance**: Production
  - **Notas**: Para links absolutos en emails o componentes SSR

#### Backend (vt-api)

- [ ] `API_ORIGIN`
  - **Valor**: `https://vinculaterritorio.cl`
  - **Alcance**: Production
  - **Notas**: Origen permitido para CORS

- [ ] `NODE_ENV`
  - **Valor**: `production`
  - **Alcance**: Production
  - **Notas**: Activar logs comprimidos, desactivar stack traces

### 2.2 Railway.app o Render.com — Variables de entorno

**Ubicación**: Railway/Render Dashboard → Environment

#### Base de datos

- [ ] `DATABASE_URL`
  - **Formato**: `postgresql://user:password@host:5432/vinculaterritorio?sslmode=require`
  - **Host**: Cloud SQL / Neon / otra instancia
  - **Pool**: `node-postgres` con `max: 20` en producción
  - **SSL**: `sslmode=require` (obligatorio)
  - [ ] **Backup automático**: Diario (02:00 UTC)
  - [ ] **Test de conexión**: `psql $DATABASE_URL -c "SELECT version();"`

#### Autenticación (Auth0)

- [ ] `AUTH0_DOMAIN`
  - **Valor**: `vinculaterritorio.auth0.com`
  - **Alcance**: Production
  
- [ ] `AUTH0_CLIENT_ID`
  - **Valor**: (generar en Auth0 → Applications)
  - **Alcance**: Production
  - **Notas**: Usar credenciales de app `production`

- [ ] `AUTH0_CLIENT_SECRET`
  - **Valor**: (desde Auth0 Dashboard)
  - **Alcance**: Production
  - **Notas**: Marked as secret (no en logs)

- [ ] `AUTH0_CALLBACK_URL`
  - **Valor**: `https://api.vinculaterritorio.cl/auth/callback`
  - **Alcance**: Production
  - **Notas**: Debe coincidir exactamente con URL registrada en Auth0

- [ ] `AUTH0_LOGOUT_URL`
  - **Valor**: `https://vinculaterritorio.cl/logout`
  - **Alcance**: Production

#### IA (Gemini API — S-006)

- [ ] `GEMINI_API_KEY`
  - **Valor**: Clave de API de Google Cloud
  - **Alcance**: Production
  - **Notas**: Rotación cada 90 días; alertar si se vence
  - [ ] **Quota**: 100 req/min (o según contrato)
  - [ ] **Fallback**: Degradar a mock si GEMINI_API_KEY no está disponible

#### Logs & Observabilidad

- [ ] `LOG_LEVEL`
  - **Valor**: `info` (production) o `debug` (staging)
  - **Alcance**: Production

- [ ] `SENTRY_DSN`
  - **Valor**: DSN de Sentry (si aplica)
  - **Alcance**: Production
  - **Notas**: Nunca loguear PII

---

## 3. Base de datos — PostgreSQL + RLS

### 3.1 Instancia PostgreSQL

- [ ] **Host elegido**: _____________________ (Cloud SQL, Neon, Railway PostgreSQL, etc.)
- [ ] **Versión**: PostgreSQL 18+ (requerimiento en `STACK_TECNOLOGICO_SAAS.md`)
- [ ] **Tamaño**: mín. 20 GB inicial (ajustar según proyección)
- [ ] **Backups automáticos**:
  - [ ] Frecuencia: Diaria (02:00 UTC)
  - [ ] Retención: 30 días mínimo
  - [ ] Verificación: PITR (Point-in-Time Recovery) funcional
- [ ] **SSL/TLS**: Obligatorio (`sslmode=require`)
  - [ ] Certificado válido
  - [ ] IP pública: ⚠️ **NO abierta a 0.0.0.0** (solo desde Vercel + vt-api)

### 3.2 Migraciones DDL & RLS

**Ubicación**: `vinculaterritorio-repo/db/migrations/`

- [ ] **0001_identity_core.sql**: Ejecutado
  - [ ] Tablas: `person`, `vt_identity`, `authentication_identity`, `organization`, `membership`
  - [ ] Validación: `\dt public.*` muestra 5+ tablas

- [ ] **0002_need_challenge_audit.sql**: Ejecutado
  - [ ] Tablas: `need`, `challenge`, `audit_event`
  - [ ] RLS FORCE en `need`, `challenge`, `audit_event`
  - [ ] Validación: `SELECT tablename FROM pg_tables WHERE tablename ~ '(need|challenge|audit)';`

- [ ] **0003_roles_rls.sql**: Ejecutado
  - [ ] Roles: `app_user`, `authenticated`, `anon`
  - [ ] Policies: `ENABLE ROW LEVEL SECURITY`
  - [ ] Validación: 
    ```sql
    SELECT schemaname, tablename, policyname 
    FROM pg_policies 
    WHERE tablename IN ('need', 'challenge', 'audit_event');
    ```

- [ ] **RLS en producción**: `FORCE` en todas las tablas de dominio
  - [ ] Comando de verificación:
    ```sql
    SELECT tablename, (SELECT (pg_class.relforcerowsecurity) FROM pg_class 
    WHERE pg_class.relname = tablename LIMIT 1) as force_rls
    FROM pg_tables WHERE schemaname = 'public';
    ```

### 3.3 Conexión y testing

- [ ] **Conexión desde vt-api**:
  - [ ] `pnpm --dir apps/api test:e2e` pasa
  - [ ] `DATABASE_URL` sin errores de timeout

- [ ] **Límites de conexión**:
  - [ ] Max connections: 100 (ajustable)
  - [ ] Connection pool (node-postgres): 20 máx

- [ ] **Datos de prueba**:
  - [ ] Fixture inicial cargado (`mem-db.ts` → SQL script)
  - [ ] Roles de Ñuble presentes (Universidad de Concepción, Agrícola Ariztía, etc.)

---

## 4. Contratos OpenAPI — Especificación de API

### 4.1 Generación & Validación

- [ ] **OpenAPI YAML**: Existe en `specs/001-vs01/contracts/openapi.yaml`
  - [ ] Versión: 3.0.3 o 3.1.0
  - [ ] Todos los endpoints S-001 a S-008 documentados
  - [ ] Comando de validación: `swagger-cli validate specs/001-vs01/contracts/openapi.yaml`

### 4.2 Endpoints requeridos (S-001..S-008)

| Spec | Endpoint | Método | Status | Docu |
|------|----------|--------|--------|------|
| S-001 | `/auth/login` | POST | ✓ | [ ] |
| S-001 | `/auth/callback` | GET | ✓ | [ ] |
| S-001 | `/auth/logout` | POST | ✓ | [ ] |
| S-002 | `/identity/profile` | GET | ✓ | [ ] |
| S-003 | `/contexts` | GET | ✓ | [ ] |
| S-003 | `/contexts/:id/switch` | POST | ✓ | [ ] |
| S-004 | `/needs?status=draft` | GET | ✓ | [ ] |
| S-005 | `/needs` | POST | ✓ | [ ] |
| S-005 | `/needs/:id` | GET | ✓ | [ ] |
| S-005 | `/needs/:id` | PATCH | ✓ | [ ] |
| S-006 | `/needs/:id/ai-suggest` | POST | ✓ | [ ] |
| S-007 | `/needs/:id/convert` | POST | ✓ | [ ] |
| S-008 | `/audit-events` | GET | ✓ | [ ] |
| S-009 | (RLS implicit) | — | ✓ | [ ] |

### 4.3 Errores mapeados

- [ ] **HTTP 500**: Mapeado a `VT_INTERNAL_SERVER_ERROR` en envelope
- [ ] **HTTP 503**: Mapeado a `VT_SERVICE_UNAVAILABLE` en envelope
- [ ] Ningún stack trace en respuesta (solo `message` + `code`)
- [ ] Formato de error documentado:
  ```json
  {
    "code": "VT_INTERNAL_SERVER_ERROR",
    "message": "Descripción legible",
    "trace_id": "abc123" 
  }
  ```

### 4.4 Publicación de API

- [ ] **API Hub / Portal**: Decidir dónde publicar (Swagger UI, API Gateway, etc.)
  - [ ] Opción A: Swagger UI en `api.vinculaterritorio.cl/docs`
  - [ ] Opción B: Portal privado (Supabase, Auth0, etc.)
  - [ ] Opción elegida: ___________________

- [ ] **Versionado**: Usar `/api/v1` en rutas (no cambiar sin deprecation notice)

---

## 5. Seguridad & Autenticación

### 5.1 Auth0 — Configuración

- [ ] **Tenant de Auth0**: `vinculaterritorio.auth0.com` (production)
  - [ ] Verificado: 2FA para admin
  - [ ] API created: `/api/v1` resource server

- [ ] **Applications (OAuth 2.0 + PKCE)**:
  - [ ] **vt-web** (SPA)
    - [ ] Allowed Callback URLs: `https://vinculaterritorio.cl/auth/callback`
    - [ ] Allowed Logout URLs: `https://vinculaterritorio.cl`
    - [ ] Allowed Web Origins: `https://vinculaterritorio.cl`
    - [ ] Type: `Single Page Application`
  
  - [ ] **vt-api** (Machine-to-Machine)
    - [ ] Client credentials grant habilitado
    - [ ] Scope: `openid profile email`

- [ ] **Rules/Actions**:
  - [ ] Script para cargar `organization_id` desde DB en token (si aplica)
  - [ ] Logging: desactivado para PII (o sanitizado)

### 5.2 Sesión (BFF)

- [ ] **Cookies HttpOnly + Secure + SameSite=Lax**:
  - [ ] `vt_sid` (session ID)
  - [ ] Dominio: `.vinculaterritorio.cl`
  - [ ] Path: `/`
  - [ ] Max-Age: 24 horas (ajustar según política)
  - [ ] HttpOnly: ✓
  - [ ] Secure: ✓ (solo HTTPS)

- [ ] **Validación de tokens**:
  - [ ] Token refresh automático (si vence en < 5 min)
  - [ ] Logout revoca sesión en servidor
  - [ ] Comando de test:
    ```bash
    curl -i -b "vt_sid=..." https://api.vinculaterritorio.cl/api/v1/identity/profile
    ```

### 5.3 Roles & Autorización (RLS)

**Roles:** Definidos en `data/roles.md` (inmutables)

- [ ] **gestor_institucional**:
  - [ ] Puede: Estructurar necesidades (POST `/needs/:id/ai-suggest`)
  - [ ] Organización esperada: Universidad (`organization.kind = 'universidad'`)

- [ ] **gestor_regional**:
  - [ ] Puede: Ver contexto, cambiar org
  - [ ] Organización esperada: Operador (`organization.kind = 'operador'`)
  - [ ] NO puede: Crear necesidades (admisibilidad está fuera VS-01)

- [ ] **representante_empresarial**:
  - [ ] Puede: Crear necesidades (POST `/needs`)
  - [ ] Organización esperada: Empresa (`organization.kind = 'empresa'`)

- [ ] **Policy Guard** (`policy.guard.ts`):
  - [ ] Valida roles antes de ejecutar acción
  - [ ] Retorna `403 Forbidden` si rol insuficiente
  - [ ] Test: `pnpm --dir apps/api test` pasa 7/7

### 5.4 Auditoría

- [ ] **Tabla `audit_event`**: RLS FORCE
  - [ ] Campos: `id`, `organization_id`, `actor_id`, `action`, `resource_type`, `resource_id`, `detail`, `created_at`
  - [ ] `detail`: Solo IDs, nunca PII (ver `data/privacidad.md` §2)
  - [ ] Retention: 2 años (política de negocio)

- [ ] **Eventos auditados**:
  - [ ] `need.create` ✓
  - [ ] `need.update` ✓
  - [ ] `need.convert` ✓
  - [ ] `challenge.create` ✓

---

## 6. Dominio & HTTPS

### 6.1 DNS

- [ ] **Registrar dominio**: `vinculaterritorio.cl` (o TLD final)
  - [ ] Registrador: ___________________
  - [ ] Propietario legal: ___________________
  - [ ] Contacto técnico: ___________________

- [ ] **Registros DNS**:
  - [ ] **A** (IPv4): Vercel nameservers (si aplica) o IP pública
  - [ ] **AAAA** (IPv6): Vercel (si aplica)
  - [ ] **MX**: Configurar si envía emails (admin@)
  - [ ] **TXT SPF**: `v=spf1 include:sendgrid.net ~all` (si usa SendGrid)
  - [ ] **TXT DKIM**: (si usa SendGrid / Auth0)
  - [ ] **CNAME** (si es subdominio): `api` → Railway/Render

- [ ] **TTL**: 3600s (1 hora) durante la semana de lanzamiento; bajar a 1800s después

### 6.2 SSL/TLS

- [ ] **Certificado**: Let's Encrypt (gratuito, renovación automática)
  - [ ] Proveedor: Vercel (automático) o Certbot
  - [ ] Validación: `curl -I https://vinculaterritorio.cl` → HTTP 200

- [ ] **HSTS** (HTTP Strict Transport Security):
  - [ ] Header: `Strict-Transport-Security: max-age=31536000; includeSubDomains`
  - [ ] Enviar en todas las respuestas HTTPS

- [ ] **Redirección HTTP → HTTPS**:
  - [ ] Todas las peticiones a `http://` redirigen a `https://` (301)

### 6.3 Test de DNS

```bash
# Validar DNS
nslookup vinculaterritorio.cl

# Validar HTTPS
curl -I https://vinculaterritorio.cl

# Validar HSTS
curl -I https://vinculaterritorio.cl | grep Strict-Transport
```

---

## 7. Monitoreo & Alertas

### 7.1 Logging

- [ ] **Servicio elegido**: Sentry / DataDog / LogRocket / Loki
  - [ ] **Recomendación**: Sentry (errores) + LogRocket (sesiones) para SaaS
  - [ ] Servicio elegido: ___________________

- [ ] **Eventos capturados**:
  - [ ] Errores 5xx (automático en Sentry)
  - [ ] Latencia de API (> 1000ms)
  - [ ] Fallos de autenticación (login incorrecto, token expirado)
  - [ ] Cambios de contexto (user.context_changed)

- [ ] **PII**: NUNCA loguear
  - [ ] Nombres, emails, teléfono, cédula
  - [ ] Tokens, contraseñas, claves API
  - [ ] Configurar redaction en Sentry (PII scrubbing)

- [ ] **Rotación de logs**:
  - [ ] Retención: 90 días en hot storage, archivar a S3 después

### 7.2 Alertas

| Evento | Umbral | Acción | Escalada |
|--------|--------|--------|----------|
| Error rate > 5% | 5m | Slack #incidents | Pagerduty |
| DB latency > 500ms | 10m | Email | Escalada DBA |
| CPU > 80% | 5m | Email | Escalada DevOps |
| OOM (memory) | Inmediato | Página on-call | Escalada DevOps |
| Auth failures > 100/5m | 5m | Email | Investigar |
| GEMINI quota > 80% | 1h | Email | Optimizar / Recomprar |

- [ ] **Canales configurados**:
  - [ ] Slack: `#incidents`, `#alerts-prod`
  - [ ] PagerDuty: On-call rotation
  - [ ] Email: ops@vinculaterritorio.cl

- [ ] **Escalada**:
  - [ ] Nivel 1 (DevOps): P1 (5 min respuesta)
  - [ ] Nivel 2 (Architect): P2 (15 min)
  - [ ] Nivel 3 (CTO): P3 (1h)

### 7.3 Dashboards

- [ ] **Métricas clave (KPIs)**:
  - [ ] Uptime (SLA 99.5%)
  - [ ] Latencia P50/P95/P99 (target: <500ms)
  - [ ] Error rate (target: <0.1%)
  - [ ] User DAU / MAU
  - [ ] Needs created/converted

- [ ] **Herramienta**: Grafana / DataDog dashboard
  - [ ] URL: `https://monitoring.vinculaterritorio.cl`
  - [ ] Acceso: Solo on-call + ops team

### 7.4 Health checks

- [ ] **Endpoint `/api/v1/health`**:
  ```json
  {
    "status": "ok",
    "timestamp": "2026-09-02T10:30:00Z",
    "checks": {
      "database": "ok",
      "gemini": "ok",
      "auth0": "ok"
    }
  }
  ```

- [ ] **Intervalo**: Cada 30 segundos (desde Vercel)
- [ ] **Test**: `curl https://api.vinculaterritorio.cl/api/v1/health`

---

## 8. Rollback & Disaster Recovery

### 8.1 Rollback automático

- [ ] **Vercel**: Revertir a última build estable (1 click)
  - [ ] Documentación: Deploy → Recent Deployments → Rollback
  - [ ] Tiempo: < 5 minutos

- [ ] **Base de datos**: PITR (Point-in-Time Recovery)
  - [ ] Ventana: Últimas 7 días
  - [ ] RTO (Recovery Time Objective): < 1 hora
  - [ ] RPO (Recovery Point Objective): < 15 minutos
  - [ ] Comando de test: 
    ```bash
    # Simular restore a hace 1 hora
    pg_restore -d vinculaterritorio_test backup_2026-09-02_09:00.sql
    ```

### 8.2 Backup & Restore

- [ ] **Backup automático**:
  - [ ] Frecuencia: Cada 6 horas (mín. 4/día)
  - [ ] Tipo: Full + incremental
  - [ ] Almacenamiento: AWS S3 / GCS (fuera de región principal)
  - [ ] Retención: 30 días

- [ ] **Procedimiento de restauración** (documentado):
  - [ ] Paso 1: Parar tráfico (Vercel toggle, DNS TTL bajo)
  - [ ] Paso 2: Restaurar DB desde backup
  - [ ] Paso 3: Validar integridad (test suite)
  - [ ] Paso 4: Reactivar tráfico
  - [ ] Tiempo total: ≤ 30 minutos

- [ ] **Test de restore** (trimestral):
  - [ ] Restaurar a DB de test
  - [ ] Validar: `pnpm --dir apps/api test` pasa
  - [ ] Documentar resultado en `gobernanza/DISASTER_RECOVERY_TESTS.md`

### 8.3 Plan de escalada

- [ ] **Escenario 1**: Errores 5xx en producción
  - [ ] T+5m: Alertas disparan
  - [ ] T+10m: On-call revisa logs
  - [ ] T+15m: Decidir rollback vs. hotfix
  - [ ] T+30m: Estado comunicado a stakeholders

- [ ] **Escenario 2**: Corrupción de datos (DB)
  - [ ] T+5m: RLS detecta acceso anómalo
  - [ ] T+10m: Aislar tabla afectada
  - [ ] T+20m: Restore desde backup a T-24h
  - [ ] T+60m: Validar integridad

- [ ] **Escenario 3**: Ataque DDoS / Seguridad
  - [ ] T+2m: Vercel mitiga automático
  - [ ] T+5m: Activar WAF (si está implementado)
  - [ ] T+15m: Revisar logs, bloquear IPs
  - [ ] T+1h: Comunicación a usuarios si afecta SLA

- [ ] **On-call rotation**:
  - [ ] Semana 1: _________________
  - [ ] Semana 2: _________________
  - [ ] Semana 3: _________________
  - [ ] Semana 4: _________________

---

## 9. Verificaciones pre-lanzamiento

### 9.1 Pruebas funcionales (Smoke test)

```bash
# 1. Frontend carga sin errores
curl -I https://vinculaterritorio.cl
# Esperado: HTTP 200, header Strict-Transport-Security

# 2. API health check
curl https://api.vinculaterritorio.cl/api/v1/health
# Esperado: {"status":"ok"}

# 3. Login flow (mock o Auth0)
curl -X POST https://api.vinculaterritorio.cl/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com"}'
# Esperado: HTTP 302 o 200 + cookie vt_sid

# 4. Context switching
curl -b "vt_sid=..." https://api.vinculaterritorio.cl/api/v1/contexts
# Esperado: HTTP 200 + JSON array

# 5. Crear necesidad (representante_empresarial)
curl -X POST https://api.vinculaterritorio.cl/api/v1/needs \
  -H "Authorization: Bearer ..." \
  -H "Content-Type: application/json" \
  -d '{"title":"Necesidad test","description":"Test"}'
# Esperado: HTTP 201 + id de necesidad

# 6. IA suggestion (S-006)
curl -X POST https://api.vinculaterritorio.cl/api/v1/needs/:id/ai-suggest \
  -H "Authorization: Bearer ..."
# Esperado: HTTP 200 + suggestion JSON

# 7. Auditoría (verificar log)
curl https://api.vinculaterritorio.cl/api/v1/audit-events \
  -H "Authorization: Bearer ..."
# Esperado: HTTP 200 + eventos recientes
```

### 9.2 Pruebas de seguridad

- [ ] **OWASP Top 10**:
  - [ ] A01 (Broken Access Control): RLS testeable
  - [ ] A02 (Cryptographic Failures): Encryptación in-transit (HTTPS)
  - [ ] A03 (Injection): Prepared statements (ORM)
  - [ ] A04 (Insecure Design): AuthZ per-action
  - [ ] A05 (Security Misconfiguration): Checklist completada
  - [ ] A07 (Identification & Authentication): Auth0 + HttpOnly cookies
  - [ ] A08 (Software & Data Integrity): Dependencias auditadas (`npm audit`)

- [ ] **Auditoría de código**:
  - [ ] `pnpm run audit` (npm) sin vulnerabilidades críticas
  - [ ] No hay hardcoded secrets (buscar con `git-secrets` o similar)
  - [ ] No se loguea PII

- [ ] **Penetration testing** (opcional pero recomendado):
  - [ ] Alcance: API endpoints + login
  - [ ] Fechas propuestas: Semana antes de lanzamiento
  - [ ] Empresa: Seleccionar proveedor local o regional

### 9.3 Rendimiento

- [ ] **Lighthouse (Next.js)**:
  - [ ] Performance: ≥ 85
  - [ ] Accessibility: ≥ 95
  - [ ] Best Practices: ≥ 90
  - [ ] SEO: ≥ 90
  - [ ] Comando: `pnpm --dir apps/web audit`

- [ ] **API latencia (p95)**:
  - [ ] GET `/needs`: < 200ms
  - [ ] POST `/needs/:id/ai-suggest`: < 3000ms (Gemini API)
  - [ ] POST `/needs/:id/convert`: < 500ms
  - [ ] Herramienta: Apache Bench o k6

- [ ] **Load testing** (opcional):
  - [ ] Herramienta: k6 / Locust
  - [ ] Escenario: 100 usuarios simultáneos
  - [ ] Duración: 5 minutos
  - [ ] Criterio: Error rate < 1%, p95 < 1s
  - [ ] Script: Documentar en `docs/performance/load-test.ts`

### 9.4 Conformidad

- [ ] **Ley 21.719** (PII):
  - [ ] [ ] Evaluación legal: ___________________
  - [ ] [ ] Consentimiento recabado: ✓
  - [ ] [ ] Derecho al olvido implementado: (P-04 abierta)
  - [ ] [ ] DPA con proveedores: ___________________

- [ ] **WCAG 2.2 AA**:
  - [ ] `pnpm run check:contrast` pasa 47/47 AA
  - [ ] Prueba de teclado: Todas las secciones navegables
  - [ ] Screen reader: Testear con NVDA / JAWS

- [ ] **Tokens CSS**:
  - [ ] Tokens.css centralizado: ✓
  - [ ] Cero literales de color en componentes: ✓
  - [ ] Cero `--vt-p-*` consumido: ✓

---

## 10. Comunicación & Documentación

### 10.1 Documentación

- [ ] **Runbook operacional**:
  - [ ] Ubicación: `docs/operaciones/RUNBOOK.md`
  - [ ] Incluye: Deployment, rollback, troubleshooting
  - [ ] Audiencia: DevOps + on-call engineers

- [ ] **Guía de usuario**:
  - [ ] Ubicación: `docs/usuario/GUIA.md`
  - [ ] Incluye: Login, crear necesidad, estructurar con IA, convertir
  - [ ] Idioma: Español (chileno)

- [ ] **Postman / OpenAPI collection**:
  - [ ] Ubicación: `docs/api/openapi.yaml` (autogenerado)
  - [ ] Endpoints: Todos los de S-001..S-008
  - [ ] Publicado en: Postman / Swagger Hub

### 10.2 Comunicación interna

- [ ] **Stakeholders notificados**:
  - [ ] [ ] Dueño del producto: ___________________
  - [ ] [ ] Equipo de soporte: ___________________
  - [ ] [ ] Finance (para costos): ___________________

- [ ] **Plan de comunicación**:
  - [ ] T-7 días: Anuncio de lanzamiento
  - [ ] T-1 día: Final status check
  - [ ] T+0: Lanzamiento + blog post
  - [ ] T+1 día: Validación con usuarios pilotos

### 10.3 Comunicación externa

- [ ] **Página de status** (opcional):
  - [ ] URL: `status.vinculaterritorio.cl`
  - [ ] Herramienta: StatusPage.io / Cachet
  - [ ] Notificaciones: Email + RSS

- [ ] **FAQ en web**:
  - [ ] "¿Cómo creo una cuenta?"
  - [ ] "¿Quiénes pueden ver mi necesidad?"
  - [ ] "¿Cómo funciona la IA?"

---

## 11. Post-lanzamiento (primeras 48 horas)

### 11.1 Validación

- [ ] **Smoke test cada 1 hora**:
  - Ejecutar comando de prueba (9.1) manualmente
  - Documentar en `gobernanza/LAUNCH_LOG.md`

- [ ] **Error rate < 0.5%**:
  - Revisar Sentry cada 30 min
  - Investigar picos

- [ ] **Usuarios pilotos**:
  - [ ] 5 usuarios de test: ___________________
  - [ ] Retroalimentación esperada en 24h
  - [ ] Bloqueadores: Escalar si ocurren

### 11.2 Escalada rápida

- [ ] **Problemas menores** (UX):
  - [ ] Crear issue en GitHub → backlog
  - [ ] Agendar fix para semana 1

- [ ] **Bloqueadores críticos**:
  - [ ] Rollback inmediato (ver 8.1)
  - [ ] Postmortem en 24h

---

## 12. Checklist final

**Marcar cada item antes de dar por completada esta sección.**

### Infraestructura
- [ ] Vercel projects creados y linked a repo
- [ ] Railway / Render activo con vt-api
- [ ] PostgreSQL 18+ instanciado y accesible
- [ ] Backups automáticos configurados

### Secretos
- [ ] Todas las env vars en Vercel
- [ ] Todas las env vars en Railway/Render
- [ ] Secrets rotados y securizados (no en git)
- [ ] Acceso a secretos limitado a SRE/DevOps

### Base de datos
- [ ] Migraciones DDL ejecutadas (0001–0003)
- [ ] RLS FORCE en need/challenge/audit_event
- [ ] Data de test (Ñuble) cargada
- [ ] Conexión testeable desde vt-api

### API & Contratos
- [ ] OpenAPI YAML validado
- [ ] Todos los endpoints S-001..S-008 implementados
- [ ] Manejo de errores: 500→VT_*, 503→VT_*
- [ ] PolicyGuard testeable (7/7 tests pasan)

### Seguridad
- [ ] Auth0 configurado (PKCE + HttpOnly cookies)
- [ ] Roles: gestor_institucional, gestor_regional, representante_empresarial
- [ ] RLS funcionando en cada query
- [ ] Auditoría sin PII en `detail`

### Dominio & TLS
- [ ] DNS registrado (A, AAAA, MX, TXT)
- [ ] SSL/TLS activo (Let's Encrypt)
- [ ] HSTS header presente
- [ ] HTTP 301 → HTTPS

### Monitoreo
- [ ] Sentry integrado (error tracking)
- [ ] Alertas configuradas (Slack, PagerDuty)
- [ ] Dashboards Grafana/DataDog listos
- [ ] Health check endpoint testeable

### Rollback & DR
- [ ] Procedimiento de rollback documentado
- [ ] PITR habilitado en DB
- [ ] Backup automático cada 6h
- [ ] Test de restore exitoso

### Documentación
- [ ] Runbook operacional escrito
- [ ] Guía de usuario disponible
- [ ] OpenAPI publicado
- [ ] FAQ actualizado

### Comunicación
- [ ] Stakeholders notificados
- [ ] Plan de lanzamiento acordado
- [ ] Usuarios pilotos identificados
- [ ] On-call rotation confirmada

---

## 13. Firmas y aprobación

| Rol | Nombre | Firma | Fecha |
|-----|--------|-------|-------|
| Dueño del producto | _______________ | ___ | ___ |
| Líder técnico | _______________ | ___ | ___ |
| DevOps / SRE | _______________ | ___ | ___ |
| Seguridad | _______________ | ___ | ___ |

**Fecha de lanzamiento prevista:** ___________________

**Cambios de última hora:** (de haberlos, documentar aquí y re-firmar)

---

## 14. Referencias

- [`STACK_TECNOLOGICO_SAAS.md`](STACK_TECNOLOGICO_SAAS.md) — Arquitectura v1.3
- [`spec.md`](spec.md) — Slices S-001 a S-009
- [`data/roles.md`](data/roles.md) — Roles de membresía
- [`CLAUDE.md`](CLAUDE.md) — Instrucciones permanentes
- Vercel docs: https://vercel.com/docs
- Railway docs: https://docs.railway.app
- PostgreSQL RLS: https://www.postgresql.org/docs/18/ddl-rowsecurity.html
- Auth0 docs: https://auth0.com/docs
- OpenAPI spec: https://spec.openapis.org/oas/v3.0.3

---

**Última actualización:** 2026-09-02  
**Próxima revisión:** T+1 semana (post-lanzamiento)
