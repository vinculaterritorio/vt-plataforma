---
id: LEARN-043
date: 2026-09-28
task: "Cierre V1.0 readiness: supervisor + agentes de construcción y QA, e integración a main"
component: "proceso (concilio SDD, .claude/agents/)"
type: RULE
memory: procedimental
title: "Construir con dos agentes, verificar como supervisor e integrar a main sin ramas de más"
status: ACTIVE
confidence: HIGH
tags:
  - proceso
  - agentes
  - qa
  - integracion
  - entorno-local
references:
  - "issue:#233"
  - "issue:#250"
  - "issue:#252"
  - "issue:#236"
  - "commit:6f0d90c"
  - "file:.claude/agents/qa.md"
  - "file:.claude/agents/backend.md"
supersedes: []
relations:
  related_to:
    - LEARN-008
---

# Construir con dos agentes, verificar como supervisor e integrar a main sin ramas de más

## Observation

El 28-09-2026 la puerta completa (`pnpm gate`) destapó dos defectos que estaban en producción o a punto de llegar (#250, #252) y que ninguna issue del acta nombraba. Cada uno se resolvió con dos agentes en paralelo: construcción (causa raíz, arreglo mínimo y prueba que falle sin él) y QA (plan de casos y reproducción en el navegador ANTES y DESPUÉS). Encima, el supervisor volvió a medir la evidencia clave.

Tres correcciones del proceso:
- **Entorno.** La puerta desde otro worktree no encontraba el contenedor: hacía falta `COMPOSE_PROJECT_NAME=vt`. El Project del dueño sólo se opera con `GITHUB_TOKEN_CLASIC` (la sesión de `gh` es otra cuenta).
- **Lectura de errores.** Un mensaje de error en el marco de código de vitest («no disponible en producción») no era el error real (`duplicate key`).
- **Ramas.** El dueño cortó la proliferación de ramas («esto no es un árbol»). Se integró todo a `main` con merges `--no-ff`, comprobando que la puerta no empeorara, y se borraron las ramas integradas.

## Evidence

Validation del 28-09-2026:
- `main` `6f0d90c` pasa `verify:quick` 10/10, frente a 8/10 en `666c336`.
- Puerta: 6 de 27 en rojo, todos anteriores, ninguno nuevo. La suite del API pasa de 45 fallos | 883 pasadas | 527 omitidas a 20 | 1438 | 1.
- QA con Playwright: #250 pasa de 3×500 a 4×200 y #252 de 500 a 200 con 1 fila de auditoría con actor.
- La re-medición independiente del supervisor coincidió con la de los agentes en #232, #235, #250, #252 y #236.

## Lesson

La puerta completa encuentra lo que ninguna lista de issues nombra. El agente de construcción y el de QA se corrigen entre sí: QA descubrió que la prueba de #252 no podía fallar (cubría el caso con tenant, no el camino real). El supervisor no firma con el informe de un agente: vuelve a correr el comando. Y cada rama de verificación extra es deuda de integración: se verifica sobre `main` en local y se empuja cuando la puerta no empeora.

## Rule

Por cada issue:
1. **Construcción** (`backend`/`frontend`): diagnóstico con evidencia antes de tocar, arreglo mínimo, prueba que falle sin el arreglo y la puerta con conteos. Si la issue exige decisión de producto, se detiene con opciones.
2. **QA** (`.claude/agents/qa.md`): plan (caso, observable, nivel), base clonada desechable, API y web propias en 3101/3100, dev-login por variable de proceso (nunca Google), Playwright/Chrome DevTools ANTES y DESPUÉS, y un ataque adversarial si la pieza es una verificación.
3. **Supervisor**: re-ejecuta la evidencia clave, revisa que no se debilite ninguna prueba y registra en LEDGER y SESSION_STATE.
4. **Integración**: merge `--no-ff` a `main` en local; `verify:quick` tras cada merge y `pnpm gate` al final. Sólo se empuja si la puerta no empeora; luego `pnpm vigilar` y borrar las ramas integradas. Nada de ramas `integration/*` o `medir/*` persistentes.

Entorno: `COMPOSE_PROJECT_NAME=vt pnpm gate` fuera de `F:\Code\VT`; en Node sobre Git Bash, rutas con `cygpath -w`; lee el error real de vitest, no el marco de código.

## Actualización 2026-09-29 · concurrencia sobre :55432 (UPDATE)

`pnpm gate` con agentes QA y de construcción usando el mismo PostgreSQL a la vez
dio 1 fallo de 1470 (`acunacion-de-pruebas-http`, 500 en vez de 404 a los 5,6 s)
que aislado pasa 3/3. La corrida sin concurrencia dio 28/28. Regla: la puerta que
vale como evidencia se corre con los agentes parados o en otra instancia de
PostgreSQL; los agentes trabajan en worktree y sobre bases `vt_qa*`/`vt_b*`
propias, y al terminar se borran.
