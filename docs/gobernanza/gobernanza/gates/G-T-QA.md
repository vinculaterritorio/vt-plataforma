# Gate G-T-QA — Matriz de aceptación por rol (login → API → UI)

**Fecha:** 2026-08-31 · **Rama:** `dev` (working tree sobre `4e13c37`, sin commit; acumula T-01..T-03 + T-QA) · **Rector:** `gobernanza/MATRIZ_ACEPTACION_VS01.md` · `data/roles.md` §3 · **WIP=1 · BoundedLoop 2/3.**
**Concilio:** CODE (OIDC+API+harness HTTP) + CODE (login UI+Playwright) · CONTRA-bi (aislamiento + envelopes) · CONTRA-frontend/ui-ux (chip + CTA) · orquestador (re-ejecuta el harness antes del acta).
**No abre T-04 como módulo.** L-057 (sesión concurrente) ya entregó rutas `/needs/new` y home única; este gate las **usa**, no las declara como módulo nuevo.

## Veredicto: **APPROVE_WITH_FINDINGS**

Tres personas del corpus Ñuble/Biobío **entran por login OIDC**, cambian de contexto y ven **solo lo suyo**, en HTTP (OpenAPI) y en pantalla (`:3000`). Si un rol no hubiera entrado por login, el veredicto habría sido REJECT.

## Tabla persona × paso × status (literal del harness)

Fuente HTTP: `apps/api/src/aceptacion.qa.test.ts` — **11/11 passed** (re-corrido por el orquestador, 22:54). Fuente UI: `apps/web/e2e/vs01-aceptacion.spec.ts` — **3/3 passed** (Chromium/Edge, 22:53).

| Paso | María Fuentes | Rodrigo Pérez | Carla Muñoz |
|---|---|---|---|
| 1. `GET /auth/login?login_hint=` → OIDC → callback · cookie `vt_sid` HttpOnly SameSite=Lax | **302** + cookie | **302** + cookie | **302** + cookie |
| 2. `GET /session` · `displayName` seed · `activeContext` | **200** `María Fuentes` · `null` | **200** `Rodrigo Pérez` · `null` | **200** `Carla Muñoz` · `null` |
| 3. `GET /contexts` array plano | **200** length **2** (UnACh+ST; Andes ausente) | **200** length **1** Agrícola | **200** length **1** UBB |
| 4. `POST /contexts/actions/activate` `{membershipId}` (+ `organizationId` atacante ignorado) | **200** UnACh `gestor_institucional` | **200** Agrícola `representante_empresarial` | **200** UBB `gestor_institucional` |
| 4b. activate membresía Andes revocada | **403** `VT_CONTEXT_INVALID` | — | — |
| 5. `GET /needs` array plano | **200** frambuesa/San Carlos; **cero** miel. ST Ñuble: **200** `[]` | **200** miel/Quillón; **cero** frambuesa | **200** `[]` |
| 6. `POST /needs` 201 draft+private · GET · PATCH no toca `originalText`/`visibility` | **201** / **200** / **200** (`visibility` sigue `private`) | — (cubre el contrato en María) | — |
| 6b. `POST /needs/{id}/actions/convert` + `GET /challenges/{id}` | **201** + **200** | — | — |
| 7. Sin cookie `GET /needs` | **401** `VT_AUTH_REQUIRED` (no 400) | (mismo caso global) | (mismo) |
| 8. Logout → `GET /session` | **302** luego **401** | — | — |
| 5b. `GET /needs/{NEED_FRAMBUESA_UNACH}` | **200** (tenant UnACh) | **404** | **404** |
| UI `:3000/login` → chip Etiqueta UI → lista = paso 5 → CTA `/needs/new` no 404 | **pass** (crea borrador y lo ve en home) | **pass** (solo miel) | **pass** (vacía + `/needs/new` 200) |

P-05: cero «Compartible con ST» en el recorrido UI.

## Verificación EJECUTADA (orquestador, no declaración)

- PG 18.1 `:55432` `vt_dev` vivo (`pg_ctl status` PID 18220).
- `pnpm --dir apps/api exec tsc --noEmit` → exit 0.
- `pnpm --dir apps/api test` → **28 passed \| 6 skipped** (11 T-QA OIDC reales + 7 need.service + 10 HTTP T-01; 6 tautologías `expect(true)` **fuera del run**).
- `swagger-cli validate specs/001-vs01/contracts/openapi.yaml` → **valid**.
- `pnpm --dir apps/web test` → **3 passed** (`getRoleLabel`; `smoke.test.ts` tautológico **excluido**).
- `pnpm exec playwright test` (testMatch solo `vs01-aceptacion.spec.ts`, Chromium vía canal `msedge`) → **3 passed**.
- e2e `org-andes` / 400 / `{total,needs}` **fuera del run** (`testMatch` + `testIgnore`).

## Iteración 2 (regresiones introducidas por este gate)

- Locator Playwright en modo estricto: `NeedsList` pinta el mismo título en tabla y tarjeta → `.first()` / `getByRole('link')`.
- Canal Playwright `msedge` (el cache de Chromium headless del sandbox no tenía el binario). No se decide P-21.

## CONTRA textual

**CONTRA-bi (APPROVE_WITH_FINDINGS):** el aislamiento UnACh / ST Ñuble / Agrícola / UBB resiste login real (no `registerFixture`): Rodrigo y Carla obtienen **404** al GET de la need UnACh; ST Ñuble lista `[]`; el envelope de error no lleva email ni sub. Objeciones que quedan: (1) `vt_dev` tiene **filas extra** `authentication_identity` 044/045 (`google-oauth2|rodrigo|carla`) además de 042/043 aún en `mock-oidc` — el login T-QA resuelve por (provider, subject) y funciona, pero `seed-dev.sql` `ON CONFLICT (id)` **no puede** unificar (unique violation); (2) T-QA **muta** el seed (POST need + convert + borradores UI) — T03-F4 sigue; (3) `identityId` en Session sigue siendo el sub del IdP (CB2-3 → T-10); (4) este gate no re-ejecutó `cross-tenant.sql` (8/8 de G-T-03 se dan por base, no se reafirman aquí).

**CONTRA-frontend/ui-ux (APPROVE_WITH_FINDINGS):** el chip pinta Etiqueta UI (`Gestor institucional` / `Representante empresarial`); CU-1 «Elegir contexto» opera; CTA `/needs/new` no 404; P-05 no se pinta. Objeciones: (1) **dos enlaces** al mismo título en `NeedsList` (tabla + card) — operable, ruidoso para AT; (2) `SessionGuard` aún usa padding literal `20px` (no token); (3) login local es selector de corpus, no Auth0 (A6 intacto); (4) G-T-04 de L-057 sigue **sin CONTRA formal** sobre el formulario `/needs/new` (este gate no lo abre como módulo).

## Hallazgos abiertos (fechados, con dueño)

| ID | Sev. | Disposición |
|---|---|---|
| TQA-F1 | MENOR | Filas extra `authentication_identity` 044/045 vs 042/043 `mock-oidc` — higiene de seed en ops/T-07, no bloquea login |
| TQA-F2 | MENOR | `NeedsList` duplica título (tabla+card) → unificar superficie en Tanda 2/T-05 |
| CB2-3 | MENOR | `Session.identityId` = sub IdP → T-10 |
| T03-F1 | MAYOR | GRANT vista `active_membership` → 0004/T-07 (heredado) |
| L-057 | INFO | Rutas T-04 entregadas en sesión concurrente **sin CONTRA de concilio** — no se reabre T-04 aquí |

CB2-2 (e2e `org-andes` en el run) y CB2-4 (`Mock User` en sesión): **cerrados para el run T-QA** (purgados del run; `displayName` = `person.full_name`). Los archivos e2e viejos siguen en el árbol, ignorados.

## Fuera de alcance (deliberado)

IA HITL / T-08 · conversión UI / T-09 · CHECK 0004 / T-07 · Auth0 real (A6) · PolicyGuard rico (P-05) · Redis · vendor cloud · `.env` secretos (H-2 HUMANO). **T-04 no se abre como módulo.**

## P-* no tocadas

P-01..P-25 íntegras (P-21: se usa Playwright ya presente; no se elige framework nuevo).
