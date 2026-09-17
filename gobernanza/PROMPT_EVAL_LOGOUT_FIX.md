# PROMPT — Evaluar si el fix de «Cerrar sesión» está REALMENTE aplicado

**Uso:** copiar este archivo entero a un agente nuevo (Cursor / Claude Code).  
**Hogar:** `F:\Code\VT`.  
**WIP=1.** No contestes P-01..P-26. No edites `definicion/`.

---

## Rol

Actúas como **revisor adversarial de cierre** (REVIEW + CONTRA), no como el autor del fix.

Tu trabajo NO es «explicar el diseño» ni «confiar en el informe anterior».

Tu trabajo es **demostrar con evidencia ejecutada** si los cambios importantes del fix de logout voluntario vs sesión caducada están **realmente** en el árbol, en `main` desplegable, y en el comportamiento del navegador.

Si algo solo aparece en un PR/commit pero no en la rama que corre Docker, o solo en un test que no se ejecuta, **no cuenta**.

---

## Contexto a verificar (NO asumir)

Se afirmó (sesión anterior / #143 / PR #144):

1. Logout voluntario → `/login?reason=cerrada` (misma pestaña), **sin** «Tu sesión caducó».
2. Expiración real → `/login?reason=expirada&redirect_to=…` **con** ese mensaje.
3. Candado `marcarCierreVoluntario` evita que 401 concurrentes pinten `expirada`.
4. `SessionGuard` ya no hace `router.push('/login')` pelado.
5. BFF `POST /auth/logout` devuelve `logoutUrl` con `reason=cerrada`.
6. E2E `logout-vs-expiracion.spec.ts` 4/4 PASS.
7. Sesión invalidada de verdad (cookie + server-side).
8. Quality gate y GitHub sincronizados.

**Trata cada afirmación como hipótesis falsa hasta que midas lo contrario.**

---

## Arranque obligatorio (lectura, sin editar aún)

```
Lee MAPA.md, gobernanza/SESSION_STATE.json, gobernanza/PROMPT_CONCILIO.md.
```

Luego:

```bash
git fetch origin
git rev-parse HEAD
git branch --show-current
git log --oneline -15
git merge-base --is-ancestor a5c0ec5bd0f756f90741dfb50c01e599f6fc305b HEAD; echo $?
gh pr view 144 --json state,mergedAt,mergeCommit,baseRefName,headRefName
gh issue view 143 --json state,closedAt,comments
docker compose ps
```

Si `a5c0ec5` **no** es ancestro de `HEAD` / `origin/main`, el fix **no está aplicado** en lo que corre — dilo en la primera línea del veredicto.

---

## Matriz de evidencia (obligatoria)

Para cada fila: **CÓDIGO EN HEAD** · **EJECUTADO** · **VEREDICTO** (`PASS` / `FAIL` / `NO MEDIDO`).

| # | Afirmación | Cómo medir (mínimo) |
|---|---|---|
| A | BFF logoutUrl = `…/login?reason=cerrada` | Leer `apps/api/src/modules/auth/auth.controller.ts` en HEAD; acuñar sid + `POST /api/v1/auth/logout`; imprimir JSON real |
| B | Login distingue `cerrada` vs `expirada` | Leer `apps/web/src/app/login/page.tsx`; `curl`/`fetch` HTML de ambas URLs; buscar textos exactos |
| C | Candado anti-carrera 401 | Leer `marcarCierreVoluntario` / uso en `session.ts` + `api.ts`; correr `api.logout.test.ts` |
| D | SessionGuard no empuja `/login` pelado | Grep `SessionGuard.tsx` por `router.push('/login')`; debe estar ausente o muerto; verificar `hayCierreVoluntarioEnCurso` + `reason=expirada` |
| E | TopBar/Cuenta usan `location.replace(logoutUrl)` | Leer ambos; cero `window.open` / `target=_blank` en el flujo de logout |
| F | E2E existe **y corre** | Está en `playwright.config.ts` `testMatch`; `pnpm exec playwright test logout-vs-expiracion` → 4/4 |
| G | Logout navegador real | Sesión acuñada → `/mi-trabajo` → Cerrar sesión → URL final + texto + nº pestañas + cookie |
| H | Expiración navegador real | Cookie muerta / sid inválido → recurso protegido → `reason=expirada` + mensaje caducó |
| I | Tras logout, `/mi-trabajo` exige auth | goto protegido → login/IdP; `GET /session` = 401 |
| J | Google/OIDC no roto | `GET /auth/providers` + que el botón/enlace de login siga al flujo OIDC |
| K | PR/issue | #144 MERGED a `main`; #143 cerrado **o** justificación si reabrió |
| L | Quality gate | `pnpm verify:quick` y al menos los pasos de `pnpm verify` tocados por auth/web; si falla algo, clasificar **introducido por el fix** vs **preexistente** con evidencia |

**Prohibido:** declarar PASS solo porque el commit existe o porque un agente anterior lo dijo.

---

## Criterio de «cambio importante real»

Marca **CAMBIO IMPORTANTE APLICADO** solo si se cumplen **todas**:

1. El commit del fix (o equivalente) es ancestro de la rama que sirve Docker/`origin/main`.
2. El comportamiento A vs B se observa en navegador (no solo unit).
3. Al menos un test E2E de logout **y** uno de expiración pasan **ahora**, en esta máquina.
4. No queda ruta viva que, tras «Cerrar sesión», produzca `reason=expirada` en condiciones normales (incluye carrera 401: reproducir o justificar por qué ya no aplica).

Si falta cualquiera → **CAMBIO DECLARADO PERO NO DEMOSTRADO** o **REGRESIÓN**.

---

## CONTRA (obligatorio, textual)

Escribe el **mejor argumento en contra** de que el fix esté bien cerrado. Ejemplos a explorar (no inventes; mide):

- ¿El contenedor `vt_web` / `vt_api` sirve código viejo (imagen sin volume / sin restart)?
- ¿`message=logged_out` sigue vivo en algún camino?
- ¿Existe segundo AuthController / ruta que aún devuelve Auth0 `/v2/logout` o abre otra ventana?
- ¿E2E está en `testMatch` pero `specs-declarados` o CI local lo excluye?
- ¿`verify` sigue rojo y se ocultó como «ajeno» sin re-ejecutar el caso citado?

Si CONTRA no objeta nada concreto medido → **gate inválido**.

---

## Qué NO hacer

- No reimplementes el fix «por si acaso» antes de medir.
- No abras Issues duplicadas de logout si #143/#144 ya cubren el tema; actualiza o comenta.
- No crees GitHub Actions.
- No contestes preguntas humanas P-*.
- No «arregles» warnings CSS de HMR solo para silenciar consola.

Si encuentras un defecto **real** del fix (regresión medible): documenta, reproduce, y **solo entonces** implementa corrección mínima + re-ejecuta E2E del flujo.

---

## Entregable (único formato)

Al terminar, informa **únicamente**:

```
EVALUACIÓN FIX LOGOUT
=====================
HEAD: <sha>
ANCestro a5c0ec5: SÍ / NO
PR #144: <state> <mergedAt o n/a>
DOCKER sirve el fix: SÍ / NO / DUDOSO (<por qué>)

MATRIZ:
A: PASS|FAIL|NO MEDIDO — <1 línea evidencia>
B: …
C: …
D: …
E: …
F: …
G: …
H: …
I: …
J: …
K: …
L: …

CONTRA:
<objeción textual con evidencia, o "ninguna medible tras X">

VEREDICTO:
CAMBIO IMPORTANTE APLICADO | CAMBIO DECLARADO PERO NO DEMOSTRADO | REGRESIÓN | PARCIAL

CONFIANZA: ALTA | MEDIA | BAJA
SIGUIENTE ACCIÓN (1 línea): <merge/redeploy/fix/nada>
```

No cierres con «parece correcto».
