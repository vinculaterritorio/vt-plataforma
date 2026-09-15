# Prompt — Claude Code: matriz de diseño por rol + root cause compartido

Primer mensaje. WIP=1 de **evaluación profunda de UI**, no de producto nuevo. Puedes lanzar **hasta 3 agentes en paralelo** con fronteras claras; un orquestador consolida. No commits salvo pedido del dueño.

---

## Contexto

Hogar: `F:\Code\VT`. App: `apps/web`. Tokens: `packages/ui/src/styles/tokens.css`. Roles: `data/roles.md`. Shell: SideNav + TopBar. Checklist: `.claude/agents/ui-ux.md` + `.claude/agents/frontend.md`. Prohibido Tailwind y literales de color. No edites `definicion/`. No contestes P-05..P-29.

Evidencia del dueño en producción (`www.vinculaterritorio.cl`):

1. Índices/alta con controles nativos o filas rotas (ver `gobernanza/PROMPT_UI_LAYOUT_BREAK.md`) — **otro módulo**; este prompt **no** lo reabre entero.
2. **Nuevo:** en `/agreements` como **Gestor institucional / UnACh**, al expandir un convenio el título + «Sin vigencia definida» / resumen («Alcance acotado…», «En negociación…») se **aplastan a una columna de pocos caracteres**; badge VIGENTE y botones quedan al lado. Mismo patrón de fila en otras vistas donde el dueño **no tiene acceso** con su cuenta actual.

Hipótesis a verificar (no asumir): `.detalle { flex-basis: 100% }` dentro de `.fila { display: flex }` **sin** `flex-wrap` (p. ej. `ChallengeMatching.module.css` + `AgreementsList.module.css`) hace que el panel pelee el eje horizontal y aplaste `.texto`.

## Objetivo

Una **matriz rol × pantalla × estado** (lista / expandido / vacío / alta / sin permiso) con veredicto UI, más el **arreglo del layout compartido** que provoca el aplastamiento. Emulación de roles **solo en local** con el corpus; no `AUTH_DEV_LOGIN` en producción.

## Emular roles (local, sin Google obligatorio)

Corpus `db/seed-dev.sql` + `data/roles.md` §3:

| Persona de prueba | Rol activo | Org | Para qué mirar |
|---|---|---|---|
| Rodrigo | `representante_empresarial` | Agrícola Las Vegas | Alta necesidad, listas empresa, CTA «+ Registrar necesidad» |
| María | `gestor_institucional` | UnACh | Estructurar, convenios universidad, detalle expandido (la captura) |
| María | `gestor_regional` | ST Ñuble / operador | Home/contexto ST; **sin** inventar bandeja P-05 |
| Carla | `gestor_institucional` | UBB / Biobío | Misma UI, otro tenant (RLS: no ve datos Ñuble) |
| Platform admin (si claim local) | act-as **sin** fingir rol | — | Menú admin; act-as no inventa `membership.role` (`roles.ts`) |

Cómo entrar **sin** Google real (elige uno; documenta cuál):

1. Preferido e2e: `apps/web/e2e/sesion.ts` → `entrarComo('maria'|'mariaRegional'|'mariaIndustria'|'rodrigo'|'carla')` (acuña cookie vía CLI/BD).
2. O UI: mock OIDC loopback / botones de desarrollo si `AUTH_DEV_LOGIN=true` **y** `NODE_ENV≠production` (`apps/api/src/auth/dev-login.ts`). En compose suele estar `false`; enciéndelo **solo** en el `.env` raíz local si hace falta, nunca en Vercel.
3. Con sesión: `ContextSwitcher` cambia membresía (`POST …/activate` solo `{ membershipId }`). Act-as de platform admin **no** sustituye esta matriz de roles.

Prohibido: seed GORE/CORFO/SERCOTEC; UUIDs hardcodeados en producto; emular roles en producción con `AUTH_DEV_LOGIN`.

## Matriz mínima (cada celda: OK / ROTO / N/A + captura o ruta de archivo)

Pantallas: `/needs`, `/needs/new`, `/needs/[id]`, `/challenges`, `/capabilities`, `/organizations`, `/projects`, `/agreements` (**lista + expandido**), `/funding`, `/internships`, `/training`, `/knowledge`, `/memberships` (solo gestores), `/admin` (solo platform), landing `/`.

Estados por pantalla cuando aplique: vacío · con datos · filtros · alta inline · **fila expandida** · 403/oculto por policy · sin contexto (`SinContexto`).

Criterios ROTO: control nativo visible; texto aplastado (< ~12ch de ancho útil); dos CTA primarios; solape header; literales de color; `onclick` en `<tr>`; empty con CTA duplicado.

## Paralelización (3 agentes, fronteras)

| Agente | Dueño | Entrega | No toca |
|---|---|---|---|
| **A — Layout root** (ui-ux + frontend) | Causa del aplastamiento en fila expandible (`ChallengeMatching.module.css` / `AgreementsList*`). Fix: wrap del detalle a 100% de ancho **bajo** la fila, o estructura DOM que no meta `.detalle` como hermano flex sin wrap. Regresión visual convenios UnACh. | Diff CSS/TSX + antes/después 1440 | Auth, seed, otras rutas salvo el CSS compartido |
| **B — Matriz por rol** (frontend) | Levantar local + entrarComo × 4 contextos. Completar la matriz. Playwright opcional: un spec por rol que abre `/agreements` expandido y assert `getBoundingClientRect().width` del título > umbral (p. ej. 200px). | Tabla markdown en acta + specs si los escribe | No “arreglar” 8 pantallas de índice (eso es PROMPT_UI_LAYOUT_BREAK) |
| **C — Inventario de consumidores** (explore → fix mínimo) | Grep quién importa `ChallengeMatching.module.css` / patrón `.fila`+detalle. Lista impacto. Si el fix de A rompe matching/funding/internships, parche mínimo alineado. | Lista archivo→uso + parches si A lo exige | No rediseñar matching de negocio |

Orquestador: merge A→C→verificar; B corre en paralelo desde el minuto 0. **Un solo PR/diff** al final. Objeción CONTRA: ¿el fix es `width:9999px`? ¿AUTH_DEV_LOGIN quedó true? ¿la matriz saltó `gestor_regional`?

## Verificar

```
pnpm --dir apps/web exec tsc --noEmit
pnpm --dir apps/web test   # o los specs nuevos de rol
pnpm run check:contrast    # si tocaste tokens
```

Smoke manual o Playwright: María UnACh → `/agreements` → expandir convenio con resumen largo → el bloque de texto **no** es columna de 1–3 caracteres; panel PARTES/PROYECTOS/DOCUMENTOS debajo a ancho completo.

## Fuera de alcance

P-05 (visibilidad ST), Auth0, Gemini, CI, PROMPT_UI_LAYOUT_BREAK completo (índices nativos) salvo que el mismo CSS los arregle de regalo, inventar datos cross-tenant.

## Primera acción

Agente A: reproduce el aplastamiento en código (estructura DOM de `AgreementsList` al expandir) y confirma o refuta la hipótesis flex. Agente B: enciende emulación local y rellena la primera columna de la matriz (María UnACh + Rodrigo). No preguntes “listo”.
