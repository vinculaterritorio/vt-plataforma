---
id: LEARN-057
date: 2026-10-05
task: "Orquestación del backlog del 05-10-2026: 22 issues abiertas con commits en main que parecían listas para cerrar"
component: "gobernanza (cierre de issues), GitHub Project, agente qa"
type: RULE
memory: procedimental
title: "Un commit que nombra una issue no acredita sus criterios: se verifica criterio por criterio antes de proponer el cierre"
status: ACTIVE
confidence: HIGH
tags:
  - cierre
  - evidencia
  - criterios-de-aceptacion
  - falso-verde
  - supervision
symptoms:
  - "una issue abierta tiene commits en main que la nombran (git log --grep) y parece que sólo falta cerrarla"
  - "se propone cerrar un lote de issues después de una corrida global en verde"
  - "el mensaje del commit dice que no se hizo parte del criterio y la issue se da por hecha igual"
references:
  - "file:CLAUDE.md"
  - "file:gobernanza/LEDGER.md"
  - "file:.claude/agents/qa.md"
supersedes: []
relations:
  related_to:
    - LEARN-043
    - LEARN-050
---

# Un commit que nombra una issue no acredita sus criterios: se verifica criterio por criterio antes de proponer el cierre

## Observation

El 05-10-2026 había 51 issues abiertas y 27 tenían commits en el `main` local.
El orquestador clasificó 22 como «cierre» con `git log --grep="#N"` como única
evidencia. Codex, que supervisaba en sólo lectura, objetó que eso las hacía
candidatas a verificación, no cierres. Tres agentes `qa` de sólo lectura leyeron
los criterios de 21 contra el código y las pruebas.

## Evidence

- De las 21 leídas, 7 no cumplían algún criterio: #280, #289, #310, #311, #312,
  #315 y #316.
- #316: el propio commit `29f3266` decía «no se hace aquí la parte de tipos de
  la web ni expectedVersion»; la web no enviaba la versión en ninguna ficha.
- #312: el merge decía «190 de 212» y el criterio pedía cada operación con
  sesión; faltaban 21, sin lista nominal.
- #289: la spec de navegador estaba marcada «ESCRITO SIN CORRER»; al correr por
  primera vez encontró un defecto real del producto (el rol recortado a 1440).
- `pnpm gate` había dado «Todo pasa» sobre ese mismo árbol.

## Lesson

Un número de issue en un mensaje de commit dice que alguien trabajó en ella, no
que sus criterios se cumplan. Una puerta global en verde tampoco: mide lo que
las pruebas existentes afirman, y el criterio que falta es justo el que no
tiene prueba. La unidad de cierre es el criterio, uno por uno, con el fichero o
la prueba que lo sostiene y el resultado de ejecutarla.

## Rule

Antes de proponer el cierre de una issue: tabla criterio → fichero o prueba →
resultado → SHA. Lo que no tenga prueba que lo afirme es NO ACREDITADO, no
«probablemente bien». Si un criterio no se cumple, la issue vuelve a
construcción por lo que falta, con ese remanente escrito en la issue.

## Confidence Justification

Alta: medido sobre 21 issues en una misma jornada, con un tercio fallando la
verificación pese a tener commits y una puerta en verde.

## Invalidation Criteria

Dejaría de valer si el cierre pasara a exigir de forma automática una prueba
enlazada por criterio (por ejemplo, `check-cierres` leyendo la tabla), de modo
que una issue sin ella no pudiera cerrarse.
