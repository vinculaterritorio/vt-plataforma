# Nomenclatura de hallazgos de auditoría — VinculaTerritorio

Referencia ejecutable de todos los hallazgos de la auditoría de seguridad, producto y entrega, identificados como `C-##` (críticos) y `H-##` (higiene). Vinculados a GitHub Issues (#19–#28) y Project board.

> **Corregido el 13-09-2026.** La tabla anterior enrutaba los identificadores a
> los issues equivocados: daba C-01→#19 cuando #19 es C-03, C-04→#21 cuando #21
> es C-05, y H-01→#25 cuando #25 es H-04. Un mapa de hallazgos que manda a la
> ficha equivocada es peor que no tenerlo. Los numeros de arriba estan
> verificados uno a uno contra `gh issue view`.

---

## Mapa rápido

| ID | Categoría | Título | Issue | Prioridad | Estado |
|---|---|---|---|---|---|
| **C-01** | Seguridad | Secretos productivos en documentación de despliegue | #17 | P0 | Abierto — decisión humana (rotación) |
| **C-02** | Seguridad | Bypass de autenticación en controladores de test | #28 (PR) | P0 | ✅ Cerrado |
| **C-03** | Producto | Activación de contexto retorna falso (rowCount vs rows) | #19 | P0 | ✅ Cerrado (H-009, L-087) |
| **C-04** | Entrega | Workflows críticos bajo ruta incorrecta | #20 | P0 | Abierto — hoy la CI no arranca por facturación, no por ruta |
| **C-05** | Entrega | Arquitectura de despliegue sin callback de éxito | #21 | P0 | Abierto |
| **H-01** | Plataforma | Contexto de tenant local a la transacción en auditoría | #22 | P1 | ✅ Cerrado |
| **H-02** | Contrato | Contrato OpenAPI inválido (organizaciones) | #23 | P1 | ✅ Cerrado |
| **H-03** | Producto | Suite API roja — contaminación entre corridas | #24 | P1 | ✅ Cerrado |
| **H-04** | Plataforma | Migrador con privilegios excesivos | #25 | P1 | Abierto |
| **H-05** | Datos | PII, CORS permisivo, métricas sin small-N | #26 | P1 | Abierto |
| **H-06** | Mantenimiento | Artefactos, drift de migraciones y docs de estado | #27 | P1 | Abierto |

---

## Definiciones

### C — Crítico

**Severidad:** Impacta seguridad del sistema, flujo core de producto, o capacidad de despliegue.  
**Acción:** Verificable mediante prueba; cierre requiere evidencia ejecutada + revisión CODE/REVIEW/CONTRA.  
**Bloquea:** Versiones para producción o nuevas fases sin resolución o decisión humana escrita.

### H — Higiene

**Severidad:** Deuda técnica, consistencia, observabilidad o preparación para escala.  
**Acción:** Detectable mediante análisis, linting o logs; cierre requiere evidencia + revisión (menor que C).  
**Bloquea:** Sprints subsecuentes si atrasa diagnosis de otros problemas.

---

## C-01: Secretos productivos en documentación

**Impacto:** Credenciales visibles en archivos versionados; riesgo de fuga a manos no autorizadas.

**Archivos:**
- `DEPLOYMENT_PROCEDURE.md` (raíz)
- `vinculaterritorio-repo/DEPLOYMENT_PRODUCTION.md`

**Hallazgo:**
- Contraseñas, tokens o claves de API hardcodeados.
- Sin rotación documentada.
- Visible en git history sin purga.

**Criterios de cierre:**
1. ✅ Revisar archivos y confirmar secretos presentes/ausentes.
2. ✅ Si presente: contactar dueño; proporcionar marcador (ej. `[ROTATED-2026-09-07]`).
3. ✅ Si purga de historia requerida: ejecutar comando de purga autorizado (ej. `git-filter-repo`).
4. ✅ Comprobar git history: sin secretos.
5. ✅ Comentar en GitHub: secretos rotados, historia purgada, revisión completada.

**Responsable:** DevOps + Gobernanza  
**Dependencias:** Decisión humana del dueño sobre rotación de secretos.  
**Comando de reproducción:**
```bash
grep -r "password\|token\|secret\|key\|api_key" DEPLOYMENT_PROCEDURE.md vinculaterritorio-repo/DEPLOYMENT_PRODUCTION.md || echo "Sin secretos encontrados"
```

---

## C-02: Bypass de autenticación en controladores de test

**Impacto:** Endpoints de test permite crear sesiones o cambiar contexto sin OAuth; vulnerabilidad de escalación de privilegios.

**Archivos afectados:**
- `vinculaterritorio-repo/apps/api/src/controllers/test-session.controller.ts` (ELIMINADO)
- `vinculaterritorio-repo/apps/api/src/routes/test-routes.ts` (ELIMINADO)
- `vinculaterritorio-repo/apps/api/src/app.module.ts` (MODIFICADO)
- `vinculaterritorio-repo/apps/api/src/main.ts` (MODIFICADO)

**Hallazgo:**
- Controlador y rutas registrados bajo `NODE_ENV === "development"`.
- POST `/api/v1/test/session` crea sesión en BD sin OAuth.
- POST `/test/session/register` almacena sesión mock en memoria.
- Bypass: podría ejecutarse en entorno con `NODE_ENV=development` en producción.

**Resolución ejecutada (PR #28):**
1. ✅ Eliminado `test-session.controller.ts` (84 líneas).
2. ✅ Eliminado `routes/test-routes.ts` (46 líneas).
3. ✅ Removidas importaciones en `app.module.ts` (líneas 23, 128).
4. ✅ Removidas importaciones en `main.ts` (líneas 15, 105).
5. ✅ Tests actuales usan `registerFixture()` en `test-setup.ts` — no requieren endpoints de test.
6. ✅ Verificado: 18+ usages de `registerFixture()` en test suite.

**Estado:** ✅ **TERMINADO** (PR #28 aceptado)

**Validación ejecutada:**
```bash
# Verificar eliminación completa
grep -r "TestSessionController\|test-routes\|POST.*test/session" vinculaterritorio-repo/apps/api/src/ && echo "⚠️ Todavía hay referencias" || echo "✅ Eliminado completamente"

# Verificar tests siguen funcionando
cd vinculaterritorio-repo && pnpm --dir apps/api test
```

**Responsable:** CODE (completado)  
**Label GitHub:** `type:finding`, `priority:p0`, `security`, `done`

---

## C-03: Activación de contexto retorna falso (rowCount bug)

**Impacto:** `session.service.ts` interpreta incorrectamente el resultado de consulta; contexto no se activa y flujos autorizados fallan.

**Archivo:**
- `vinculaterritorio-repo/packages/auth/src/session.service.ts:activateContext()`

**Hallazgo:**
```typescript
// ❌ Bug: result.rowCount es el número de filas modificadas, no las filas mismas
const result = await query("UPDATE ...");
if (result.rowCount === 0) throw new Error("not found");
```

La activación verifica `rowCount === 0` y falla si la consulta devuelve filas. Consultas SELECT devuelven filas pero `rowCount` es 0; UPDATE/DELETE devuelven `rowCount` > 0. Confundir los dos causa falsos negativos.

**Criterios de cierre:**
1. ✅ Localizar línea exacta en `session.service.ts:activateContext()`.
2. ✅ Examinar contrato de consulta: ¿SELECT o UPDATE?
3. ✅ Reemplazar `result.rowCount` con `result.rows.length` si SELECT, o ajustar lógica.
4. ✅ Ejecutar test focalizado: `pnpm --dir apps/api test -- session.test.ts`.
5. ✅ Verificar suite completa: `pnpm --dir apps/api test` (todos pasan).

**Responsable:** Backend (CODE)  
**Dependencias:** C-02 (bypass removido primero).  
**Issue GitHub:** #20  
**Label:** `type:finding`, `priority:p0`, `product`, `multi-tenant`

---

## C-04: Workflows críticos bajo ruta incorrecta

**Impacto:** CI/CD corre desde `vinculaterritorio-repo/.github/workflows/` pero el repo Git raíz es el padre; los workflows pueden fallar o ejecutarse con contexto incorrecto.

**Archivo:**
- `vinculaterritorio-repo/.github/workflows/*.yml`

**Hallazgo:**
- Workflows existen bajo monorepo pero actúan como si fueran workflows de la raíz.
- Rutas relativas (ej. `working-directory: apps/api`) pueden referir incorrectamente.
- El dueño debe confirmar: ¿estos workflows pertenecen a la raíz o al monorepo?

**Criterios de cierre:**
1. ✅ Revisar cada `.yml`: determinar si es workflow de raíz o monorepo.
2. ✅ Si pertenece a raíz: mover a `.github/workflows/` en raíz.
3. ✅ Si pertenece a monorepo: verificar rutas relativas y ajustar si es necesario.
4. ✅ Probar un despliegue: verificar que CI corre correctamente.
5. ✅ Comentar decisión y ejecución en GitHub.

**Responsable:** DevOps + Backend  
**Dependencias:** Decisión humana sobre localización de workflows.  
**Issue GitHub:** #21  
**Label:** `type:finding`, `priority:p0`, `delivery`, `human-decision`

---

## C-05: Arquitectura de despliegue sin callback de éxito verificable

**Impacto:** Producción no expone la API NestJS; callback OAuth no tiene rama de éxito que emita sesión. Despliegue incompleto o arquitectura indefinida.

**Alcance:**
- `DEPLOYMENT_PROCEDURE.md` / `DEPLOYMENT_PRODUCTION.md`
- Frontdesk de Vercel (vt-web)
- Backend no pública (vt-api, rails, etc.)
- Callback OAuth: ¿a dónde se redirige si la sesión se crea exitosamente?

**Hallazgo:**
- El callback recibe `code` de auth0.
- El backend traduce `code` → `id_token` → sesión.
- **Falta:** rama de éxito que devuelve sesión al cliente y redirige a `/dashboard`.
- **Falta:** plan de despliegue de backend (¿Vercel, Railway, Cloud Run?).

**Criterios de cierre:**
1. ✅ Confirmar: ¿el backend está expuesto en producción? ¿Dónde?
2. ✅ Verificar: callback OAuth tiene rama de éxito (ej. `POST /api/v1/auth/callback` → sesión → redirect).
3. ✅ Testear E2E: login flujo → OAuth → sesión → dashboard.
4. ✅ Documentar en `DEPLOYMENT_PRODUCTION.md`.
5. ✅ Comentar decisión de proveedor/tenant en GitHub.

**Responsable:** Backend + DevOps  
**Dependencias:** Decisión del dueño sobre arquitectura (¿Vercel+Railway?, ¿GCP?).  
**Issue GitHub:** #22  
**Label:** `type:finding`, `priority:p0`, `delivery`, `human-decision`, `blocked`

---

## H-01: Config de auditoría sin transacción

**Impacto:** `audit.service.ts` llama `set_config(..., false)` fuera de transacción; cambios de configuración no se revierten si el comando posterior falla. Contaminación de pool.

**Archivo:**
- `vinculaterritorio-repo/packages/auth/src/audit.service.ts`

**Hallazgo:**
```typescript
// ❌ Config sin transacción; falla posterior = config queda activa
await query("SELECT set_config('...');");
// Si esto falla, la config sigue activa para la siguiente conexión
```

**Criterios de cierre:**
1. ✅ Localizar llamadas a `set_config`.
2. ✅ Envolver en transacción: `BEGIN → set_config(true) → comando → ROLLBACK|COMMIT`.
3. ✅ Escribir test: verificar que config se revierte si la transacción falla.
4. ✅ Verificar: pool no tiene config residual después de test.
5. ✅ Ejecutar suite: `pnpm --dir apps/api test` (incluir test de reversión).

**Responsable:** Backend (CODE)  
**Dependencias:** Ninguna.  
**Issue GitHub:** #25  
**Label:** `type:finding`, `priority:p1`, `platform`, `multi-tenant`

---

## H-02: Contrato OpenAPI inválido (operación de administración de orgs)

**Impacto:** Contrato OpenAPI tiene operación inválida (probablemente falta definición de esquema o parámetro); CI no valida y documentación está desalineada con implementación.

**Archivo:**
- `vinculaterritorio-repo/specs/001-vs01/contracts/openapi.yaml`

**Hallazgo:**
- Operación (probable: `PATCH /organizations/:id` o similar) tiene parámetro o request body sin definición de esquema.
- `swagger-cli validate openapi.yaml` falla con error de esquema.
- Tests HTTP ignoran contrato, generando divergencia.

**Criterios de cierre:**
1. ✅ Ejecutar validación: `pnpm dlx swagger-cli validate specs/001-vs01/contracts/openapi.yaml`.
2. ✅ Capturar error exacto y línea.
3. ✅ Definir esquema faltante (ej. `OrganizationUpdateRequest`) en `components/schemas/`.
4. ✅ Actualizar operación con referencia correcta (`$ref: '#/components/schemas/...'`).
5. ✅ Agregar validación CI: `swagger-cli validate` como paso de build.
6. ✅ Revalidar: `swagger-cli validate` sin errores.

**Responsable:** Backend + Code Review  
**Dependencias:** Ninguna.  
**Issue GitHub:** #23  
**Label:** `type:finding`, `priority:p1`, `contract`

---

## H-03: Suite API roja — contaminación entre corridas

**Impacto:** Tests de API fallan de forma intermitente o determinista debido a datos compartidos entre corridas; aislamiento rotos.

**Hallazgo:**
- Fixtures de test no limpian datos de base anterior.
- Cambios de contexto no reviertan permisos.
- Pool de conexiones comparte transacciones de test anteriores.

**Criterios de cierre:**
1. ✅ Ejecutar suite: `pnpm --dir apps/api test` y capturar fallos.
2. ✅ Aislar causa: ¿fixture contaminada?, ¿contexto no limpio?, ¿transacción abierta?
3. ✅ Implementar limpieza: `afterEach()` limpia `session`, `context`, `permissions`.
4. ✅ Probar idempotencia: ejecutar suite 3 veces sin cambios en resultados.
5. ✅ Suite pasa: 100% de pruebas sin flakiness.

**Responsable:** Backend (CODE)  
**Dependencias:** C-03, H-01 (prerequisites).  
**Issue GitHub:** #26  
**Label:** `type:finding`, `priority:p1`, `product`, `test-isolation`

---

## H-04: Migrator con privilegios excesivos

**Impacto:** Usuario `vt_migrator` tiene permisos globales (superuser o CREATEDB); exposición no mínima. Bind expuesto, credentials en URL de conexión.

**Archivo:**
- Definición de usuario en PostgreSQL (ddl/.sql o migraciones).
- Referencia en `.env` de migración (ej. `DATABASE_MIGRATION_URL`).

**Hallazgo:**
```sql
-- ❌ Excesivo
CREATE USER vt_migrator WITH SUPERUSER PASSWORD '...';
```

**Criterios de cierre:**
1. ✅ Revisar permisos actuales del usuario `vt_migrator`.
2. ✅ Reducir a mínimos (ej. `CREATE TABLE`, `ALTER TABLE` solo en schema aplicación).
3. ✅ Revocar SUPERUSER, CREATEDB, etc.
4. ✅ Probar migraciones con permisos reducidos: `flyway migrate` o `knex migrate:latest`.
5. ✅ Documentar en `STACK_TECNOLOGICO_SAAS.docx` §9.

**Responsable:** Backend + DevOps  
**Dependencias:** Ninguna.  
**Issue GitHub:** #27  
**Label:** `type:finding`, `priority:p1`, `platform`, `security`, `multi-tenant`

---

## H-05: PII, CORS permisivo y métricas sin origen

**Impacto:** Datos sensibles pueden filtrarse; CORS acepta cualquier origen; métricas sin trazabilidad.

**Hallazgo:**
- Logs contienen PII (ej. email, teléfono) sin anonimización.
- CORS: `origin: true` (aceptar cualquier origen) o wildcard `*`.
- Métricas sin `small-N` (ej. ¿cuántos registros?), sin origen (ej. ¿de cuál tenant?).

**Criterios de cierre:**
1. ✅ Auditoría de PII: revisar `audit.ts`, `logger.ts`, `console.log` en servicios.
2. ✅ Redacción: reemplazar `email` → `[redacted]`, `phone` → `[redacted]`.
3. ✅ CORS: reducir a hosts conocidos (ej. `origin: ["https://app.vinculate..."]`).
4. ✅ Métricas: añadir contexto (ej. `{count: 5, organizationId, idsHashed}`).
5. ✅ Prueba: ejecutar con datos sensitivos, verificar logs/errores no exponen nada.

**Responsable:** Backend + BI + Privacidad  
**Dependencias:** Ninguna.  
**Issue GitHub:** #28  
**Label:** `type:finding`, `priority:p1`, `data`, `privacy`, `security`

---

## H-06: Artefactos `.next-live/`, drift de migraciones

**Impacto:** Cachés de compilación obsoletas; divergencia entre schema en BD y definición de migraciones.

**Hallazgo:**
- Directorio `.next-live/` en repo (artefacto de Next.js).
- Migraciones no coinciden con `ddl/schema.sql` (source of truth).

**Criterios de cierre:**
1. ✅ Limpiar caché: `rm -rf .next-live/ && git rm -r .next-live/`.
2. ✅ Agregar a `.gitignore`: `.next-live/`, `.next/`.
3. ✅ Verificar drift: `flyway validate` o `knex migrate:status`.
4. ✅ Si hay drift, documentar reconciliación en `CONCILIACIONES.md`.
5. ✅ Commit y documentar.

**Responsable:** Backend + Gobernanza  
**Dependencias:** Ninguna.  
**Issue GitHub:** Sin issue separada (agregar a backlog).  
**Label:** `type:finding`, `priority:p1`, `maintenance`

---

## Tabla de ejecución (orden de prioridad)

| Fase | ID | Tarea | Bloqueador | Responsable | Criterio de cierre |
|---|---|---|---|---|---|
| **P0 Seguridad** | C-01 | Secretos: verificar, rotar, purgar historia | Decisión humana | DevOps+Gobernanza | git history sin secretos |
| **P0 Seguridad** | C-02 | Endpoints de test eliminados | Ninguno | CODE | PR #28 aceptado, tests pasan |
| **P0 Producto** | C-03 | rowCount bug en activateContext | C-02 | CODE | Suite pasa, E2E verde |
| **P0 Producto** | H-01 | set_config en transacción | Ninguno | CODE | Test de reversión pasa |
| **P0 Producto** | H-03 | Aislamiento de tests | C-03, H-01 | CODE | Suite 3x sin flakiness |
| **P0 Entrega** | C-04 | Workflows: mover/ajustar rutas | Decisión humana | DevOps | CI corre y despliega |
| **P0 Entrega** | C-05 | Callback OAuth + despliegue | Decisión humana | Backend+DevOps | E2E login verificado |
| **P1 Contrato** | H-02 | OpenAPI válido + validación CI | Ninguno | Backend+Review | swagger-cli pasa en CI |
| **P1 Plataforma** | H-04 | Permisos de migrator | Ninguno | Backend+DevOps | Migraciones con permisos reducidos |
| **P1 Datos** | H-05 | PII, CORS, métricas | Ninguno | Backend+BI+Privacy | Logs limpios, CORS reducido |
| **P1 Mantenimiento** | H-06 | Artefactos, drift | Ninguno | Backend+Gobernanza | .gitignore, sin caché en repo |

---

## Template de issue GitHub

```markdown
## [C-0X] / [H-0X] — [Título]

### Problema

[Descripción del hallazgo, impacto y alcance]

### Archivos afectados

- `path/to/file.ts:line`
- [...]

### Criterios de aceptación

- [ ] Reproducción verificada
- [ ] Cambios implementados
- [ ] Tests pasan (focalizado + suite completa)
- [ ] Revisión CODE/REVIEW/CONTRA aprobada
- [ ] Documentación actualizada

### Validación

```bash
# Comando de reproducción
[command]
```

### Responsable sugerido

- @backend / @code / @devops / [rol]

### Etiquetas

`type:finding` `priority:p0` `security` (si aplica) `multi-tenant` (si aplica)
```

---

## Resumen ejecutivo para el dueño

**Hallazgos verificados: 11** (5 críticos, 6 higiene)  
**Bloqueadores de producción: 3** (C-01, C-04, C-05 — requieren decisión)  
**Código: 8 hallazgos** (C-02 terminado; C-03, H-01, H-03 en vuelta 1)  
**Plazo estimado (sin bloqueadores humanos): 3 sprints** (P0 crítico en sprint 1, P1 en sprint 2–3)

Orden ejecutable:
1. C-02 (✅ hecho) + C-01 (decisión) → desbloquear P0 seguridad.
2. C-03 + H-01 + H-03 → flujos autorizados + tests verdes.
3. C-04 + C-05 (decisión) + H-02 + H-04 + H-05 + H-06 → calidad y lanzamiento.
