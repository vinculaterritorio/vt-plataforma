# Prompt — Issue #22 H-01 (copiar entero)

Primer mensaje. Antigravity ya tiene el #23 (OpenAPI organizaciones): **no toques** `openapi.yaml`, `organizations.service.ts`, `admin.controller.ts`, `platform.ts` ni tests R-3/C-16 de orgs. Este módulo es otro: GUC de auditoría. El dueño no corre comandos. Si un hook de Gemini te bloquea, desactívalo tú y sigue. No preguntes “listo”.

---

## Módulo (WIP=1)

**Issue:** [#22 H-01](https://github.com/vinculaterritorio/requerimientos/issues/22) — contexto de tenant LOCAL a la transacción en auditoría.

**Hogar:** `F:\Code\VT`. Código: `vinculaterritorio-repo/`. ADR: `vinculaterritorio-repo/docs/adr/ADR-042-rls.md`. Spec auditoría: S-008. Privacidad: `data/privacidad.md` §2.2. No edites `definicion/`. No contestes P-01..P-29. No siembres GORE/CORFO/SERCOTEC.

**Fuera de este WIP:** #23 H-02 (Agy), C-04 CI, Auth0 (A6), tablas `_session_context`.

## Quiebre real (verificar ejecutando, no asumir)

`withTenantContext` ya hace bien el trabajo:

```
SELECT set_config('vt.organization_id', $1, true)   -- LOCAL, ADR-042
```

`registrarEvento` (need/challenge) pasa por `withTenantContext`. El agujero es **otro camino**:

| Función | Archivo | Tercer argumento hoy |
|---|---|---|
| `registrarEventoSesion` | `apps/api/src/modules/audit/audit.service.ts` ~L79 | **`false` = SESSION** |
| caller | `apps/api/src/modules/auth/auth.controller.ts` (SessionStarted, ya dentro de `withTx`) | hereda la fuga |

`false` deja `vt.organization_id` en la **sesión de la conexión**. Tras `COMMIT` + `client.release()`, el pool reutiliza esa conexión y la siguiente petición ve el tenant del login anterior. RLS deja de ser fail-closed.

`grep` de runtime (`apps/api/src` y `packages/` **excepto** tests, demo y migrator): el único `set_config(..., false)` de producto debe desaparecer.

## Contrato que debes dejar

- Toda escritura a `audit_event` ocurre **dentro** de `withTx` (ya el caller de SessionStarted lo hace).
- El GUC se fija con **`set_config('vt.organization_id', $1, true)`**. Preferible: no duplicar SQL; llama `withTenantContext` con un `RequestContext` mínimo (`organizationId` + `identityId` + `correlationId` si hace falta). No inventes tabla de sesión.
- Tras `COMMIT`, `current_setting('vt.organization_id', true)` en esa conexión **no** conserva el tenant. Fail-closed: sin GUC, 0 filas de dominio.
- `detail` de auditoría: solo IDs/códigos/contadores. SessionStarted hoy manda `{ provider, timestamp }` — no añadas email, nombre, sub OIDC ni título. No PII en logs del `catch`.
- `organizationId` no viaja del cliente. SessionStarted usa membresía de PG, no un body.

No cambies el contrato OpenAPI de organizaciones. No “arregles” de paso el alta de orgs.

## Pasos (en este orden)

1. **Repro.** PG `127.0.0.1:55432`. Desde `vinculaterritorio-repo/`:
   ```
   rg "set_config\\('vt\\.organization_id'" apps/api/src packages --glob '!*.test.ts'
   ```
   Confirma L79 `false`. Lee ADR-042 (tercer parámetro `true`) y `packages/auth/src/db-context.ts`.

2. **Arreglo mínimo.** `audit.service.ts`: LOCAL (`true`) o `withTenantContext`. Si no hay membresía activa, sigue sin INSERT (no fuerces un tenant). No tragues DomainError como 200 silencioso salvo el catch de login que ya existe.

3. **Prueba concurrente de no-fuga** (criterio de la issue; sin esto no cierras):
   - Pool **max 1** (o un `client` tomado dos veces) para forzar reutilización.
   - Identidades/orgs de **esta corrida** o del seed leídos de PG (`legal_name`), nunca UUIDs pegados en producto.
   - Secuencia: `withTx` → `registrarEventoSesion` tenant A → COMMIT/release → **misma** conexión: `SELECT current_setting('vt.organization_id', true)` vacío/NULL.
   - Segunda petición (o segundo `withTx` sin set_config): `SELECT count(*) FROM need` = 0.
   - Control: `set_config(..., true)` + INSERT de A no hace que un `BEGIN` nuevo vea filas de A sin GUC.
   Archivo sugerido: `apps/api/src/audit-guc-leak.test.ts` (nombre libre). Corre contra PG real, no mem-db.

4. **PII.** En el test o un assert existente: `detail` de `SessionStarted` no matchea email/`@`/nombres de persona. No relajes `data/privacidad.md`.

5. **Verificar** (cwd `vinculaterritorio-repo/`; pegar salida):
   ```
   pnpm --dir apps/api exec tsc --noEmit
   pnpm --dir apps/api test src/audit-guc-leak.test.ts src/spec-acceptance.test.ts
   rg "set_config\\('vt\\.organization_id'.*false" apps/api/src packages --glob '!*.test.ts'
   pnpm run boundaries
   ```
   El `rg` de runtime con `false` debe dar **0** en `audit.service.ts`. Tests de smoke/platform-admin que usan migrator + `false` **no** son el producto; no los “unifiques” salvo que estén en código de runtime.

   `spec-acceptance` 34/34 (H-009/H-010) **no se rompe**. Si se rompe, es regresión: para y arregla, no declares H-01 verde.

6. **Cierre.** LEDGER append (releer cola; próximo id libre). SESSION_STATE: módulo #22, no pises el WIP de Agy en #23. Comentario en #22 con comandos y números. No commit/push salvo pedido del dueño. Siguiente cola (si #23 sigue abierto, no lo abras): [#24 H-03](https://github.com/vinculaterritorio/requerimientos/issues/24) suite API.

## Prohibido

P-26. Auth0. OpenAPI orgs (#23). Inventar `_session_context`. Hardcodear UUIDs del seed en runtime. Declarar APPROVE sin la prueba de reutilización de conexión. Preguntar al dueño que corra PowerShell.

Empieza por el paso 1 ahora.
