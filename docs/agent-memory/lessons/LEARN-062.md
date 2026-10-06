---
id: LEARN-062
date: 2026-10-06
task: "Lectura completa del tablero el 06-10: el check verify del PR #318 llevaba cuatro días en rojo y detrás del aviso de braces (#319) había tres avisos críticos y uno alto que nadie había visto (#340)"
component: "scripts/verify.sh, pnpm audit, scripts/check-session-state.mjs, .github/workflows/verify.yml, tablero de GitHub"
type: RULE
memory: falla
title: "Un paso de la puerta que se deja en rojo tapa los avisos que llegan después"
status: ACTIVE
confidence: HIGH
tags:
  - falso-verde
  - puerta
  - dependencias
  - tablero
  - backlog-completion
symptoms:
  - "pnpm verify lleva días con el mismo paso en rojo y se da por sabido el motivo"
  - "pnpm audit --audit-level=high falla por un aviso sin versión parcheada y nadie relee la lista"
  - "un pull request abierto tiene un check en rojo y el tablero de issues no lo refleja"
  - "rama main incompatible con HEAD en un pull_request de Actions"
  - "issues con evidencia publicada que no se cierran y esperan otra ronda de supervisión"
references:
  - "file:scripts/check-session-state.mjs"
  - "file:scripts/verify.sh"
  - "file:gobernanza/LEDGER.md"
supersedes: []
relations:
  related_to:
    - LEARN-042
    - LEARN-050
---

# Un paso de la puerta que se deja en rojo tapa los avisos que llegan después

## Observation

El 05-10 `pnpm verify` quedó con un único rojo, la auditoría de dependencias, por
un aviso alto en `braces` sin versión parcheada (#319). Se dejó así a la espera
de una decisión. El 06-10 el mismo paso seguía en rojo, con el mismo color, y
ya no era un aviso: eran tres críticos y dos altos. Uno de los críticos,
`proxy-addr`, es dependencia de producción del API. Nadie lo vio porque el paso
no cambió de color.

El mismo día el dueño señaló que el check `verify` del PR #318 llevaba cuatro
días en rojo. La sesión había leído las issues por `Estado` y no los pull
requests ni sus checks.

## Evidence

- `pnpm audit --json` sobre `6352c75`: 3 critical, 2 high. Tras tres `overrides`
  (`0af1378`): 0 critical, 1 high (`braces`).
- Corrida de Actions 37043568392 (02-10): 15 de 16 pasos en verde; rojo, «rama
  main incompatible con HEAD (ci/238-verify-yml)». El control exigía la rama del
  PR, y eso no tenía salida. Arreglo en `8d09634`: dentro de un `pull_request`
  compara con `GITHUB_BASE_REF`. Corrida 37477070683: ese paso en verde.
- 28 issues en «Evidencia pendiente» sin cerrar desde el 05-10; el 06-10 se
  cerraron las 28 con su bloque `## Evidencia`.

## Lesson

Un rojo conocido no es un rojo medido. Mientras un paso está en rojo, su color
deja de informar: hay que releer su contenido cada vez, o separar lo aceptado de
lo nuevo para que lo nuevo vuelva a poner el paso en rojo por sí mismo.

Leer el tablero es leer también los pull requests abiertos y el log de sus
checks. Y una issue con criterios cumplidos y evidencia se cierra: dejarla
abierta esperando otra ronda de revisión es iterar sobre el proceso.

## Rule

1. Al retomar, `gh pr list --state open --json statusCheckRollup` además de las
   issues. Un check en rojo se toma antes que la cola.
2. Si un paso de `pnpm verify` está en rojo por algo aceptado o pendiente de
   decisión, al retomar se relee su detalle (`pnpm audit --json`, no el color).
3. Una issue con tabla de criterios sin reservas, bloque `## Evidencia` y
   dictamen favorable se cierra en el acto (regla del dueño, 06-10). Si queda
   una parte que es decisión del dueño, se cierra la parte técnica y se nombra
   dónde vive el resto.
4. Un hallazgo se anota en la issue que lo destapó; sólo se abre una nueva si es
   un defecto independiente.

## Confidence Justification

Medido el mismo día con órdenes reproducibles y dos corridas de Actions.

## Invalidation Criteria

Si la auditoría pasa a comparar contra una lista de avisos aceptados con
caducidad (opción A de #319), el punto 2 lo cubre el propio paso y deja de
depender de releerlo a mano.
