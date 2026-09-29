---
id: LEARN-050
date: 2026-09-29
task: "Orquestación del cierre V1.0: e2e y puertas corridas sobre un entorno caído y saturado"
component: "scripts/preflight-entorno.mjs, pnpm e2e, pnpm gate, orquestación de agentes"
type: RULE
memory: procedimental
title: "Comprobar la conexión y el entorno antes de lanzar pruebas"
status: ACTIVE
confidence: HIGH
tags:
  - entorno
  - pruebas
  - orquestacion
  - regla-del-dueno
  - falso-verde
symptoms:
  - "el e2e tarda más de una hora y falla por tiempo agotado o elementos que no aparecen"
  - "fallos que al repetirlos aislados pasan"
  - "docker vt_api y vt_web caídos y nadie lo comprobó"
  - "CPU al 99 % con varios agentes corriendo suites a la vez"
  - "Playwright probó los servidores de otro (reuseExistingServer)"
aliases:
  - "preflight"
  - "WIP=1"
references:
  - "file:scripts/preflight-entorno.mjs"
  - "file:scripts/pruebas/preflight-entorno.test.mjs"
  - "file:apps/web/playwright.config.ts"
supersedes: []
relations:
  related_to:
    - LEARN-043
    - LEARN-042
    - LEARN-044
---

# Comprobar la conexión y el entorno antes de lanzar pruebas

## Observation

El 29-09-2026 el orquestador llegó a tener **hasta diez agentes** a la vez,
contra la regla WIP=1 de CLAUDE.md. Cada uno levantaba sus bases, sus
servidores y sus suites. Consecuencias:

- El e2e de #234 corrió **73 minutos**: 30 fallos, de los que **28 pasaron**
  al repetirlos aislados. Eran ruido de la carga, no defectos.
- Una puerta dio 2 fallos de tiempo con la suite tardando 996 s en lugar de ~180 s.
- `vt_api` y `vt_web` de Docker quedaron **dos horas parados** (los paró el e2e)
  sin que nadie comprobara el entorno. El dueño no podía usar la aplicación.
- El primer uso del control previo midió la CPU al **99 %**. Además, al detener
  los agentes quedaron procesos huérfanos (`next dev`, API, `next build`).

El dueño: «corregir el ambiente antes de lanzarte a probar sin sentido»; «es la
regla de oro base: comprobar conexión, probar ambiente, antes de lanzar 200 test».

## Evidence

- validation: `node scripts/preflight-entorno.mjs` → NO LISTO (CPU 99 %). Tras detener los agentes y matar los huérfanos → LISTO (base ok, API /health 200, web 307, 0 conexiones ajenas, CPU 41 %).
- validation: `pnpm e2e` con la CPU al 90 % → el control lo bloquea y Playwright no arranca.
- validation: `node --test scripts/pruebas/preflight-entorno.test.mjs` 4/4. NO MEDIDO nunca es LISTO.

## Lesson

Una prueba sobre un entorno roto mide el entorno, no el código. Lo que sale de
ahí (fallos de tiempo, «no apareció a tiempo», verdes sobre el servidor de
otro) cuesta horas y tokens de separar. Por eso la comprobación del entorno es
el **primer paso** de cualquier prueba, igual que la de la conexión. La
concurrencia de agentes es parte del entorno: WIP=1 no es burocracia, es lo que
mantiene la CPU y la base en un estado en que las mediciones significan algo.

## Rule

1. Antes de cualquier suite: `pnpm preflight` (stack), `--e2e` o `--gate`. Sólo **LISTO** permite probar. `pnpm e2e` y `pnpm gate` ya lo ejecutan solos y se niegan si no lo está.
2. NO LISTO se arregla antes de seguir: levantar lo caído, liberar puertos, esperar o parar otras corridas. No se «reintenta a ver si pasa».
3. **WIP bajo:** una suite pesada (puerta, e2e, suite completa del API) a la vez en la máquina. Los agentes en paralelo sólo con pruebas acotadas, y ninguno con puerta propia mientras otra corre.
4. Al detener un agente, buscar y terminar sus procesos huérfanos, y borrar sus bases `vt_qa*`/`vt_b*`/`vt_e2e*`.
5. Quien para `vt_api`/`vt_web` para el e2e los restaura al terminar, y el orquestador lo comprueba con `pnpm preflight`.

## Confidence Justification

HIGH. Se midió el entorno roto (CPU 99 %, Docker caído), el efecto (28/30 fallos
no reproducibles) y el control funcionando en los dos sentidos.

## Invalidation Criteria

Una corrida con el control en LISTO que da fallos que no se reproducen aislados:
entonces faltan comprobaciones en el control, y hay que añadirlas.
