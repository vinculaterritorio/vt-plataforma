# Prompt — Claude Code: desbloquear producción + CTA único (WIP=1)

Primer mensaje. El dueño no corre comandos. Tú construyes, verificas y dejas evidencia. No preguntes “listo”. No contestes P-*. No edites `definicion/`. No amplíes módulos.

---

## Contexto (ya pasó; no lo reabras)

Corte auditado: [gobernanza/gates/G-V1.0-READINESS.md](gates/G-V1.0-READINESS.md) → **NO-GO**.

Ya en `main` (PR #140 + `ad9390a`):

- Listados/altas normalizados (`ListFilters`, `BloqueAlta`).
- CORS allowlist en `apps/api/src/main.ts` (ya no `origin:true`).
- Ruta `/admin/ai-usage` **eliminada**; consumo en `/admin#consumo-ia`.
- Actions de GitHub **retirados**; la puerta baja a la máquina (`scripts/verify.sh`, `docs/operaciones/CI-LOCAL.md`).

**Aún abierto y es el WIP de este prompt:**

1. **#139 sigue OPEN** — falta **demostrar** deploy Preview+Production Ready y que `www` sirve el SHA de `main` (sin la lambda fantasma).
2. **P0-10 doble CTA** — `SideNav.tsx` y `NeedsList.tsx` siguen enlazando ambos a `/needs/new` cuando `representante_empresarial` ve la lista llena; `m03-necesidades.spec.ts` exige una sola puerta en el listado (o el producto debe dejar una sola acción primaria visible en esa pantalla).
3. **Puerta local** — Docker + `scripts/verify.sh` (o `verificacion-autoritativa`) debe correr en verde en esta máquina; sin eso B sigue NO MEDIDO.
4. **Redeploy API** — CORS nuevo no vale en prod hasta Railway.

Fuera de este WIP (humano / otro turno): #95 rotación secretos, A6/MFA, P-05/P-26, ampliar OpenAPI #71, cert E2E prod (#67).

## Módulo único

**Desbloquear el camino commit → www + cerrar el defecto de producto “dos Registrar necesidad”.**

Hogar: `F:\Code\VT`. Rama desde `main` actual. Un solo `.env` en la raíz.

## Contrato que debes dejar

| Criterio | Hecho |
|---|---|
| `npx vercel build --prod` (cwd `apps/web` / rootDirectory del proyecto) | **exit 0** sin `Unable to find lambda for route: /admin/ai-usage` |
| Deploy Preview **y** Production | estado **Ready**; anotar `dpl_*` y SHA |
| `www.vinculaterritorio.cl` | sirve el SHA de ese deploy (smoke: portada sin corpus viejo; `/admin/ai-usage` redirige o 404→admin, no tumba el build) |
| Issue #139 | comentario con comandos + `gh issue close` **solo** si Ready está evidenciado |
| En `/needs` con lista llena y rol que puede registrar | **una** acción primaria a `/needs/new` en la superficie principal: o solo el CTA del listado, o solo el del rail — no los dos compitiendo. Preferencia de producto: **rail (SideNav) = CTA primario**; en `NeedsList` con filas, quitar el segundo enlace (dejar empty-state CTA si la lista está vacía). Ajustar `m03` para medir la puerta que quede (rail **o** main, no ambos como fallo). |
| `scripts/verify.sh` o puerta autoritativa local | exit 0 (Docker up, PG :55432) |
| Railway API | redeploy con el CORS allowlist; smoke `GET /api/v1/health` 200 |
| LEDGER + SESSION_STATE | append honesto; `wip:0` al cerrar |
| Commit/push | **solo si el dueño lo pide en el chat**; si no, deja el diff listo |

## Pasos (orden)

1. `git fetch && git rev-parse HEAD && git status -sb`. Confirma que `/admin/ai-usage/page.tsx` no existe y que `next.config` redirige.
2. Levanta Docker / PG. Corre `bash scripts/verify.sh` (o el doc `CI-LOCAL.md`). Pega la cola. Si falla, arregla el mínimo — no digas verde.
3. CTA: edita `NeedsList.tsx` (quitar CTA duplicado cuando hay filas) o SideNav — **una** primaria. Actualiza `e2e/m03-necesidades.spec.ts` al contrato elegido. `pnpm --dir apps/web exec tsc --noEmit` + vitest web afectados.
4. `npx vercel build --prod --yes` desde el directorio que use el proyecto Vercel (`apps/web`). Si vuelve el error de lambda, no adivines cinco veces: inventaria `staticRoutes` / páginas bajo `admin/` y aísla.
5. Deploy (CLI o dashboard). Smoke:
   - `curl -sS -o NUL -w "%{http_code}" https://www.vinculaterritorio.cl/`
   - comprobar que el HTML/JS ya no es el de `4ce266e` (p. ej. ausencia del panel de riego del mockup; presencia de textos de la dirección 40).
6. Comentario en #139 con evidencia; cerrar solo con Ready.
7. Redeploy Railway API; no interpolar secretos en el chat.
8. LEDGER append (id = max+1). SESSION_STATE: siguiente hueco = #95 humano + corrida Playwright roles si verify ya verde.

## Prohibido

Reintroducir workflows de Actions “para cumplir C-04”. Fingir MFA activo. Contestar P-11/P-95. Seed GORE. Declarar V1.0 GO. Ampliar OpenAPI en este turno. Página temporal `vista-previa-ui` en el árbol final.

## Objeción obligatoria

¿`www` sigue sirviendo un SHA anterior? ¿Quedan dos `a[href="/needs/new"]` visibles a la vez para Rodrigo con lista llena? ¿CORS en Railway sigue siendo el binario viejo?

Empieza por el paso 1 ahora.
