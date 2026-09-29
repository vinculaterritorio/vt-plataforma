---
id: LEARN-041
date: 2026-09-28
task: "#232: la prueba de check-agent-learning fallaba 24/24, no 1; un merge dejó stubs"
component: "scripts/agent-learning-store.mjs"
type: LESSON
memory: falla
title: "Un merge con «keep local» puede cambiar una implementación por stubs"
status: ACTIVE
confidence: HIGH
tags:
  - merge
  - stubs
  - puertas
  - conteo-de-pruebas
references:
  - "issue:#232"
  - "pr:#249"
  - "commit:0ec6c34"
  - "commit:87168b9"
  - "commit:07005d6"
  - "file:scripts/pruebas/check-agent-learning.test.mjs"
supersedes: []
symptoms:
  - "la puerta dice 1 fallo pero fallan todas las pruebas del archivo"
  - "stubs donde había implementación tras un merge"
relations:
  related_to:
    - LEARN-008
---

# Un merge con «keep local» puede cambiar una implementación por stubs

## Observation

El acta vio un solo fallo (`actual 0 / expected 1`) en la prueba de `check-agent-learning`. Medido de verdad, fallaban 24 de 24. El merge `0ec6c34` («keep local learning/ledger state») descartó la implementación real de `07005d6`, y `87168b9` añadió stubs «para compatibilidad con tests»: `validateSchema()` que devolvía siempre válido, `ledgerPrefix = 'L-'` y un `validateStore` async desestructurado como si fuera síncrono. LEARN-024 ya lo había anotado («ES UN STUB») y nadie lo corrigió.

## Evidence

Validation del 28-09-2026:
- `node --test --test-reporter=tap` pasó de 0/24 a 29/29 tras restaurar `07005d6`.
- Se añadieron 4 casos negativos que ejecutan la puerta como proceso.
- Una mutación del control de `type` pone en rojo el caso «invalid type».
- `verify:quick` sobre `main` pasa 10 de 10 tras integrar.

## Lesson

El resumen de un fallo (la última aserción que se ve en un log) no es el recuento. Un «stub para compatibilidad con tests» dentro de un validador es una puerta que no mide nada. Y resolver un conflicto con «me quedo con lo mío» sobre código de verificación puede borrar la implementación en silencio.

## Rule

- Ante un fallo de prueba, cuenta con un reporter que dé totales (`--test-reporter=tap`, `Tests X failed | Y passed`) antes de diagnosticar.
- Si aparece «stub», «compatibilidad» o `return { valid: true }` en código de verificación, busca con `git log -S` la versión real y restáurala. No se escriben pruebas contra el stub.
- En un conflicto de merge sobre `scripts/check-*`, `scripts/*-store*` o pruebas, nunca resuelvas con «ours» sin leer las dos versiones.
