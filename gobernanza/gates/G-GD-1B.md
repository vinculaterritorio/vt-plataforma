# Gate G-GD-1b — adjuntos alimentan la estructuración + a11y leftover

**Fecha:** 2026-09-04 · **Rama:** `dev` · **WIP=1** · **BoundedLoop:** 1/3  
**Rector:** `gobernanza/OBJETIVO_SAAS.md` GD-1b; leftover CU4-9b / Escape / stepper teclado.  
**Concilio:** CODE · CONTRA-BE · CONTRA-BI · CONTRA-FE/ui-ux.

## Veredicto: **APPROVE_WITH_FINDINGS**

No se declara VS-01 cerrado. No se contestan P-05 / P-26 / A6 / P-25 / P-27.

| Ítem | Qué se hizo |
|---|---|
| GD-1b | `POST /needs/:id/actions/structure-with-ai` carga `file_asset` (RLS, tope 2 MiB) y lo pasa al puerto `obtenerAsistente()`. Gemini: texto + `inline_data`. Mock: deriva del documento y cuenta adjuntos. **fileName no viaja** al modelo ni al audit. |
| PATCH desafío | `@RequirePolicy("challenge.create")` — mismos roles que estructurar. Act-as no edita. |
| Needs HTTP | `@RequirePolicy` en list/create/get/patch/structure/apply/convert (T-07 en este controller). |
| CU4-9b | Se quitó `sidebar { order: -1 }` en detalle móvil (tab = visual). |
| Escape/trap | `ContextSwitcher` es `<dialog>` nativo (`showModal`, Escape, backdrop, restore foco). |
| Stepper | Cada paso es `<button type="button">`. |
| Desafío UI | Guardar sólo si `canEditNeedDraft` (industria o gestor institucional). |

## Verificación ejecutada

- `pnpm --dir apps/api test` → **94 passed / 72 failed / 6 skipped**. Unitarios de IA: `ai.test.ts` **15/15**, `structure.adapter.test.ts` **2/2**. Los HTTP (spec-acceptance, documents, platform-admin, …) responden **401 `VT_AUTH_REQUIRED` («Sesión requerida.»)** — `registerFixture` no inyecta identidad en esta corrida; no se declara el wire GD-1b HTTP como verde.
- `pnpm --dir apps/web test` → **7 passed**
- `pnpm --dir apps/web exec tsc --noEmit` → exit 0
- Navegador Google / axe: **no ejecutados** (E2E-F1; sin MCP de browser)

## CONTRA textual

**CONTRA-BE — OBJETA cierre total:** las suites HTTP no demostraron adjunto→sug-3 en el wire (401 de sesión). `editarBorrador` sigue sin `audit_event`. Nivel gratuito de Gemini + adjuntos reales = P-27 / `GEMINI_ACEPTO_USO_DE_DATOS`. Un PDF que no cabe se omite y se sigue con el siguiente (mejor que el `break` greedy; sigue sin test de presupuesto).

**CONTRA-BI — OBJETA analítica:** sug-3 pide contrastar magnitud con adjuntos. Es texto HITL, no M-xx ni KPI de documentos. C-17 intacto. P-03/P-16 intactos.

**CONTRA-FE/ui-ux — OBJETA producto completo:** no hay axe ni recorrido de teclado en navegador. El conmutador no reutiliza `Dialog` de `@vt/ui`. Google no se clicó. Tanda 2 no se abre.

## Hallazgos que siguen abiertos

E2E-F1 (Google en navegador) · HTTP fixtures 401 en esta máquina · axe del modal/stepper · PATCH desafío sin evento de auditoría · P-05 · P-26 · A6 Auth0 · P-25 · P-27 · H-2 · R1b-F1 (RLS universidad/empresa) · C-17 no es M10.

## P-* no tocadas

P-01..P-12, P-14, P-16..P-27. H-2 sigue HUMANO.
