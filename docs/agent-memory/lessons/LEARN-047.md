---
id: LEARN-047
date: 2026-09-29
task: "#240: check-cierres — issues readiness-v1 cerradas sin bloque de evidencia"
component: "scripts/check-cierres.mjs, scripts/vigilar-produccion.mjs"
type: RULE
memory: procedimental
title: "Una issue cerrada no es evidencia: el cierre se mide"
status: ACTIVE
confidence: HIGH
tags:
  - gobernanza
  - evidencia
  - issues
  - falso-verde
symptoms:
  - "el tablero dice hecho y el defecto sigue ahí"
  - "issue cerrada sin comando, salida ni SHA"
references:
  - "issue:#240"
  - "file:scripts/check-cierres.mjs"
  - "file:scripts/pruebas/check-cierres.test.mjs"
  - "commit:9433dec"
supersedes: []
relations:
  related_to:
    - LEARN-042
    - LEARN-046
---

# Una issue cerrada no es evidencia: el cierre se mide

## Observation

El acta del 27-09 halló #71 y #67 cerradas sin haber eliminado la brecha. El
encargo exigía un bloque `## Evidencia` para cerrar, pero nada lo comprobaba. La
primera corrida de `check-cierres`, el 29-09, dio **7 de 8** issues `readiness-v1`
cerradas sin evidencia (#231, #232, #235, #250, #252, #257 y #258). Todas tenían
el trabajo hecho, pero la prueba estaba en PR, commits o el LEDGER, y no donde la
regla la pide.

## Evidence

- validation: `node scripts/check-cierres.mjs` → exit 1, 7 de 8 (antes). Se re-midió cada una sobre `main` y se comentó su evidencia (Toast 20/20 en paralelo con web 535/535; check-agent-learning 29/29; puerta 28/28; check-secretos sin credenciales) → exit 0, 8/8; con #239 y #240 cerradas, 10/10.
- validation: `node --test scripts/pruebas/check-cierres.test.mjs scripts/pruebas/vigilar-produccion.test.mjs` → 70/70. Mutación «un encabezado vacío cuenta» → falla la prueba 2.

## Lesson

Una regla de cierre sin un control que la ejecute se cumple por costumbre, y la
costumbre deriva. Cerrar una issue es una afirmación y, como cualquier otra,
necesita la salida del comando que la sostiene. Además, la evidencia tiene que
volver a medirse **hoy** sobre el código integrado: copiarla del PR repite una
declaración.

## Rule

- No cierres una issue sin `## Evidencia` con comando, salida y SHA de `main`. `pnpm vigilar` y `pnpm check:cierres` lo comprueban.
- Si una issue se cerró sin evidencia, reábrela o re-mide y comenta. No edites el cuerpo viejo.
- Un encabezado vacío no es evidencia. Sin GitHub, el control es NO MEDIDO, nunca verde (LEARN-042).

## Confidence Justification

HIGH: control ejecutado contra el tablero real, antes y después, con mutación de control.

## Invalidation Criteria

Una issue `readiness-v1` cerrada sin bloque `## Evidencia` con contenido que `check-cierres` dé por buena.
