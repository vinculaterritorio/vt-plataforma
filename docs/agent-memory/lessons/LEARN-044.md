---
id: LEARN-044
title: "Una puerta que no corre no informa: el validador tiene que estar en verify y sus pruebas tienen que coleccionar"
date: 2026-09-24
task: "Reparar pnpm check:learning (rojo) y la prueba check-agent-learning.test.mjs (no cargaba)"
component: "scripts/check-agent-learning.mjs, scripts/agent-learning-store.mjs, scripts/verify.sh"
type: RULE
memory: procedimental
restored_from: "07005d6:docs/agent-memory/lessons/LEARN-014.md"
status: ACTIVE
confidence: HIGH
tags:
  - gates
  - agent-memory
  - verification
references:
  - "S-011 criterios 4, 5, 8 y 9 (specs/003-agent-learning/spec.md)"
  - "commit a480824 (prueba escrita contra funciones que nunca se implementaron)"
  - "LEARN-008 Test Tautológico"
supersedes: []
symptoms:
  - "pnpm check:learning en rojo y nadie se enteró"
  - "un archivo de pruebas no carga y la puerta lo cuenta como un solo fallo"
relations:
  related_to:
    - LEARN-008
    - LEARN-041
    - LEARN-042
---

> **Restaurada el 2026-09-29.** Se escribió como LEARN-014 en `07005d6` (24-09) y `8a271c4`
> la sobrescribió el mismo día con la nota de Lucide: los IDs se asignaban a mano y chocaron.
> Texto original íntegro; sólo cambian el `id` y los campos de grafo. Ver LEARN-046.

# Una puerta que no corre no informa

## Observation

El 24-09-2026, `pnpm check:learning` —el enforcement que CLAUDE.md anuncia para el
protocolo L4— estaba **rojo**: 4 de 5 recibos sin `phases`/`links` y un veredicto
`CONTINUE` fuera del contrato. Nadie lo vio porque **ninguna puerta lo ejecutaba**:
ni `scripts/verify.sh` ni `scripts/verificacion-autoritativa.sh`.

Al mismo tiempo, `scripts/pruebas/check-agent-learning.test.mjs` (26 controles
negativos de S-011) **no cargaba**: importaba `validateStore`, `ledgerPrefix`,
`validateSchema`, `searchLessons` y `findPreviousAttempts` de un validador que no
los exporta. La puerta `pnpm gate` lo contaba como 1 fallo entre 163, no como 23
pruebas sin coleccionar. Y `scripts/agent-learning.mjs search|retrieve|index`,
al importar el validador, **ejecutaba la validación heredada y salía** en vez de
buscar.

Además, un recibo declaraba `task_state: VERIFIED_DONE` con la prueba negativa
«Hipotético (no ejecutado)», y el validador lo aceptaba.

## Evidence

- validation: `node scripts/check-agent-learning.mjs` → exit 1 con 6 errores
  (antes); exit 0 (después).
- validation: `node --test "scripts/pruebas/**/*.test.mjs"` → 162/163 con
  `not ok 1 - check-agent-learning.test.mjs` (antes, cambio en stash);
  186/186 (después).
- Negativo: devolver `task_state` a `VERIFIED_DONE` en el recibo de #71 →
  exit 1 con «task_state VERIFIED_DONE sin phases.verify.status "complete"».
- Cada uno de los 16 controles negativos del almacén v2 falla por **su** causa
  (commit inexistente, recuperación posterior al plan, PR afirmado MERGED y
  OPEN, salida de evidencia alterada, ledger reescrito…), no por un error genérico.

## Lesson

Un validador que ningún paso de la puerta ejecuta no es enforcement, es
documentación. Y un archivo de pruebas que no carga no es «un fallo»: son todas
sus pruebas sin medir. El número a mirar es cuántas corrieron, no el color.

## Rule

**SI** se crea o cambia un validador o su archivo de pruebas,
**ENTONCES:**
1. Debe tener un `paso` en `scripts/verify.sh` (y en la autoritativa si es terminal).
2. Importar el módulo **no** debe ejecutarlo: CLI detrás de
   `resolve(process.argv[1]) === fileURLToPath(import.meta.url)`.
3. Se mide la cuenta de pruebas antes y después; si baja o un archivo no carga, es rojo.
4. Una afirmación DONE sin comando ejecutado se degrada con registro en
   `corrections` (was/now/reason), no se reescribe en silencio.

**NO aplica** a scripts de diagnóstico que no afirman nada (`probe-*`, `repro-*`).

## Actualización 2026-09-29 · #233 (UPDATE)

La regla también vale en verde. `pnpm gate` y `pnpm verify` imprimían «ok» sin
decir cuántas pruebas corrieron; sólo al fallar guardaban la salida. Desde
`2f477d8` y el PR #262 ambos publican los recuentos de vitest y node:test en cada
paso que los tenga (p. ej. api 1468 passed | 1 failed | 1 skipped; guiones 293).

## Actualización 2026-09-29 · un push tras una puerta roja (UPDATE)

El orquestador encadenó `pnpm verify:quick 2>&1 | grep …; git push`. La puerta
FALLÓ en lint, pero el `grep` salió con 0 y el `;` dejó correr el push:
`origin/main` recibió un commit con 3 errores de lint. Se corrigió en el commit
siguiente. Regla: el push va **condicionado** al código de salida de la puerta
(`pnpm verify:quick && git push`), nunca detrás de un `;` ni de un filtro
(`| grep` se come el código de salida; en bash, usar `set -o pipefail`).
