# Gate G-VS01-FINDINGS — cierre de hallazgos accionables (post G-VS01-HISTORIAS)

**Fecha:** 2026-09-04 · **Rama:** `dev` · **WIP=1** · **BoundedLoop:** 2/3  
**Rector:** hallazgos de `gobernanza/gates/G-VS01-HISTORIAS.md` (no P-*).  
**Concilio:** CODE (BE+FE) · CONTRA-BE · CONTRA-BI · CONTRA-FE/ui-ux.

## Veredicto: **APPROVE_WITH_FINDINGS**

Se cerraron en código cuatro brechas que un humano nota. No se declara VS-01 cerrado. No se contestan P-05/P-26/A6/P-25.

| Hallazgo | Qué se hizo |
|---|---|
| CB-H1 | Act-as **ya no** otorga `need.create` / `need.update` / `need.convert`. POST /needs en act-as → **403** `VT_AUTH_FORBIDDEN`. UI: `canRegisterNeed`/`canStructureNeed` ignoran platformAdmin. |
| WF08-F1 | Stepper de 7 pasos (Problema…Revisión) en detalle de necesidad. POST convert con title/objective/scope. Actores y confidencialidad ST **no** se inventan como columnas. |
| NAV-F1 | «Cifras de operación» solo con organización de trabajo. No está en el menú vacío. |
| T08-F1 | Marcador IA: 12px, superficie + borde punteado, no color solo ni 10px uppercase. |

También: `workingOrganization` duplicado (el segundo ignoraba act-as) unificado; `@nestjs/testing` restaurado como devDependency (la suite HTTP no cargaba).

## Verificación ejecutada

- `pnpm --dir apps/api test` → **116 passed** (platform-admin (3) incluye POST /needs 403 en act-as)
- `pnpm --dir apps/web test` → **7 passed** (`canRegisterNeed(undefined, true) === false`)
- `pnpm --dir apps/web exec tsc --noEmit` → exit 0 (excluido `.next-live` del tsconfig)

Navegador Google: **no ejecutado** (E2E-F1; sin MCP de browser en esta sesión).

## CONTRA textual

**CONTRA-BE — OBJETA cierre total:** act-as sigue pudiendo `membership.manage` (hace falta para PATCH de rol C-16 en el mismo test). PATCH de desafío sigue anotado `challenge.view`. No se re-ejecutó `cross-tenant.sql`.

**CONTRA-BI — OBJETA analítica:** el ítem de menú cambió de nombre y ya no aparece sin tenant; las filas siguen usando ids M-03..M-08 de un snapshot operacional (C-17). No es M10. P-03/P-16 intactos.

**CONTRA-FE/ui-ux — OBJETA producto completo:** el stepper no persiste «actores» ni un picker de visibilidad (correcto: no hay columna / P-05). No hay prueba de teclado/axe del stepper. El riel no usa `--vt-cmp-stepper-track` (se evitó token de capa 3). Google no se clicó.

## Hallazgos que siguen abiertos (humanos o fuera)

E2E-F1 (Google en navegador) · P-05 · P-26 · A6 Auth0 · P-25 · H-2 · R1b-F1 (universidad no ve needs de empresa: RLS; sharing = P-05) · C-17 no es M10 · dos entradas L-081 en el ledger (no se reutiliza el id).

## P-* no tocadas

P-01..P-12, P-14, P-16..P-26. H-2 sigue HUMANO.
