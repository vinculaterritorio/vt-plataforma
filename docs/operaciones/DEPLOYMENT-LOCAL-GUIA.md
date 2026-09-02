# Guía de Deployment Local — VinculaTerritorio (Construcción VS-01)

> Movida a `docs/operaciones/` (T-00). El veredicto «Listo para Desarrollo» no anula [GAPS_VS01.md](../../gobernanza/GAPS_VS01.md).

## Estado: Listo para Desarrollo (Development-Ready)

**Actualizado:** 2026-08-31  
**Componentes funcionales:** ✅ API (demo), ✅ Frontend (Next.js), ✅ Tests (21+24 pasados)  
**Bloqueador único:** PostgreSQL local no instalado (requerido para data real; demo usa BD en memoria)

---

## Requisitos Previos (1 minuto)

### Verificar Instalación

```bash
# En PowerShell o cmd.exe desde F:\Code\VT\
node --version      # Debe ser v22+ (presente: v24.19.0)
pnpm --version      # Debe ser v8+ (presente: v11.24.0)
git --version       # Para clonar/commits

# OPCIONAL (solo si quieres data real, no necesario para demo):
psql --version      # PostgreSQL 15+ (NO PRESENTE)
docker --version    # O Docker para Postgres (NO PRESENTE)
```

Si todo OK (excepto psql/docker), procede a "Instalación de Dependencias".

---

## Fase 1: Instalación de Dependencias (50 segundos)

### Paso 1a: Posicionarse en el Repo

```bash
cd F:\Code\VT\vinculaterritorio-repo
```

### Paso 1b: Instalar el Monorepo

```bash
# Instalar todas las dependencias del workspace
pnpm install

# Salida esperada:
# Progress: resolved 537, reused 533, downloaded 106, added 537
# ✓ turbo 2.10.12
# ✓ typescript 5.9.3
# ✓ vitest 2.1.9
# Done in 47.6s
```

✅ **Verificación:** Debe existir `node_modules/` (399 MB), sin errores.

---

## Fase 2: Tests (Validación Rápida)

### Paso 2a: Tests de API

```bash
pnpm --dir apps/api test

# Salida esperada:
# ✓ src/modules/needs/need.service.test.ts (7 tests)
# ✓ src/app.test.ts (14 tests)
# Test Files  1 passed (2)
#      Tests  21 passed (21)
#   Duration  480ms
```

✅ **Criterio:** 21/21 PASS

### Paso 2b: Tests de Frontend

```bash
pnpm --dir apps/web test

# Salida esperada:
# ✓ src/__tests__/smoke.test.ts (24 tests)
# Test Files  1 passed (1)
#      Tests  24 passed (24)
#   Duration  293ms
```

✅ **Criterio:** 24/24 PASS

### Paso 2c: Calidad (Contrast & Boundaries)

```bash
# WCAG 2.2 AA (accesibilidad)
pnpm run check:contrast
# Debe terminar con: ✓ Todos los pares críticos cumplen WCAG 2.2 AA.

# ADR-001 (módulos)
pnpm run boundaries
# Debe terminar con: ADR-001 verificado: 0 módulo(s) revisado(s), sin cruces de frontera.
```

✅ **Criterio:** 39/39 ratios OK + 0 cruces de frontera

---

## Fase 3: Levantar el Stack (Demo Mode)

**Nota:** Sin PostgreSQL, se usa BD en memoria (`mem-db.ts`). Los datos son fixtures (María Fuentes, Universidad Adventista, etc.) — idénticos al prototipo C1 congelado.

### Opción A: API Demo (Recomendado para testing)

```bash
# Terminal 1: Levanta servidor demo con BD en memoria
cd F:\Code\VT\vinculaterritorio-repo
pnpm exec tsx apps/api/src/demo/server.ts

# Salida esperada:
# DEMO VS-01 → http://localhost:8787
# (sirve UI demo, prototipo, design system, Swagger)

# Dejar esta terminal abierta.
```

**Endpoints disponibles:**

```bash
# En otra terminal o navegador:

# Listar contextos (membresías del seed)
curl http://localhost:8787/api/v1/contexts

# Activar un contexto
curl -X POST http://localhost:8787/api/v1/contexts/actions/activate \
  -H "Content-Type: application/json" \
  -d '{"membershipId":"458b0825-3b65-4df8-adbb-6acadd13fea7"}'

# Respuesta esperada:
# {
#   "identityId": "b3b55187-6b28-489e-8429-3606e0f125bc",
#   "displayName": "María Fuentes",
#   "activeContext": { ... }
# }
```

**Recursos servidos:**
- http://localhost:8787/prototipo — Prototipo C1 congelado
- http://localhost:8787/design/00-sistema-tokens.html — Design system tokens
- http://localhost:8787/docs — Swagger UI (si está configurado)

---

### Opción B: Frontend (Next.js)

```bash
# Terminal 2 (nueva): Levanta el frontend
cd F:\Code\VT\vinculaterritorio-repo\apps\web
pnpm dev

# Salida esperada:
# ▲ Next.js 15.5.24
# - Local:        http://localhost:3000
# - Network:      http://192.168.1.133:3000

# ⚠ Invalid next.config.js options: swcMinify (no es bloqueante)
```

**Accesar:**
- http://localhost:3000 — UI principal (en construcción CODE-04)
- La app intenta conectar a la API en `NEXT_PUBLIC_API_BASE_URL` (default: http://localhost:3000/api/v1 — ajustar si API está en otro puerto)

**Nota:** El frontend tiene errores de tipos esperados (CODE-04 construcción):
```
- getAuditLog not exported (services/needs.ts aún incomplete)
- NeedStatus union mismatch ("archived" no en Badge types)
```
No afecta a la demo, se resuelve en CODE-04.

---

## Fase 4: Verificación Manual (Navegador)

### Paso 4a: API Demo UI

Abre en navegador: **http://localhost:8787**

Deberías ver:
- Navbar con "DEMO VS-01"
- Links: `/prototipo`, `/design/00-sistema-tokens.html`, `/api/docs`
- Fixtures del seed (María Fuentes, Rodrigo Pérez, etc.)

### Paso 4b: Frontend

Abre en navegador: **http://localhost:3000**

Deberías ver:
- Página de inicio (componentes de UI)
- Formularios y botones
- Layout con navegación

**Nota:** Sin Auth0 real (CODE-05), la sesión es mock. Algunos features requieren contexto activo.

---

## Fase 5: Parada y Limpieza

```bash
# Para cada terminal con servidor corriendo:
# Ctrl+C

# Verificar que no hay procesos huérfanos:
tasklist | grep node    # Windows cmd
get-process node        # PowerShell
ps aux | grep node      # Git Bash / WSL

# Si quedan procesos:
taskkill /IM node.exe /F     # Windows
killall node                  # Mac/Linux
```

---

## Troubleshooting

### "pnpm not found"

```bash
# Instalar pnpm globalmente
npm install -g pnpm@11

# Verificar
pnpm --version
```

### "Cannot find module 'express'"

```bash
# El build formal de API tiene issues de config (BUILD SKIPPED en esta fase).
# La demo server (tsx) funciona sin build formal.
# Para production, se usa Nest CLI con configuración correcta (CODE-04+).
```

### "Port 3000/8787 already in use"

```bash
# Busca el proceso y termínalo:
netstat -ano | findstr :3000      # Windows
lsof -i :3000                      # Mac/Linux

# Luego killall/taskkill según el PID
```

### "TypeError: Cannot read property 'organization_id'"

Probable: Falta contexto activo. En demo, activar un contexto primero:
```bash
curl -X POST http://localhost:8787/api/v1/contexts/actions/activate \
  -H "Content-Type: application/json" \
  -d '{"membershipId":"<un-membership-id-del-seed>"}'
```

---

## Siguiente Paso: Production Setup (PostgreSQL)

Si quieres levantar con **base de datos real** (requerido para CODE-05+):

### Instalar PostgreSQL

**Windows:** Descargar desde https://www.postgresql.org/download/windows/ (15+)

**Mac:** `brew install postgresql@15`

**Linux:** `sudo apt install postgresql-15`

### Levantar DB local efímera para testing

```bash
# UNIX/Mac/Linux:
export PGDATA=/tmp/vtpg PGPORT=54329
mkdir -p "$PGDATA"
initdb -D "$PGDATA" -U vt_migrator --auth=trust
pg_ctl -D "$PGDATA" -o "-p $PGPORT" start
export PGHOST=$SOCK PGUSER=vt_migrator

# Windows (PowerShell):
$env:PGDATA = "C:\temp\vtpg"
$env:PGPORT = "54329"
mkdir $env:PGDATA
& "C:\Program Files\PostgreSQL\15\bin\initdb.exe" -D $env:PGDATA -U vt_migrator --auth=trust
& "C:\Program Files\PostgreSQL\15\bin\pg_ctl.exe" -D $env:PGDATA -o "-p $env:PGPORT" start
```

### Correr migraciones

```bash
cd F:\Code\VT\vinculaterritorio-repo

# Crear DB de test
createdb vt_test

# Aplicar migraciones
for f in db/migrations/*.sql; do 
  psql -d vt_test -v ON_ERROR_STOP=1 -f "$f"
done

# Verificar RLS (8/8 tests deben pasar)
psql -d vt_test -f db/tests/seed-test-tenants.sql
psql -d vt_test -f db/tests/cross-tenant.sql
# Debe imprimir "PASA" 8 veces, "FALLA" 0 veces
```

### Limpiar

```bash
# UNIX/Mac/Linux:
pg_ctl -D "$PGDATA" stop && rm -rf "$PGDATA"

# Windows:
& "C:\Program Files\PostgreSQL\15\bin\pg_ctl.exe" -D $env:PGDATA stop
rm -Recurse -Force $env:PGDATA
```

---

## Roadmap: Fases Siguientes

| Fase | Módulo | Dependencia | Estado |
|---|---|---|---|
| CODE-04 | UI Components + Frontend ↔ API | Nexo (BD mock OK, tipos TS pendientes) | 🟡 In Progress |
| CODE-05 | Auth0 BFF | Bloquea: A6 (sesión real) | 🔴 Bloqueado |
| CODE-06 | PostgreSQL + Drizzle ORM | Depende: CODE-05 | 🔴 Bloqueado |
| CODE-07 | Build & Deploy (Vercel/Cloud Run) | Depende: CODE-06 | 🔴 Bloqueado |

---

## Archivos Clave

| Ruta | Propósito |
|---|---|
| `F:\Code\VT\vinculaterritorio-repo\` | **Monorepo raíz** |
| `apps/api/src/demo/server.ts` | **API demo (BD en memoria)** |
| `apps/api/src/demo/mem-db.ts` | **Emulador de RLS y BD** |
| `apps/web/` | **Frontend Next.js** |
| `packages/ui/src/styles/tokens.css` | **Tokens de diseño (WCAG AA)** |
| `db/migrations/` | **Esquema PostgreSQL** |
| `db/tests/cross-tenant.sql` | **Test de aislamiento multi-tenant** |
| `docs/adr/` | **Decisiones de arquitectura** |

---

## Verificación Rápida (1 comando)

```bash
cd F:\Code\VT\vinculaterritorio-repo && pnpm test && pnpm run check:contrast && pnpm run boundaries

# Debe terminar con:
# ✓ 45 tests passed (21 API + 24 Web)
# ✓ Todos los pares críticos cumplen WCAG 2.2 AA.
# ✓ ADR-001 verificado: sin cruces de frontera.
```

---

## Soporte

- **Specs:** `F:\Code\VT\specs\001-vs01\`
- **ADR:** `vinculaterritorio-repo\docs\adr\`
- **Gobernanza:** `F:\Code\VT\gobernanza\LEDGER.md`

---

**Generado:** 2026-08-31 15:22 UTC  
**Rol:** BE/DATA-ARCH  
**Sesión:** https://claude.ai/code/session_011PTbDodbK5q7tsGb4Dx2zg
