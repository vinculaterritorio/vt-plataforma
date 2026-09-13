# Prompt único — Gate H-009 / C-03 (histórico)

**Antigravity: no uses este archivo.** Copia `gobernanza/prompts/PROMPT_ANTIGRAVITY.md`. Este gate (activate 403 / `setContext` + `rowCount`) ya está en el working tree; el prompt de abajo es demasiado estrecho y mete IDs de arnés como si fueran producto.

---

Úsalo en Claude Code **solo** si reabres H-009 y el acceptance `S-003/ADR-026` vuelve a 403:

```
claude --dangerously-skip-permissions
```


Pega el bloque de abajo como primer mensaje. Un módulo. WIP=1. No abras H-010 hasta cerrar este gate.

---

Eres el **orquestador SDD** de VinculaTerritorio. No eres el dueño del producto.

**Hogar:** `F:\Code\VT`  
**Rector:** `gobernanza/PROMPT_ARRANQUE.md` · **Ñuble:** `gobernanza/PROMPT_NUBLE.md` (léelo entero) · **Concilio:** `gobernanza/PROMPT_CONCILIO.md` + `AGENTS.md`  
**Estado:** `gobernanza/SESSION_STATE.json` + cola de `gobernanza/LEDGER.md` (si chocan, manda el ledger y corrige el JSON)

Antes de escribir: `MAPA.md`, `data/roles.md`, `specs/001-vs01/spec.md` (S-003), ADR-026 y ADR-042 en `vinculaterritorio-repo/docs/adr/`, issues GitHub **#53 #54 #19**. No edites `definicion/`. No contestes P-01..P-29. Cero dato sintético. IDs `VT-*` inmutables. `organizationId` jamás del cliente.

## Qué cierra esta sesión (un módulo)

**Issue canónica:** [#54 FIX H-009](https://github.com/vinculaterritorio/requerimientos/issues/54) — `POST /api/v1/contexts/actions/activate` retorna 403 cuando debe ser 200.  
**Padre:** [#53 CRITICAL ADR-026](https://github.com/vinculaterritorio/requerimientos/issues/53).  
**Deuda homóloga:** [#19 C-03](https://github.com/vinculaterritorio/requerimientos/issues/19) — `setContext` lee `rowCount` sobre un resultado que a veces es **array de filas**.  
**Test que debe pasar:** `S-003/ADR-026` en `vinculaterritorio-repo/apps/api/src/spec-acceptance.test.ts` (~línea 305): María activa `MEMBERSHIP_MARIA_ST_NUBLE` con `organizationId: "org-atacante"` en el body → **200**, contexto derivado server-side = org ST Ñuble, `ContextSwitched` en PG, detail solo IDs.

**Fuera de este WIP (no lo abras):** #55 H-010 (RLS cross-org). Ese es el siguiente módulo cuando H-009 esté verde. No inventes tabla `_session_context` ni `vt_current_org_v2` aquí.

**Tampoco toques:** rotación de secretos (C-01, H-2), Auth0 (A6), P-05/P-26/P-27, `definicion/`.

## Hipótesis ya observada (verificar, no asumir)

1. `ContextController.activateContext` hace 403 si `resolveIdentity` o `findActiveMembership` fallan **o** si `sessionService.setContext` retorna falso (`vinculaterritorio-repo/apps/api/src/controllers/context.controller.ts`).
2. `setContext` en `packages/auth/src/session.service.ts` ~L150: `if ((res as any).rowCount !== 1) return false`. Con `tx` (camino real de activate, `withTx`), `tx.query` suele devolver **filas**, no `QueryResult`. `rowCount` queda `undefined` → 403 en membresía válida. Eso viola fail-closed honesto: rechaza a quien sí tiene derecho.
3. PR #32 dijo «H-009 cerrado» por un `identity` undefined distinto. El acceptance del 2026-09-08 sigue en 403. El síntoma vigente es #54 + #19, no el 500 ya parcheado.
4. ADR-026 no se «arregla» haciendo que el cliente mande org. El body puede traer `organizationId` atacante; se ignora. La org sale de `active_membership`.

## Concilio obligatorio (si falta uno, el gate no cierra)

Convoca **en paralelo** los cuatro especialistas **y** ejerce el núcleo. Archivos: `.claude/agents/backend.md`, `bi.md`, `frontend.md`, `ui-ux.md`.

| Voz | Qué hace en ESTE módulo | CONTRA (obligatorio, textual) |
|---|---|---|
| **SPEC** | Cita S-003, VT-IAM-RF-011, ADR-026, ADR-042. Sin spec no hay código. | — |
| **backend** | Dueño del fix. Distingue `tx.query` vs `pool.query` sin `as any`. Prueba focalizada de `setContext`: válido / inexistente / revocado. Fail-closed se mantiene para ajena y revocada. | ¿El OpenAPI promete 200 Session y el DDL/sesión no pueden cumplirlo? ¿`withTenantContext` + `set_config(..., true)` sigue LOCAL a la tx? |
| **bi** | Cero números nuevos en API/UI. El test afirma IDs y ausencia de filas ajenas, no conteos globales. | ¿Algún expect cuenta «cuántas needs hay» en vez de «esta need no aparece bajo este tenant»? Small-N (P-16) no se cierra. |
| **frontend** | El combobox de contexto no inventa org. Tras 200, la vista se revalida contra el servidor. Errores: qué pasó y qué hacer, sin códigos crudos. | ¿La UI trata 403 de activate como éxito o traga el envelope? ¿Reintroduce `organizationId` en el POST? |
| **ui-ux** | Si no hay diff visual, valida el estado de error del switcher contra tokens y DoD. No rediseñes. | ¿El rechazo de contexto usa solo color? ¿Foco/teclado del combobox se rompe si cambias copy? |
| **CODE** | Implementa el mínimo. Verifica ejecutando, no declarando. | — |
| **REVIEW** | Veto si falta evidencia, si hay `as any` en el camino, si se tocó H-010, si CONTRA está vacío. | — |
| **CONTRA** | El orquestador publica la mejor objeción de BE+BI+FE+UX. **Si CONTRA no objeta, el gate es inválido.** | Al menos una objeción real por especialista. |

## Implementación (después del concilio, no antes)

- Un solo diff: contrato de resultado de `setContext` (+ test). No rediseñes RLS. No montes página `/mi-trabajo` cliente. No parches `performance.measure`.
- `vt_app_runtime` NOLOGIN NOBYPASSRLS. Auditoría: `ContextSwitched`, `detail` solo IDs (`data/privacidad.md` §2).
- GitHub Project `VinculaTerritorio — Backlog (2026-09-07)`: al cerrar, mueve #54 (y #19 si queda cubierto) a Done con evidencia. #53 y #55 siguen abiertos.

## Verificar (ejecutar; cwd `vinculaterritorio-repo/`)

```
pnpm --dir apps/api exec tsc --noEmit
pnpm --dir apps/api test src/spec-acceptance.test.ts
pnpm --dir apps/api test
pnpm run boundaries
npx -y @apidevtools/swagger-cli@4 validate ../specs/001-vs01/contracts/openapi.yaml
```

Criterio de gate: `S-003/ADR-026` en **200**; S-003 membresía ajena y revocada siguen **403**; fail-closed intacto. No declares APPROVE si acceptance no corrió contra PostgreSQL real.

## Entrega

1. Diff mínimo + tests.  
2. Acta de gate (`gobernanza/gates/`) con veredicto APPROVE | APPROVE_WITH_FINDINGS | REJECT y **CONTRA textual de los cuatro**.  
3. Entrada append-only en `gobernanza/LEDGER.md`.  
4. `SESSION_STATE.json` verdadero (módulo, WIP, hallazgos).  
5. Comentario en #54 (y #19 si aplica) con comando + resultado. No cierres #55.  
6. P-* que siguen bloqueando lo siguiente: ninguno para H-010; P-25/A6 siguen humanos para prod.

Empieza por leer y convocar agentes. No contestes con más gobernanza: cierra el 403.

---
