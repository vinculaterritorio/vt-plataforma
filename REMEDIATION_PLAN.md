# REMEDIATION_PLAN — Auditoria Forense VT_CONFLICT (2026-09-02)

## Resumen Ejecutivo

**Problema:** Error `VT_CONFLICT` en `/api/v1/auth/callback` cuando PostgreSQL no estaba disponible.

**Causa Raíz:** 
1. PostgreSQL no instalado en máquina del usuario
2. HTTP 500 (database connectivity error) no mapeado a código VT_* específico, defaulteando a `VT_CONFLICT` (business logic error)

**Estado:** ✅ Remediado en código. ⏳ Aguarda infraestructura del usuario.

---

## Paso 1: Verificaciones de Código ✅ COMPLETADO

### 1.1 Health Check en Startup (main.ts)
**Estado:** ✅ Ya implementado  
**Ubicación:** `vinculaterritorio-repo/apps/api/src/main.ts:46-55`  
**Qué hace:** Antes de que la API escuche, valida conectividad a PostgreSQL con `SELECT 1`. Si falla, sale con código 1.  
**Efecto:** Evita que la API reporte "running" cuando la BD está down.

```typescript
try {
  await getPool().query("SELECT 1");
} catch (err) {
  console.error(
    "PostgreSQL no disponible. Revisa DATABASE_URL y que el puerto de la base esté activo.",
    err instanceof Error ? err.message : "unknown",
  );
  process.exit(1);
}
```

### 1.2 Detección de Errores de Infraestructura (auth.controller.ts)
**Estado:** ✅ Ya implementado  
**Ubicación:** `vinculaterritorio-repo/apps/api/src/modules/auth/auth.controller.ts:23-33` (función) y `176-186` (uso)  
**Qué hace:** `isInfraDbError()` detecta errores de BD (ECONNREFUSED, ENOTFOUND, códigos 08xxx) y los distingue de errores de lógica.  
**Efecto:** En callback, si `resolveOrProvisionIdentity()` falla por BD, lanza HTTP 503 (SERVICE_UNAVAILABLE) en lugar de 500.

```typescript
function isInfraDbError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  if (!code) return false;
  return (
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    code === "28P01" ||
    code.startsWith("08")
  );
}

// En catch:
try {
  identity = await resolveOrProvisionIdentity(idToken.sub, claims);
} catch (err) {
  if (isInfraDbError(err)) {
    throw new HttpException(
      "No se pudo completar el ingreso porque la base de datos no está disponible.",
      HttpStatus.SERVICE_UNAVAILABLE, // HTTP 503
    );
  }
  throw err;
}
```

### 1.3 Mapeo de Códigos HTTP a Envelopes VT_* (app.module.ts)
**Estado:** ✅ Acabo de agregar (Commit 96c7c38)  
**Ubicación:** `vinculaterritorio-repo/apps/api/src/app.module.ts:28-39`  
**Cambio:** Agregadas líneas 37-38:

```typescript
const STATUS_TO_CODE: Record<number, string> = {
  400: "VT_VALIDATION_FAILED",
  401: "VT_AUTH_REQUIRED",
  403: "VT_AUTH_FORBIDDEN",
  404: "VT_NOT_FOUND",
  409: "VT_CONFLICT",
  413: "VT_VALIDATION_FAILED",
  500: "VT_INTERNAL_ERROR",        // ← NUEVO
  503: "VT_SERVICE_UNAVAILABLE",   // ← NUEVO
};
```

**Efecto:** GlobalExceptionFilter ahora mapea:
- HTTP 503 → `VT_SERVICE_UNAVAILABLE` (no `VT_CONFLICT`)
- HTTP 500 → `VT_INTERNAL_ERROR` (no `VT_CONFLICT`)

---

## Paso 2: Infraestructura — LO QUE DEBE HACER EL USUARIO

### 2.1 Opción A: Docker (Recomendado)

Si Docker Desktop **ya está instalado** (o se instaló en background):

```powershell
cd F:\Code\VT
docker-compose up -d
```

**Espera:** ~30 segundos para que PostgreSQL inicie + migraciones.

**Verifica:**
```powershell
docker-compose ps
# Debería mostrar 3 servicios en status "Up"
```

### 2.2 Opción B: PostgreSQL Local Manual

Si Docker **no funciona**:

1. **Descarga PostgreSQL 18:**
   - Sitio oficial: https://www.postgresql.org/download/
   - Windows: Usa el instalador EDB
   - Puerto: 5432 (o cambiar `.env`)

2. **Crea usuario y BD:**
   ```sql
   CREATE USER vt_migrator WITH PASSWORD 'vt_password_dev';
   CREATE USER vt_app;
   CREATE DATABASE vt_dev OWNER vt_migrator;
   ```

3. **Aplica migraciones:**
   ```bash
   cd F:\Code\VT\vinculaterritorio-repo
   psql -U vt_migrator -d vt_dev -f db/migrations/001_bootstrap.sql
   # Repetir para todos los archivos en db/migrations/
   ```

4. **Configura `.env` en raíz:**
   ```
   DATABASE_URL=postgresql://vt_app@127.0.0.1:5432/vt_dev
   ```

---

## Paso 3: Verificación del Flujo Completo

### 3.1 Tests Unitarios
```bash
cd F:\Code\VT\vinculaterritorio-repo
pnpm --dir apps/api test
# Debe pasar 7/7
```

### 3.2 Health Checks
```bash
# Verificar que API arranca sin errores
pnpm --dir apps/api dev

# Esperado:
# ✓ VS-01 API running on http://localhost:3001/api/v1
```

### 3.3 Flujo OAuth Completo (Manual)

**En el navegador:**

1. Abre `http://localhost:3000`
2. Haz clic en **Login**
3. Autoriza con Google (o cuenta de test si usas mock)
4. **Esperado:** Redirige a `/` (home) con sesión activa

**Verifica que:**
- ✅ Cookie `vt_sid` se establece (HttpOnly, SameSite=Lax)
- ✅ Perfil carga con nombre de usuario
- ✅ Contextos (organizaciones) disponibles
- ✅ Menú de navegación funciona

**Si falla en callback, verifica logs:**

```bash
# En otra terminal
docker-compose logs -f api
# o
pnpm --dir apps/api dev   # Muestra logs en terminal actual
```

**Busca estos patrones:**

```
✅ CORRECTO (BD disponible):
"✓ VS-01 API running on http://localhost:3001/api/v1"

❌ INCORRECTO (BD no disponible):
"PostgreSQL no disponible. Revisa DATABASE_URL..."
process.exit(1)

❌ INCORRECTO (error en callback):
"Callback error: connect ECONNREFUSED 127.0.0.1:5432"
(Significa BD está down; debe arrancar PostgreSQL/Docker)
```

---

## Paso 4: Validar Códigos de Error

### 4.1 Probar Error 503 (BD Intencionalmente Down)

**Con PostgreSQL corriendo:**

1. **Parar PostgreSQL:**
   ```bash
   docker-compose pause postgres
   # o en Windows: services.msc → PostgreSQL → Stop
   ```

2. **Intenta login:**
   - Abre `http://localhost:3000`
   - Haz clic en Login
   - Completa OAuth con Google

3. **Verifica respuesta de error:**
   ```
   {
     "error": {
       "code": "VT_SERVICE_UNAVAILABLE",  // ← CORRECTO (era VT_CONFLICT)
       "message": "No se pudo completar el ingreso porque la base de datos no está disponible.",
       "correlationId": "..."
     }
   }
   ```

4. **Reactiva PostgreSQL:**
   ```bash
   docker-compose unpause postgres
   ```

### 4.2 Probar Error 401 (OAuth Fallido)

1. **Con BD corriendo, intenta login pero **rechaza** la autorización en Google:**
   ```
   {
     "error": {
       "code": "VT_AUTH_REQUIRED",  // ← CORRECTO (no VT_CONFLICT)
       "message": "No pudimos validar tu identidad...",
       "correlationId": "..."
     }
   }
   ```

---

## Verificaciones Finales (Definición de Hecho)

Marcar como ✅ cuando:

- [ ] **BD disponible:** PostgreSQL corre en puerto 5432 (o configurado en `.env`)
- [ ] **API arranca:** `pnpm --dir apps/api dev` sin errores
- [ ] **Tests pasan:** `pnpm --dir apps/api test` → 7/7
- [ ] **Login completo:** Puedo autorizar con Google y llego a `/` con sesión
- [ ] **Perfil carga:** Veo nombre, email, organizaciones
- [ ] **Contextos cargan:** Puedo seleccionar una organización
- [ ] **Código 503 correcto:** BD down → `VT_SERVICE_UNAVAILABLE`, no `VT_CONFLICT`
- [ ] **Código 401 correcto:** OAuth fallo → `VT_AUTH_REQUIRED`, no `VT_CONFLICT`
- [ ] **Logs claros:** Sin stack traces al cliente, detalles solo en servidor

---

## Resumen Técnico de la Auditoria

| Aspecto | Hallazgo | Remediado |
|---------|----------|-----------|
| **Health check en startup** | ✅ Ya existía en main.ts | ✅ Verificado |
| **Detección BD down** | ✅ Ya implementado en auth.controller.ts (isInfraDbError) | ✅ Verificado |
| **HTTP 503 en BD down** | ✅ Ya lanzado por auth.controller | ✅ Verificado |
| **Mapeo 503 → VT_SERVICE_UNAVAILABLE** | ❌ Faltaba en STATUS_TO_CODE | ✅ Agregado (Commit 96c7c38) |
| **Mapeo 500 → VT_INTERNAL_ERROR** | ❌ Faltaba en STATUS_TO_CODE | ✅ Agregado (Commit 96c7c38) |
| **Mensaje usuario claro** | ✅ "BD no disponible" en lugar de stack | ✅ Verificado |

---

## Próximas Tareas del Proyecto

Una vez PostgreSQL esté corriendo y el login completo funciona:

1. **S-005:** Pantalla de detalle de necesidad con panel de IA (integrar Gemini)
2. **CODE-03:** 14 endpoints REST (conversos, IA suggestions, audit log)
3. **Tanda 2 UI:** Combobox, Alert, Toast, Card, Skeleton, Empty State

---

## Contacto y Dudas

- **PostgreSQL no arranca:** Verifica puerto, credenciales en `.env`
- **Docker no existe:** Instala desde https://www.docker.com/products/docker-desktop
- **Tests fallan:** `pnpm --dir apps/api test --reporter=verbose`
- **OAuth Google falla:** Verifica `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET` en `.env`

---

**Commit:** `96c7c38` (Audit fix en app.module.ts)  
**Rama:** `dev`  
**Fecha:** 2026-09-02  
**Auditor:** Claude Code (Haiku 4.5)
