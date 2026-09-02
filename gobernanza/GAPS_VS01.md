# GAPS_VS01 — Matriz de auditoría FASE A

**Fecha:** 2026-08-31 · **Rama:** `dev` @ `4e13c37` · **Concilio:** backend + bi + frontend + ui-ux, CONTRA ejercido (§4).
**Método:** evidencia archivo:línea; comandos EJECUTADOS (no declarados); sonda HTTP en vivo contra el servidor NestJS.
**Regla:** REAL = corre o el archivo lo demuestra · PARCIAL = existe pero mock/FIXME/expect(true)/no pega a Postgres · AUSENTE = la spec lo exige y no está · BLOQUEADO = decisión humana P-*.

**Contexto de gobernanza:** los commits `9e60c4d` y `4e13c37` no tienen entrada de ledger; sus claims («S-001..S-004 ✅», «Tanda 1 DoD 7/7», «E2E tests») quedan **refutados o rebajados** por esta matriz. SESSION_STATE corregido (rama real `dev`; ledger manda).

## 0. Verificaciones ejecutadas (salidas literales)

| Comando | Resultado |
|---|---|
| `pnpm --dir apps/api test` | ✅ 21/21 PASS — **pero 11/14 de app.test.ts son `expect(true)`** (solo need.service.test.ts 7/7 es real, unit sin Postgres) |
| `pnpm --dir apps/api exec tsc --noEmit` | ❌ **FALLA**: `TS2307 Cannot find module 'node-fetch'` (`modules/auth/services.ts:5`; dep no declarada) |
| `pnpm --dir apps/web test` | ❌ **FALLA exit 1**: 14 suites Playwright mal ubicados abortan vitest; el único suite verde es smoke.test.ts = 24 asserts tautológicos, 0 imports de producción |
| `pnpm --dir packages/ui test` | ❌ **FALLA EN STARTUP, 0 tests**: `Cannot find module '@vitejs/plugin-react'` — deps de test (`jest-axe`, `user-event`, `jsdom`) ausentes de todo package.json. **La suite de Tanda 1 jamás se ejecutó** |
| `pnpm run check:contrast` | ✅ **44/44 pares WCAG 2.2 AA** (CLAUDE.md dice «39/39»: desactualizado) |
| `pnpm run boundaries` | ⚠️ pasa **vacuamente**: «0 módulo(s) revisado(s)» — no verifica nada |
| `swagger-cli validate` | ✅ `openapi.yaml is valid` |
| Sonda HTTP en vivo (tsx src/main.ts) | Login OAuth mock completo emite `vt_sid` HttpOnly+SameSite=Lax, **pero con esa cookie**: `GET /session → 400`, `GET /needs → 400`, `GET /contexts → 401`. **La sesión no autentica ningún endpoint de negocio** |

## 1. Matriz S-001..S-009

| S-### | VT-US | VT-TST | Estado | Evidencia | Gap | Módulo que lo cierra | ¿Bloqueado por P-*? |
|---|---|---|---|---|---|---|---|
| **S-001** Autenticación | VT-US-0001 | VS01-001/002 | **PARCIAL** | PKCE+state+cookie HttpOnly reales (`apps/api/src/modules/auth/auth.controller.ts:48-168`); sonda: cookie emitida | Criterio 3 falla en vivo (400, spec exige 401); **dos SessionService desconectados** (login escribe en uno, middleware lee otro vacío: `auth.controller.ts:34` vs `request-context.middleware.ts:32`); redirect_uri :3000 con server :3001 (`auth.controller.ts:31,68`); firma JWT jamás verificada (`services.ts:69-71`); tsc rojo por node-fetch | T-01 | A6 solo para Auth0 real (mock OIDC vale en dev) |
| **S-002** Identidad canónica | VT-US-0002 | (UNIQUE integr.) | **AUSENTE** | Callback solo crea sesión (`auth.controller.ts:139-145`); cero `person`/`vt_identity` fuera de `src/demo/`; DDL `0001:19-37` sin consumidor | Provisioning transaccional no existe | T-10 | — |
| **S-003** Contexto activo | VT-US-0003 | VS01-003/004 | **PARCIAL (roto)** | `controllers/context.controller.ts` existe | Inaccesible: lee `req.requestContext`, el middleware setea `req.context` (`request-context.middleware.ts:62,80`) → 401 siempre; contrato violado: controller espera `organizationId`, OpenAPI y FE mandan `membershipId` (`openapi.yaml:44` vs `context.controller.ts:121`); no audita ContextSwitched (`:161-164` comentado); roles `admin/member` ajenos al DDL; test de membresía revocada = `expect(true)` (`app.test.ts:196-203`); FE sin gating por ecosistema ni revalidación post-switch (`ContextSwitcher.tsx:86`, `SessionContext.tsx:48-63`) | T-01/T-02/T-06 | — |
| **S-004** Mi trabajo | VT-US-0004 | VS01-011 | **PARCIAL (roto)** | GET /needs con filtros (`needs.controller.ts:118-169`); NeedsList conectada | Roto doble: bug `req.requestContext` (`:124`) → 400 siempre; FE espera `Need[]`, BE devuelve `{total, needs}` (`services/needs.ts:47` vs `needs.controller.ts:155-158`) → crash; **dos pages resuelven `/`** (`src/app/page.tsx` + `(protected)/page.tsx`, error de build Next 15); `/needs` fuera del guard; datos sembrados **sintéticos colombianos** (Zipaquirá/Cundinamarca, `needs.controller.ts:59-98`) — viola «cero dato sintético» en producto de Ñuble/Biobío | T-01/T-02/T-03/T-04 | — |
| **S-005** Need borrador | VT-US-0005/0006 | VS01-005/006/013 | **PARCIAL (BE) + AUSENTE (UI)** | POST/PATCH sobre Map en memoria (`needs.controller.ts:171-310`); reglas reales (org de ctx, original_text inmutable) viven en `modules/needs/need.service.ts` — **código muerto**, importado sin uso (`needs.controller.ts:29`) | Sin Postgres; policy need.create «FIXME» (`:186-187`); sin expectedVersion (`:282-283`, B-06); **`/needs/new` no existe** — 3 CTAs a 404 (`page.tsx:53`, `(protected)/page.tsx:36`, `NeedsList.tsx:56`); `createNeed/updateNeed` de FE jamás importados | T-03/T-04 | — |
| **S-006** IA HITL (AI-01) | VT-US-0007 | VS01-007/008 | **PARCIAL (BE) + AUSENTE (UI)** | 503 degradado real con `x-demo-ia-caida` (`needs.controller.ts:341-349`); apply audita `performedByAi:true` (`:416-419`) | Sugerencias hardcoded (`:352-375`); sin adapter de provider (VT-ES-0021); **panel IA en UI: cero** — `requestAiSuggestions/applySuggestion` (`services/needs.ts:74,81`) muertos; ni el `.bak` lo contiene | T-08 | — |
| **S-007** Conversión | VT-US-0008/0009 | VS01-009/015 | **PARCIAL** | 409 `VT_NEED_ALREADY_CONVERTED` (`needs.controller.ts:466-474`); unit T4/T4b reales (`need.service.test.ts:74-94`) | Sin transacción; **el challenge convertido no se guarda** en mockChallenges (`:501-509`) → GET tras convertir = 404; UI `/challenges` = placeholder «próximamente» (`challenges/page.tsx:46`); `convertNeedToChallenge` FE muerto | T-03/T-09 | — |
| **S-008** Auditoría | VT-US-0010 | VS01-010/014 | **PARCIAL** | Endpoint (`audit.controller.ts:25-75`); grants append-only en DDL (`0003:22-23`); detail solo-IDs en controller | Persistencia = array en memoria con `clearEvents` (`:87-89`) — append-only no exigible; **timeline UI inalcanzable** (solo en `needs/[id]/page.tsx.bak:116-135`); mock guarda `actorDisplayName` (PII CL-2) que el DDL no tiene (`audit.controller.ts:12,70`); taxonomía event_type divergente servicios vs mock; login/ContextSwitched no auditan (B-09) | T-03/T-06/T-09 | P-22 (detail policy) informa, no bloquea |
| **S-009** Aislamiento tenant | — | VS01-011..015 | **PARCIAL + BLOQUEADO** | RLS DDL real: FORCE + `vt_app_runtime NOBYPASSRLS` + fallo seguro (`0003_roles_rls.sql:13,28-39,43-53`); `withTenantContext` real (`packages/auth/src/db-context.ts:16-23`) y usado en el 100% de queries de servicios; `db/tests/cross-tenant.sql` existe | La app **jamás conecta a Postgres** (0 clientes pg/drizzle en apps/api) → RLS nunca ejercido en runtime; «RLS» actual = `filter` de JS sobre Maps; sin CI (0 `.github/workflows/`); e2e «RLS verified» usa assert `\|\| true` (`needs-list.spec.ts:45`) | T-03/T-12 | **P-11/P-12** (CI como gate de merge) |

## 2. Plataforma SaaS mínima (inventario)

| Ítem | Estado | Evidencia / gap |
|---|---|---|
| Sesión durable | **PARCIAL/BLOQUEADO** | Maps in-process (sesiones `services.ts:88` y `packages/auth/src/session.service.ts:29`; PKCE in-flight `auth.controller.ts:21-24`) — mueren en Vercel serverless. Redis vetado por stack → alternativa (tabla session PG) es decisión ARQ pendiente |
| GET /contexts | **PARCIAL** | Mock con roles `admin/member` (`context.controller.ts:18,25`); DDL define `gestor_institucional\|gestor_regional` sin CHECK (`0001:51`); dos taxonomías incompatibles |
| `/needs/new` | **AUSENTE** | 3 CTAs → 404 |
| `/needs/[id]` | **ROTO** | Renombrado a `.tsx.bak` en `9e60c4d`; enlaces vivos (`NeedsList.tsx:78,108`) |
| Auditoría invocada | **PARCIAL** | Solo en mock in-memory; L-048 la cableó al mock, no a Postgres |
| PolicyGuard | **PARCIAL (decorativo)** | Allowlist de 4 strings (`policy.guard.ts:57-58`), no ADR-027; **jamás vinculado**: 0 `@UseGuards`/`APP_GUARD` |
| GlobalExceptionFilter | **PARCIAL (muerto)** | Definido (`app.module.ts:23-84`) pero 0 `useGlobalFilters`/`APP_FILTER` → R-07 (401) sin efecto, verificado en vivo (400) |
| Postgres host | **AUSENTE/BLOQUEADO** | DDL 0001..0003 ✅; cero conexión en código; host = **P-25 residual** (no inventar vendor) |
| vercel.json | **AUSENTE** | 0 en todo el repo |
| CI workflows | **AUSENTE/BLOQUEADO** | 0 `.github/workflows/`; gate cross-tenant depende de **P-11/P-12** |
| Lucide | **BLOQUEADO P-20** | Cero `lucide-react` (bien); glifos provisionales `◈ ✓ −` |
| Auth0 real | **BLOQUEADO A6** | Mock OIDC :9090 funcional pero con redirect_uri/client_id incoherentes (`auth.controller.ts:31,68`) |
| Tanda 1 | **PARCIAL** | 6/7 átomos (Status Badge AUSENTE, PLAN §2 exige 7); suite no ejecutable (deps); sin axe en textarea/select/checkbox/radio; sin `:active` en textarea/select; `radio.test.tsx` sin trackear; **apps/web no depende de @vt/ui** — nada la consume |
| Tanda 2 | **AUSENTE** | Confirmado (6 dirs en components/) |
| Fuente única tokens | **PARCIAL** | Fork físico `apps/web/src/styles/tokens.css` (hoy byte-idéntico; check:contrast no lo vigila) |
| Guardar ≠ publicar | **PARCIAL** | Texto correcto presente (`page.tsx:48`) pero no existe pantalla que guarde; «Compartible con ST» NO se pinta (P-05 respetado); etiquetas «Ecosistema/Público» pintadas sin flujo (X-01, cita P-05) |
| Higiene git | **DEUDA** | Commiteados: `playwright-report/` (contiene un test FALLIDO), `.last-run.json` «passed» contradictorio, `tsconfig.tsbuildinfo`, `frontend.log`, `page.tsx.bak`; sin trackear: `radio.test.tsx`, `TANDA-1-*.{txt,md}` (citan «L-040» falso) |
| Métricas/tableros/small-N | **REAL (cumplimiento)** | Correctamente AUSENTES hasta P-03/P-16; único número sin M-xx: `total` en GET /needs (`needs.controller.ts:157`). Brechas B-01..B-09: **todas abiertas** (B-05/B-08 por diseño VS-02+) |

## 3. Lista priorizada de trabajo (FASE B, WIP=1, un gate por ítem)

| # | Trabajo | Cierra | Bloqueo |
|---|---|---|---|
| **T-00** | **Catálogo de roles + higiene documental** (cerrado L-052): [`data/roles.md`](../data/roles.md); C-11/C-12; sueltos de raíz a `docs/` y `gobernanza/evidencia/`. **Cero código.** | Pérdida del catálogo | — |
| **T-01** | **Sesión única real**: un solo SessionService provisto por DI en AuthModule; unificar `req.context`; registrar GlobalExceptionFilter (401/403); coherencia redirect_uri/puertos/env; declarar o eliminar node-fetch; tsc verde. Verificación: sonda HTTP login→/session→/needs en verde. **No emitir `admin`/`member`** (`data/roles.md` §4) | S-001 crit.3, BE-A1/A2/A4/A6/A12 | — |
| **T-02** | **Contratos alineados FE↔BE↔OpenAPI**: activate `{membershipId}` (ADR-026), envelopes de listas, GET /contexts; tests de contrato reales | BE-A5, FE-A3, S-003/S-004 | — |
| **T-03** | **Persistencia Postgres**: controllers → servicios reales (`withTenantContext`) contra PG local (docker dev); eliminar mockNeeds/mockChallenges/mockAuditEvents y datos colombianos; fix challenge-no-guardado | BI-A6, BE-A8, S-004..S-008, S-009 runtime | **P-25 residual** solo para host productivo (dev local no bloqueado) |
| **T-04** | **Rutas web del slice**: resolver conflicto `/`; needs/challenges bajo `(protected)`; reactivar `/needs/[id]`; crear `/needs/new` con formulario consumiendo `@vt/ui` (Tanda 1) | FE-A1/A2/A4/A8, S-004/S-005 UI | — |
| **T-05** | **Tests honestos**: purgar `expect(true)` (11 api + 24 web) y `\|\| true`; deps de test de packages/ui instaladas y suite verde; excluir specs Playwright de vitest; primeros tests HTTP reales (supertest/@nestjs/testing); boundaries no-vacuo | BE-A3, FE-A5/A7, UX-A1 | **P-21** informa elección de framework e2e (proponer, no decidir) |
| **T-06** | **Auditoría real**: ContextSwitched en activate; login auditado (B-09); sin `clearEvents`; audit_event a PG; taxonomía event_type unificada; sin `actorDisplayName` | S-008, BI-A9/A11 | P-22 informa |
| **T-07** | **Roles del dominio**: tres ids de [`data/roles.md`](../data/roles.md) (`gestor_institucional` · `gestor_regional` · `representante_empresarial`) end-to-end + CHECK en migración 0004; retirar `admin/member`; fixtures = corpus Ñuble/Biobío | BI-A15, BE-A9 | — |
| **T-08** | **Panel IA HITL (S-006 UI)**: original vs sugerencia diferenciados (fondo+borde+subrayado, no solo color), aplicar = texto editado, degradación 503 visible | S-006, UI-06 | — |
| **T-09** | **Conversión + historial UI (S-007/S-008)**: acción convertir con confirmación de efectos, «no publicado» explícito, timeline de auditoría | S-007/S-008 UI | — |
| **T-10** | **Provisioning identidad (S-002)**: callback crea person+vt_identity+authentication_identity transaccional; UNIQUE (provider,subject); sin merge por email | S-002 | — |
| **T-11** | **Cierre honesto Tanda 1**: axe en 4 tests faltantes; `:active` en textarea/select; `radio.test.tsx` commiteado; Status Badge; eliminar fork tokens de apps/web (importar de @vt/ui); variante destructiva de Button o TBD registrado | UX-A2..A7, PLAN §2 | **P-20** solo para iconografía |
| **T-12** | **Higiene + deploy**: purgar artefactos commiteados (.bak, reports, tsbuildinfo, logs); .gitignore; vercel.json; CI mínimo lint+test (gate cross-tenant queda BLOQUEADO P-11/P-12) | FE-A12, BE-A11, S-009 CI | **P-11/P-12** para gate de merge |

## 4. CONTRA — objeción textual (obligatoria; sin ella la fase es inválida)

**Sobre lo vendido como listo:**
1. **L-038 («vitest 17/17… ready for production»)**: los 17/17 nunca fueron tests HTTP; hoy 11/14 de app.test.ts son `expect(true).toBe(true)` con «FIXME: hacer request HTTP real». «Ready for production» era falso: PolicyGuard y GlobalExceptionFilter jamás se registraron; la sonda en vivo devuelve 400 donde el acta prometía 401.
2. **L-044 («20+ smoke tests… cookie HttpOnly+Secure… WCAG heredado»)**: smoke.test.ts son 24 asserts tautológicos sin un solo import de producción; «Secure» es condicional a NODE_ENV y la sesión ni siquiera autentica; el «WCAG heredado» convive con `color:'red'` inline en `SessionGuard.tsx:45`.
3. **Commit `9e60c4d` («S-001..S-004 + Tanda 1 + E2E», sin ledger)**: desactivó `/needs/[id]` (→`.bak`), dejó 3 CTAs en 404, commiteó el reporte de un test Playwright **fallido** junto a un `.last-run.json` que dice «passed», y declaró «DoD 7/7» de una suite que **no puede ejecutarse** (deps ausentes). Los `TANDA-1-*` sin trackear citan un «L-040» que en el ledger real es la matriz de seguridad.
4. **Actas vs árbol**: G-CODE-03 «READY_FOR_STAGING» (L-048) con auditoría cableada a un Map con `clearEvents`; «boundaries verificado» = 0 módulos revisados; CLAUDE.md «39/39» cuando el script valida 44.

**Sobre esta propia auditoría (límites):** el conflicto de rutas `/` se infiere de la semántica de Next 15, no se ejecutó `next build`; los e2e Playwright no se corrieron (exigen servidores manuales); `check:contrast` solo vigila packages/ui, no el fork de apps/web; la sonda HTTP usó el mock OIDC, no Auth0. Estos cuatro puntos deben confirmarse en T-01/T-04/T-05 antes de darlos por cerrados.

**Lo que SÍ es real y no debe tirarse:** DDL 0001..0003 con RLS FORCE + NOBYPASSRLS; `withTenantContext`; `need.service.ts`/`challenge.service.ts` con 7 unit tests genuinos (hoy código muerto respecto a HTTP — conectarlos, no reescribirlos); PKCE+cookie HttpOnly; OpenAPI válido; tokens 44/44 AA; 6 átomos de Tanda 1 con cero literales de color; cross-tenant.sql.

## 5. Decisiones humanas que este trabajo NO toma (P-*)

P-05 (ST/X-01 visibilidades) · P-11/P-12 (plan GitHub / CI gate) · P-16 (small-N) · P-20 (Lucide) · P-21 (framework HTTP e2e) · P-25 residual (host Postgres; alcance vt-api en Vercel) · A6 (tenant Auth0 real) · TBD nuevos: exención de densidad en Checkbox/Radio; variante destructiva de Button; store de sesión durable sin Redis (¿tabla session en PG?) — dueño: ARQ/Tech Lead.
