---
id: LEARN-039
date: 2026-09-28
task: "#250: la unicidad (persona, contexto) de 0065 rompía el reingreso y el cambio de contexto"
component: "db/migrations (vt_session)"
type: RULE
memory: falla
title: "Unicidad sobre una tabla que conserva historia: parcial o ninguna"
status: ACTIVE
confidence: HIGH
tags:
  - migraciones
  - constraints
  - sesiones
  - historia
references:
  - "issue:#250"
  - "issue:#202"
  - "pr:#251"
  - "file:db/migrations/0070_vt_session_sin_unicidad_de_contexto.sql"
  - "file:db/tests/vt-session-reingreso-mismo-contexto.sql"
supersedes: []
symptoms:
  - "500 / duplicate key tras cerrar sesión o al cambiar de contexto"
relations:
  related_to:
    - LEARN-040
---

# Unicidad sobre una tabla que conserva historia: parcial o ninguna

## Observation

`0065` añadió `UNIQUE (vt_identity_id, active_membership_id)` a `vt_session` para cerrar #202 («la app asume unicidad»). Pero `vt_session` no borra: revoca y conserva la fila como evidencia. Con la constraint, una sesión cerrada por logout con el contexto M impedía para siempre que otra sesión de la misma persona fijara M. `rotar()` crea la sesión nueva copiando el contexto antes de revocar la vieja, así que también rompía el primer cambio de contexto y el uso en dos dispositivos. Todo daba 500. Además, `0065` abortaba sobre cualquier base con historia (75 «duplicados» en la copia de `vt_dev`).

## Evidence

Validation ejecutada el 28-09-2026:
- Suite SQL `vt-session-reingreso-mismo-contexto.sql`: 5 de 5 con `0070` y 1 de 5 con la constraint repuesta (re-medido por el supervisor).
- `aceptacion.qa.test.ts -t "#250"`: sin `0070`, 2 fallan con `expected 500 to be 200`.
- QA con Playwright (base clonada): ANTES, reingreso, dos navegadores y X→Y daban 500; DESPUÉS, los cuatro casos dan 200. La firma en el log del API pasa de 5 a 0.
- Puerta: la suite del API pasa de 58 a 19 ficheros en rojo.
- Producción y `vt_dev`, consultadas en sólo lectura, no tenían la constraint; la puerta sí, porque construye la base desde cero.

## Lesson

Una constraint de unicidad sobre una tabla con historia (revocadas, cerradas, versiones) tiene que ser parcial (`WHERE revoked_at IS NULL`) o no existir. Y antes de añadirla hay que leer todo lo que escribe esa tabla: aquí `rotar()` inserta antes de revocar, lo que descartaba hasta la versión parcial. La premisa de un issue («la app asume X») se verifica en el código, no se acepta. Que una migración falle al aplicarse sobre una copia con datos reales es una señal, no algo que haya que «limpiar».

## Rule

Si una migración añade UNIQUE, CHECK o NOT NULL a una tabla que ya tiene filas:
1. Busca cada `INSERT`/`UPDATE` sobre la tabla, en orden (¿inserta antes de revocar?).
2. Aplícala sobre una copia de una base con historia (`CREATE DATABASE … TEMPLATE vt_dev`), nunca sólo sobre una base vacía.
3. Escribe la prueba del camino de usuario que la tabla sostiene (logout y reingreso, dos dispositivos, cambio de contexto).
4. Para revertir una migración que puede estar aplicada en algún sitio, usa una migración nueva e idempotente (`IF EXISTS`); nunca edites la vieja.
