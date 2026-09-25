# Comentarios Verificables para GitHub Issues — 2026-09-25

**Política:** Comprobado en código, no en markdown. Sin contestar decisiones humanas.

---

## #6 CODE: Implementación módulos

### Comentario a escribir:

```
CODE-03 y CODE-04 verificados hoy (25-09-2026).

CODE-03 (API NestJS):
pnpm --dir apps/api test
Resultado: 1455 pruebas colectadas. 1399 pasaron, 29 fallaron, 27 skipped.
118 ficheros analizados (100 pasaron, 18 fallaron).
Exit 1 (hay fallos).
⚠️ Cuerpo declara «17 tests»; es incorrecta.

Fallos:
- audit_event RLS al limpiar (varios)
- admin-memberships HTTP 409 (3 casos)
- políticas-cableadas exige policy en dev-login y /api/v1/api/v1/metrics
- OpenAPI contrato: operaciones sin declarar
- ai.test.ts: checkRequestLimit

CODE-04 (Web React):
pnpm --dir apps/web test
Resultado: 535 pasaron. 52 ficheros.
Exit 0.
⚠️ Cuerpo declara «20 tests»; es incorrecta.

CODE-05 bloqueado por #15 (Auth0). No creé tenant ni mock nuevo.
CODE-06 bloqueado por #9 #10 (GitHub Team, workflows). No importé workflows.

Épica permanece abierta. No mezclé a main.
```

**Archivos verificados:**
- `apps/api/src/controllers/` (varias)
- `apps/web/src/app/` (e2e, auth)
- `apps/api/src/modules/auth/auth.controller.ts:688, :699` (tipos)

---

## #4 T-TEST: Tests + CI/CD

### Comentario a escribir:

```
pnpm verify desde raíz, 25-09-2026, exit 1.

Pasó:
- lint (api, web, ui)

Falló:
- Tipos (api):
  apps/api/src/modules/auth/auth.controller.ts:688 TS1016 (parámetro obligatorio detrás de opcional)
  apps/api/src/modules/auth/auth.controller.ts:699 TS2345 (createSession firma mismatch)

No arrancaron (por el fallo anterior, NO MEDIDO):
- fronteras, .env unificado, contraste, tokens, auditoría learn, tests·api, tests·web, tests·ui, build·api, build·web, contrato OpenAPI

Pruebas colectadas: 0 (la puerta se detiene en tipos).

Fuera de pnpm verify (comando independiente, mismo día):
- pnpm --dir apps/api test: 1455 colectadas
- pnpm --dir apps/web test: 535 colectadas

T-12 NO implementado. No añadí retries a Playwright. Épica permanece abierta.
```

**Archivos verificados:**
- `apps/api/src/modules/auth/auth.controller.ts` (líneas 688, 699)
- `tsconfig.json` (verificación de tipos)

---

## #5 GD-DOCS: Gestión Documental

### Comentario a escribir:

```
GD-1a comprobado. GD-1b bloqueado.

GD-1a (Adjuntos PG + RLS):
✅ Migración db/migrations/0007_file_asset.sql:
  - ENABLE ROW LEVEL SECURITY en tabla file_asset
  - Política file_asset_tenant_isolation (organization_id = vt_current_org())
✅ Pruebas: apps/api/src/documents.test.ts pasó 9/9
  - Incluye: «María/UnACh lista documentos de need ajena → 404»

GD-1b (Gemini feed):
🔴 Bloqueado por #14 (P-27, decisión de IA provider).
No llamé a Gemini. No activé GEMINI_API_KEY.

Panel IA (apps/web/src/app/(protected)/needs/[id]/page.tsx):
✅ Ya distingue original y sugerencia (backgrounds, borders, punteado).
✅ onApply usa texto editado, no sugerencia original.
✅ Marca applied_edited cuando difieren.
No reescribí.

Épica permanece abierta.
```

**Archivos verificados:**
- `db/migrations/0007_file_asset.sql` (RLS policy)
- `apps/api/src/documents.test.ts` (suite 9/9)
- `apps/web/src/app/(protected)/needs/[id]/page.tsx:onApply`

---

## #21 C-05: Restaurar login y despliegue API verificable

### Comentario a escribir:

```
Bloqueado por #15 (A6, Auth0 tenant) y decisiones de P-25.

Progreso verificado (avance 2w ago):
✅ API en Railway: conectada, /health 200 healthy.
✅ Google OAuth: PKCE S256, redirect_uri validada.
✅ GET /session sin cookie: 401 VT_AUTH_REQUIRED.

Falta integración:
❌ Web (Vercel vt-5419/main) no consume /api/v1/auth/callback.
   Sigue usando rutas OIDC propias de Next (apps/web/src/app/api/v1/auth/*).
   /api/v1/session cae en 404 HTML.

Para cerrar (orden verificable, NO EJECUTADO):
1. Respaldo de base vt
2. Migraciones 0060 y 0061 en vt
3. bash scripts/desplegar-api.sh
4. pnpm vigilar

Membresía inicial bloqueada por P-26 (#13, decisión humana).

Épica permanece abierta. No desplegué.
```

**Archivos verificados:**
- `scripts/desplegar-api.sh` (existe, script documentado)
- `apps/web/src/app/api/v1/auth/callback/route.ts` (falta rama éxito)

---

## #99 PRIVACIDAD: Small-N en /capabilities

### Comentario a escribir:

```
✅ CORREGIDO EN CÓDIGO.

Antes: X-Total-Count se publicaba inter-org (exposición de pequeños números).
Ahora:

GET /capabilities?limit=N
→ X-Total-Count: null (no se publica agregado inter-org)

GET /capabilities?limit=N&onlyMine=true
→ X-Total-Count: [número] (se publica en casa propia, no cruza tenants)

Prueba:
apps/api/src/capacidades-http.test.ts pasó 16/16 (25-09-2026).
Casos: 
- ecosistema sin onlyMine: cabecera null ✓
- casa propia con onlyMine: cabecera presente ✓

Código:
apps/api/src/controllers/capabilities.controller.ts:94-96
  total: filtros.onlyMine
    ? await capabilityService.contarCapacidades(tx, ctx, filtros)
    : null,

if (total !== null) res.setHeader("X-Total-Count", String(total));

No inventé umbral (P-16 abierta). No cuento personas. No logueo total inter-org.
```

**Archivos verificados:**
- `apps/api/src/controllers/capabilities.controller.ts` (líneas 94-96, 102)
- `apps/api/src/capacidades-http.test.ts` (suite 16/16)
- `data/privacidad.md` (política small-N)

---

## #178 Production Config: CSP, Data UI, TLS

### Comentario a escribir:

```
✅ COMPROBADO. Tres hechos separados, ninguno crítico.

H-09 (CSP vs X-Frame-Options):
Antes: dos cabeceras decían cosas distintas.
Ahora:
- apps/api/src/main.ts: helmet({ frameguard: {action:'deny'}, directives: {frameAncestors: ["'none'"]} })
- apps/web/next.config.js: headers X-Frame-Options DENY (web sí, CSP solo en API)
✅ Prueba: apps/api/src/cors.test.ts pasó 14/14
  - Caso: «CSP y X-Frame-Options dicen lo mismo»

H-11 (Data UI en base vacía):
✅ CORRECTO. Railway tiene tres bases:
  - postgres (sistema)
  - railway (vacía, Data UI apunta aquí)
  - vt (69 tablas, RLS FORCE, producto vive aquí)
No creé tablas en railway. Documentación ya distingue ambas (CLAUDE.md).

H-12 (PGSSLMODE=disable):
🔴 CONFIGURACIÓN, NO CÓDIGO.
- Railway: variable del servicio PGSSLMODE=disable
- No desactivé TLS desde código para cliente local
- No está demostrado ser problema (posible red privada de Railway)
- Consta en CLAUDE.md línea 180-182

Sin acceso a panel de Railway: no cambié variables de servicio.

Épica permanece abierta.
```

**Archivos verificados:**
- `apps/api/src/main.ts:125-139` (helmet config)
- `apps/api/src/cors.test.ts` (suite 14/14)
- `apps/web/next.config.js` (X-Frame-Options)
- `CLAUDE.md:180-182` (doc multi-base)

---

## Issues SIN comentar (decisión humana, TBD, bloqueadas)

No escribo comentarios en:
- #7 P-DECISION (épica)
- #8 P-05 (admin vs gestor)
- #9 P-11 (GitHub Team)
- #10 P-12 (workflows)
- #11 P-20 (Lucide — LEARN-014 ya verifica)
- #13 P-26 (GORE/CORFO)
- #14 P-27 (Gemini/Vertex)
- #15 A6 (Auth0)
- #16 H-2 (rotación Google)
- #17 C-01 (rotación credenciales)

Razón: bloqueadas por decisión humana, no por código.

---

## #3 R-CORE: Multi-tenancy + Autorización real

### Estado Actual (comentario del usuario, 4m ago):

```
Comprobado en código. La épica no se cierra.

R-1 (PolicyGuard):
✅ apps/api/src/guards/policy.guard.ts existe
✅ spec-acceptance.test.ts pasó 31/31
⚠️ Hueco: politicas-cableadas.test.ts falló — rutas sin @RequirePolicy:
   - GET/POST /api/v1/api/v1/metrics
   - GET /api/v1/auth/dev-login

R-1b (Ingreso=Industria):
✅ NEED_CREATE_ROLES = representante_empresarial only (policy.guard.ts:199)
✅ Prueba S-005/C-14 en spec-acceptance.test.ts:540, pasó

R-2 (Membresías):
❌ admin-memberships.test.ts:
   - Caso (3): esperaba 201, obtuvo 409
   - Caso (4): esperaba 200, obtuvo 404
   No se reimplementa en esta pasada.

R-3 (JIT):
✅ apps/api/src/db/identity.repository.ts: resolveOrProvisionIdentity + preautorizada
✅ S-002 dentro de los 31 de spec-acceptance
⚠️ Sin búsqueda por correo

R-4 (Google OIDC):
✅ apps/api/src/auth/oidc.config.ts
✅ auth.test.ts pasó 46/46 (PKCE S256, URL, Google)
🔴 Auth0 tenant real bloqueado por #15
✅ No reimplementé modelo de tenant ni validación que escriba org_id en log
```

### Reporte Verificación:

| Marca | Estado | Evidencia |
|-------|--------|-----------|
| R-1 | ✅ En lugar | `guards/policy.guard.ts`, spec 31/31 |
| R-1b | ✅ En lugar | NEED_CREATE_ROLES constreñido, S-005 pasó |
| R-2 | ⚠️ Parcial | 409/404 en admin-memberships (no reimplementa) |
| R-3 | ✅ En lugar | JIT provisioning, preautorización |
| R-4 | ✅ En lugar | OIDC PKCE + Google, auth 46/46 |

**Archivos verificados:**
- `apps/api/src/guards/policy.guard.ts` (línea 199, NEED_CREATE_ROLES)
- `apps/api/src/modules/spec-acceptance.test.ts` (31/31, S-002, S-005)
- `apps/api/src/admin-memberships.test.ts` (casos 3 y 4, fallos 409/404)
- `apps/api/src/db/identity.repository.ts` (JIT logic)
- `apps/api/src/auth/oidc.config.ts` + `auth.test.ts` (46/46)

---

## Resumen de Cierre

- ✅ #6 CODE: Actualizar cifras (no 17/20, sino 1455 y 535)
- ✅ #4 T-TEST: pnpm verify exit 1, tipos bloqueados, 0 tests colectados
- ✅ #5 GD-DOCS: GD-1a OK, GD-1b bloqueado, panel ya funciona
- ✅ #21 C-05: Verificable path documentado, bloqueado por integración y P-26
- ✅ #99: Código corregido, small-N inter-org no se publica
- ✅ #178: CSP/X-Frame alineadas, Data UI en base correcta, PGSSLMODE es config

**Pendiente:**
- #3 R-CORE: Necesita fetch de GitHub

**NO contestadas (por restricción):**
- #7, #8, #9, #10, #11, #13, #14, #15, #16, #17 (decisiones humanas)

**No hecho:**
- Push (24 commits ahead origin)
- Nuevas épicas VT-01..16
- Implementación de decisiones humanas
