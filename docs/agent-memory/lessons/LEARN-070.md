---
id: LEARN-070
date: 2026-10-15
task: "#382: el preflight dijo LISTO con el árbol 92 commits detrás de origin/main (sesión WSL del 15-10)"
component: "scripts/preflight-entorno.mjs (arbol-al-dia), CLAUDE.md «Arranque»"
type: RULE
memory: falla
title: "Un preflight que no mira origin/main da LISTO con las reglas de un árbol viejo"
status: ACTIVE
confidence: MEDIUM
tags:
  - preflight
  - entorno
  - origin-main
  - falso-verde
  - reglas
symptoms:
  - "pnpm preflight dice LISTO y git status, tras un fetch, dice «detrás N»"
  - "una sesión aplica reglas o reserva migraciones que en origin/main ya cambiaron"
  - "git fetch falla en WSL con «could not read Username for 'https://github.com'»"
references:
  - "file:scripts/preflight-entorno.mjs"
  - "file:scripts/pruebas/preflight-arbol-al-dia.test.mjs"
  - "file:scripts/integrar-rama.sh"
supersedes: []
relations:
  related_to:
    - LEARN-050
    - LEARN-054
---

# Un preflight que no mira origin/main da LISTO con las reglas de un árbol viejo

## Observation

El 13-10 una sesión trabajó 85 commits detrás de `origin/main`, y el 15-10 otra
lo hizo 92 commits detrás (`79a5e33d` frente a `22d552f6`). En los dos casos
`pnpm preflight` dijo LISTO. Medía base, API, web, esquema, paquetes y carga,
pero ninguna medición comparaba `HEAD` con el remoto. Así, las reglas cargadas
(CLAUDE.md, la orquestación, las migraciones reservadas) y la tarea «vigente»
(#352, que ya estaba cerrada en el remoto) eran las de un árbol viejo.

## Evidence

- 15-10: tras `git fetch` con el token, `git rev-list --left-right --count main...origin/main` daba `0 92`, y #352, #353, #358 y #335 estaban cerradas en GitHub.
- La medición nueva `arbol-al-dia`, sobre un árbol en `79a5e33d`, da NO LISTO: «92 commit(s) detrás de origin/main (22d552f6) y ahí cambian 15 fichero(s) de reglas».
- En WSL, `git fetch` sin credencial falla con «could not read Username». Un árbol de agente no tiene `.env`, y sin token daba NO MEDIDO hasta que el token se buscó también en el árbol principal (`--git-common-dir`).

## Lesson

Que el entorno esté sano no dice que el árbol sea el vigente. Compararlo con
`origin/main` sólo vale después de traerlo: un `origin/main` sin refrescar es el
mismo falso verde.

## Rule

`pnpm preflight` mide `arbol-al-dia` primero, en los tres modos:
- detrás y con ficheros de reglas cambiados → NO LISTO, que nombra los ficheros;
- detrás sin reglas cambiadas → LISTO con aviso;
- sin poder traer el remoto → NO MEDIDO.

Al arrancar una sesión, ésa es la primera lectura. Ante un NO LISTO se avanza el
árbol o se trabaja en uno de `origin/main`; no se pregunta al dueño.

## Confidence Justification

MEDIUM: hay dos episodios medidos y 8 pruebas con repositorios temporales que
fallan con las dos mutaciones probadas (quitar el fetch, quitar el filtro de
reglas). La lista de ficheros de reglas es la propuesta de #382 y no está
contrastada con más casos.

## Invalidation Criteria

Deja de valer si el tronco deja de ser `origin/main`, o si las reglas pasan a
vivir fuera de los ficheros que lista `REGLAS_DE_TRABAJO`.
