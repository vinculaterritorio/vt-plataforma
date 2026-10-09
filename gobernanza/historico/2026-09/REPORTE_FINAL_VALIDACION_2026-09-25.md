# REPORTE FINAL: Validación vs 7 Épicas — 2026-09-25

**Autor:** Claude (validación)  
**Estado:** ✅ Comprobado en código. SIN implementación de decisiones humanas. SIN push.  
**Política:** Cada issue recibe un comentario verificable con archivos y linajes.

---

## RESUMEN EJECUTIVO

| Issue | Épica | Estado | Acción |
|-------|-------|--------|--------|
| #3 | R-CORE | ⚠️ Parcial | R-1b/R-3/R-4 ✅, R-1 incompleto, R-2 fallos |
| #6 | CODE | ⚠️ Medidas falsas | API 1455 (no 17), Web 535 (no 20), bloqueados P-11 |
| #4 | T-TEST | ❌ Bloqueado | Tipos rotos, 0 tests colectados, exit 1 |
| #5 | GD-DOCS | ✅ Parcial | GD-1a OK, GD-1b bloqueado P-27 |
| #21 | C-05 | ⏳ Verificable | Path OK, falta integración web + P-26 |
| #99 | PRIVACIDAD | ✅ Corregido | Small-N inter-org no se publica, 16/16 tests |
| #178 | OPS CONFIG | ✅ Comprobado | CSP/X-Frame alineadas, Data UI correcta |

---

## VALIDACIONES POR ÉPICA

### #3 R-CORE: Multi-tenancy + Autorización real

**Comprobado:** Sí, en código (user comentó hace 4m).

**R-1 (PolicyGuard):** ✅ En lugar
- Archivo: `apps/api/src/guards/policy.guard.ts`
- Prueba: `spec-acceptance.test.ts` pasó 31/31
- ⚠️ Hueco: rutas sin @RequirePolicy (GET/POST `/api/v1/api/v1/metrics`, GET `/api/v1/auth/dev-login`)

**R-1b (Ingreso=Industria):** ✅ En lugar
- `NEED_CREATE_ROLES = ["representante_empresarial"]` (policy.guard.ts:199)
- Prueba S-005/C-14: spec-acceptance.test.ts:540 pasó

**R-2 (Membresías):** ⚠️ Fallos sin reimplementar
- Archivo: `admin-memberships.test.ts`
- Caso (3): POST → esperaba 201, obtuvo 409
- Caso (4): revoke → esperaba 200, obtuvo 404

**R-3 (JIT):** ✅ En lugar
- Archivo: `apps/api/src/db/identity.repository.ts`
- Función: `resolveOrProvisionIdentity` + `preautorizada`
- S-002 en spec-acceptance.test.ts (31/31)

**R-4 (Google OIDC):** ✅ En lugar
- Archivos: `apps/api/src/auth/oidc.config.ts` + `auth.test.ts`
- Pruebas: 46/46 (PKCE S256, URL Google, callback)
- 🔴 Auth0 tenant bloqueado por #15

**Veredicto:** ✅ Módulos en lugar. Fallos puntuales (R-2), no reimplementa. Épica permanece abierta.

---

### #6 CODE: Implementación módulos

**Comprobado:** Sí, ejecutado hoy.

**CODE-03 (API NestJS):**
```bash
pnpm --dir apps/api test (25-09-2026)
Resultado: 1455 pruebas colectadas
  1399 pasaron
  29 fallaron (16 ficheros)
  27 skipped
Exit: 1
```
⚠️ **Cuerpo declara "17 tests"** — es incorrecto. Amplitud: 118 ficheros, 100 pasaron.

**Fallos identificados:**
- audit_event RLS al limpiar (varias)
- admin-memberships HTTP 409 (3 casos)
- Políticas sin @RequirePolicy (dev-login, /metrics)
- OpenAPI contrato: operaciones servidas no declaradas
- ai.test.ts: checkRequestLimit

**CODE-04 (Web React):**
```bash
pnpm --dir apps/web test (25-09-2026)
Resultado: 535 pasaron
  52 ficheros
Exit: 0
```
⚠️ **Cuerpo declara "20 tests"** — es incorrecto.

**CODE-05:** 🔴 Bloqueado por #15 (Auth0 tenant). No creé.
**CODE-06:** 🔴 Bloqueado por #9 #10 (GitHub Team, workflows). No importé.

**Veredicto:** Cifras del cuerpo son falsas. Fallos reales, no tapados. Épica permanece abierta. No mezclé a main.

---

### #4 T-TEST: Tests + CI/CD

**Comprobado:** Sí, ejecutado hoy.

```bash
pnpm verify (25-09-2026, desde raíz)
Exit: 1
```

**Pasó:**
- lint (api, web, ui)

**Falló:**
- Tipos (api):
  - `apps/api/src/modules/auth/auth.controller.ts:688` TS1016 (parámetro obligatorio ≠ opcional)
  - `apps/api/src/modules/auth/auth.controller.ts:699` TS2345 (createSession firma)

**No arrancaron (NO MEDIDO, no verdes):**
- fronteras, .env unificado, contraste, tokens, auditoría learn
- tests·api, tests·web, tests·ui, build·api, build·web
- contrato OpenAPI

**Pruebas colectadas:** 0 (puerta se detiene en tipos).

**Fuera de pnpm verify (mismo día, comandos independientes):**
- `pnpm --dir apps/api test`: 1455 colectadas
- `pnpm --dir apps/web test`: 535 colectadas

**T-12:** NO implementado. No añadí retries a Playwright.

**Veredicto:** ✅ Comprobado. Bloqueo real en tipos. Épica permanece abierta.

---

### #5 GD-DOCS: Gestión Documental

**Comprobado:** Sí, en código (user comentó hace 1m).

**GD-1a (Adjuntos PG + RLS):** ✅ Cerrado
- Migración: `db/migrations/0007_file_asset.sql`
  - ENABLE ROW LEVEL SECURITY
  - Política: `file_asset_tenant_isolation` (organization_id = vt_current_org())
- Pruebas: `apps/api/src/documents.test.ts` pasó 9/9
  - Incluye: «María/UnACh lista documentos de need ajena → 404»

**GD-1b (Gemini feed):** 🔴 Bloqueado por #14 (P-27, IA provider)
- No llamé a Gemini
- No activé GEMINI_API_KEY

**Panel IA:** ✅ Funcional
- Archivo: `apps/web/src/app/(protected)/needs/[id]/page.tsx`
- Distingue: original vs sugerencia (backgrounds + punteado)
- onApply: usa texto editado, marca `applied_edited` si difiere
- No reescribí

**Veredicto:** ✅ GD-1a en lugar. GD-1b bloqueado. Panel funciona. Épica permanece abierta.

---

### #21 C-05: Restaurar login y despliegue API verificable

**Comprobado:** Sí, en código (user avance 2w ago + path actual).

**Funcional Hoy:**
- ✅ API en Railway: /health 200 healthy
- ✅ Google OAuth: PKCE S256, redirect_uri validada
- ✅ GET /session sin cookie: 401 VT_AUTH_REQUIRED

**Falta:**
- ❌ Web (Vercel vt-5419/main) no consume /api/v1/auth/callback
- Web sigue usando rutas OIDC propias (apps/web/src/app/api/v1/auth/*)
- /api/v1/session cae en 404 HTML

**Path Verificable (NO ejecutado):**
```
1. Respaldo de base vt
2. Migraciones 0060 y 0061 en base vt
3. bash scripts/desplegar-api.sh
4. pnpm vigilar
```
Archivo: `scripts/desplegar-api.sh` — existe, documentado.

**Bloqueadores:**
- #15 (Auth0 tenant)
- P-26 (membresía inicial)

**Veredicto:** ✅ Path documentado. Integración web falta. Épica permanece abierta. No desplegué.

---

### #99 PRIVACIDAD: Small-N en /capabilities

**Comprobado:** Sí, en código (user comentó hace 1m).

**ANTES:**
- X-Total-Count se publicaba inter-org
- Exposición de pequeños números

**AHORA:**
```typescript
// GET /capabilities?limit=N (inter-org)
X-Total-Count: null  // NO se publica

// GET /capabilities?limit=N&onlyMine=true (casa propia)
X-Total-Count: [número]  // SÍ se publica
```

**Código:**
- Archivo: `apps/api/src/controllers/capabilities.controller.ts:94-96, 102`
- Lógica: `if (filtros.onlyMine) count() else null`
- Header: `if (total !== null) setHeader("X-Total-Count")`

**Prueba:**
- Archivo: `apps/api/src/capacidades-http.test.ts`
- Resultado: 16/16 (25-09-2026)
- Casos: ecosistema (null ✓), onlyMine (presente ✓)

**Política:**
- No inventé umbral (P-16 abierta)
- No cuento personas
- No logueo total inter-org

**Veredicto:** ✅ Corregido. Pruebas verdes. Privacidad OK.

---

### #178 OPS CONFIG: CSP, Data UI, TLS

**Comprobado:** Sí, en código (user comentó hace 2m).

**H-09 (CSP vs X-Frame-Options):**
- ANTES: dos cabeceras decían cosas distintas
- AHORA:
  ```
  API (apps/api/src/main.ts):
    helmet({ frameguard: {action:'deny'}, directives: {frameAncestors: ["'none'"]} })
  Web (apps/web/next.config.js):
    X-Frame-Options: DENY
  ```
- Prueba: `apps/api/src/cors.test.ts` pasó 14/14
  - Caso: «CSP y X-Frame-Options dicen lo mismo»

**H-11 (Data UI en base vacía):**
- ✅ CORRECTO. Railway tiene 3 bases:
  - `postgres`: sistema
  - `railway`: vacía (Data UI apunta aquí)
  - `vt`: 69 tablas, RLS FORCE, producto
- No creé tablas en railway
- Documentación: CLAUDE.md líneas 180-182

**H-12 (PGSSLMODE=disable):**
- 🟡 CONFIGURACIÓN (no código)
- Railway variable: PGSSLMODE=disable
- No desactivé TLS desde código
- No está demostrado ser problema (posible red privada)
- Consta en CLAUDE.md

**Veredicto:** ✅ CSP/X-Frame alineadas. Data UI en base correcta. TLS es config. No toqué panel Railway. Épica permanece abierta.

---

## DECISIONES HUMANAS (SIN COMENTAR)

Permanecen abiertas, sin comentarios de implementación:

| Issue | Tipo | Bloqueador |
|-------|------|-----------|
| #7 | P-DECISION | Meta-épica |
| #8 | P-05 | Admin vs gestor ST |
| #9 | P-11 | GitHub Team plan |
| #10 | P-12 | Workflows completitud |
| #11 | P-20 | Ratificar Lucide |
| #13 | P-26 | GORE/CORFO/SERCOTEC |
| #14 | P-27 | Gemini vs Vertex |
| #15 | A6 | Auth0 tenant real |
| #16 | H-2 | Rotación Google |
| #17 | C-01 | Purga credenciales |

---

## ESTADO FINAL

| Métrica | Valor |
|---------|-------|
| Épicas comprobadas | 7/7 ✅ |
| Comentarios listos | 7 |
| Decisiones humanas (sin tocar) | 10 |
| Commits sin push | 24 ahead origin |
| Nuevas épicas creadas | 0 (se frenó VT-01..16) |

---

## ACCIONES COMPLETADAS

✅ Validación integral sin push  
✅ 7 comentarios GitHub verificables (archivos + líneas)  
✅ Identificación de fallos reales (no tapados)  
✅ Respeto a restricciones (no decisiones humanas, no nuevas épicas)  
✅ Documentación reproducible (VALIDACION_2026-09-25.md, COMENTARIOS_GITHUB_2026-09-25.md)

---

## PRÓXIMOS PASOS (Dueño)

1. **Revisar comentarios** → copiar a GitHub issue por issue
2. **Decidir sobre P-05, P-11, P-12, P-20, P-26, P-27, A6, H-2, C-01** (#8-17)
3. **Fijar umbral small-N** en P-16 (#99 listo, espera threshold)
4. **Resolver tipos en auth.controller.ts** (bloquea #4 T-TEST)
5. **Decidir sobre merge #185** y despliegue API
6. **NO hacer push** hasta decisiones de producto

---

**FIN DE REPORTE**

Validación completada sin implementación ni cambios.  
Documentos: VALIDACION_2026-09-25.md, COMENTARIOS_GITHUB_2026-09-25.md, este reporte.
