---
id: LEARN-059
date: 2026-10-05
task: "pnpm gate en rojo dos veces seguidas sobre bc858eb el 05-10-2026, con pnpm verify en verde sobre el mismo commit"
component: "scripts/verificacion-autoritativa.sh (paso «tests, tipos y lint»), turbo, entorno local"
type: LESSON
memory: falla
title: "La puerta lanzaba diez tareas de turbo a la vez y caía sin defecto de código con la máquina cargada"
status: ACTIVE
confidence: MEDIUM
tags:
  - gate
  - turbo
  - concurrencia
  - falso-rojo
  - entorno
  - carga
symptoms:
  - "pnpm gate falla en «tests, tipos y lint» y pnpm verify pasa sobre el mismo commit"
  - "@vt/api#typecheck sale con código 1 dentro de la puerta sin ningún mensaje de tsc"
  - "pruebas de web agotan sus 15 s dentro de la puerta y pasan a solas"
  - "Timeout calling onTaskUpdate en vitest-worker"
  - "«la suite corrió contra ESTA base» falla con audit_event en 0"
references:
  - "file:scripts/verificacion-autoritativa.sh"
  - "file:scripts/preflight-entorno.mjs"
supersedes: []
relations:
  related_to:
    - LEARN-050
    - LEARN-054
---

# La puerta lanzaba diez tareas de turbo a la vez y caía sin defecto de código con la máquina cargada

## Observation

El paso «tests, tipos y lint» de la puerta era `npx turbo run test typecheck
lint --force`, con la concurrencia por defecto de turbo (diez). Las suites de
web, de componentes y del API corrían a la vez que los tipos y el lint. La
máquina tenía cerca del 50 % de CPU ocupada en reposo por procesos del sistema
y las suites habían crecido ese día.

## Evidence

- Primera corrida sobre `bc858eb`: `tsc --noEmit` del API salió con 1 sin
  escribir ningún error; a solas, exit 0. Como el API no llegó a probarse,
  «la suite corrió contra ESTA base» falló también.
- Segunda corrida: dos pruebas de web agotaron su tiempo y la suite de web
  tardó 169 s frente a unos 40 a solas.
- `pnpm verify`, que corre lo mismo en serie, había pasado minutos antes.
- Con `--concurrency=3` (`8edcc4d`): «Todo pasa», y el paso bajó de 7 min 6 s
  (medido por la mañana) a 5 min 57 s.
- `pnpm preflight --gate` había dicho LISTO las tres veces: mide la CPU antes
  de empezar, no la que la propia puerta va a pedir.

## Lesson

Un rojo de la puerta con verde en `verify` sobre el mismo commit es, antes que
nada, contención. Paralelizar más no siempre acaba antes: con la máquina
cargada, tres a la vez fue más rápido que diez. La causa del `tsc` muerto sin
mensaje no quedó demostrada; se dejó de reproducir al bajar la concurrencia.

## Rule

Si la puerta falla donde `verify` pasa, se mira primero la duración de las
suites dentro de la puerta frente a solas. No se relanza esperando otro
resultado: se arregla la contención. `VT_PUERTA_CONCURRENCIA` cede el valor.

## Confidence Justification

Media: tres corridas en una sola máquina y una sola jornada; la causa exacta
del primer fallo es una inferencia.

## Invalidation Criteria

Si la puerta volviera a caer por tiempos con concurrencia 3, la causa es la
carga de fondo de la máquina y no el paralelismo de turbo.
