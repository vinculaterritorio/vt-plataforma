---
id: LEARN-054
date: 2026-10-02
task: "Integración del 02-10-2026 (0079, 0081): pnpm verify falló en «tests · api» con 16 pruebas rojas que no eran del código"
component: "scripts/preflight-entorno.mjs, scripts/verify.sh, apps/api (suite completa), base local vt_dev"
type: RULE
memory: falla
title: "La suite del API corre contra vt_dev y el preflight sólo mide el esquema de vt"
status: ACTIVE
confidence: MEDIUM
tags:
  - preflight
  - verify
  - migraciones
  - vt_dev
  - falso-rojo
  - entorno
symptoms:
  - "pnpm verify se detiene en «tests · api» justo después de integrar una migración nueva"
  - "fallan sólo los ficheros que prueban lo que trae la migración nueva (16 pruebas en 2 ficheros de 152)"
  - "pnpm preflight dice LISTO y «esquema: vt: N de N migraciones con recibo»"
  - "las mismas pruebas pasan por fichero contra una base efímera construida desde cero"
references:
  - "file:scripts/preflight-entorno.mjs"
  - "file:scripts/verify.sh"
  - "file:scripts/migrar.mjs"
  - "file:docs/operaciones/CI-LOCAL.md"
supersedes: []
relations:
  related_to:
    - LEARN-050
    - LEARN-053
---

# La suite del API corre contra vt_dev y el preflight sólo mide el esquema de vt

## Observation

El 02-10-2026, con `main` en `f702d0e` (0079 y 0081 integradas y aplicadas a la
base `vt` del stack), `pnpm preflight` dio LISTO —`esquema: vt: 69 de 69
migraciones con recibo`— y `pnpm verify` se detuvo en `tests · api`: 2 ficheros
de 152 y 16 pruebas de 2148 en rojo. No era un defecto del código: la suite del
API lee `DATABASE_URL` del `.env`, que apunta a **`vt_dev`**, y a esa base le
faltaban la 0079 y la 0081 (`migrar.mjs` sobre `vt_dev`: «Faltan 2»).

## Evidence

- `node scripts/migrar.mjs` con `DATABASE_MIGRATION_URL` hacia `vt_dev`: 69 en
  disco, 67 aplicadas, faltan `0079` y `0081`.
- Tras `migrar.mjs --aplicar` sobre `vt_dev`, el mismo commit: `pnpm verify`
  exit 0, 17 pasos.
- El preflight del mismo momento medía `vt` (la base del contenedor `vt_api`),
  no la base de la suite.

## Lesson

Hay dos bases locales con dos consumidores: `vt` la usa el stack de Docker y
`vt_dev` la suite del API. Aplicar una migración a una no la aplica a la otra, y
el preflight sólo compara recibos de la primera. Un `verify` rojo en `tests ·
api` inmediatamente después de integrar una migración es, antes que nada, una
base de pruebas sin migrar.

## Rule

Al integrar una migración, antes de `pnpm verify`: `migrar.mjs` (ensayo) contra
la base que usa la suite (`DATABASE_MIGRATION_URL` del `.env`, hoy `vt_dev`) y
`--aplicar` si falta alguna. Mientras el preflight no mida esa base, «LISTO» no
cubre la suite del API.

## Confidence Justification

MEDIUM: medido una vez, con causa y arreglo comprobados (rojo con 67 recibos,
verde con 69, mismo commit). No se midió que sea la única causa posible de un
rojo en ese paso.

## Invalidation Criteria

Deja de valer cuando el preflight compare también los recibos de la base de la
suite, o cuando el dueño decida una sola base local (#281/#283 de la decisión
«base local única» sigue abierta en CLAUDE.md).
