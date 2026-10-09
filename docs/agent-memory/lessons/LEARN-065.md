---
id: LEARN-065
date: 2026-10-09
task: "Orquestación del 09-10: entrega de Agy de #330 y #344 punto 2, 19 h sin integrar"
component: ".claude/encargos · .claude/orquestacion.json · gobernanza/LEDGER.md"
type: RULE
memory: procedimental
title: "Una entrega se integra o se contesta en la sesión en que llega, y hay un solo integrador"
status: ACTIVE
confidence: HIGH
tags: [orquestacion, agentes, integracion, encargo, entrega, supervision]
symptoms:
  - "una rama de un trabajador con commits por delante, árbol limpio y horas esperando"
  - "el trabajador integra él mismo en main o escribe el LEDGER"
  - "un asiento que declara completo un paso que el supervisor midió en rojo"
  - "el trabajador recibe dos notas distintas en una hora"
references:
  - ".claude/encargos/agy-344-arreglos.md"
  - "gobernanza/LEDGER.md"
  - ".claude/orquestacion.json"
supersedes: []
relations:
  related_to: [LEARN-064, LEARN-063, LEARN-043, LEARN-060]
---

# Una entrega se integra o se contesta en la sesión en que llega, y hay un solo integrador

## Observation

Agy entregó #330 y el punto 2 de #344 el 08-10 a las 15:00 (`7b20a78`,
`9b2ee3d`, árbol limpio, comentario en las dos issues). Su encargo decía
«integra la sesión principal» y no decía qué hacer después de entregar. La
sesión principal no integró ni contestó en 19 horas. El 09-10 el dueño le pegó a
Agy el aviso «pieza terminada sin integrar: agy» y Agy, con eso delante, planeó
integrarla él. La sesión principal le respondió primero con una lista de
prohibiciones que además le devolvía la mezcla y la re-medición, y media hora
después con otro encargo distinto. Entre las dos notas Agy mezcló en `main`
(`f17f1c7`) y escribió L-201, `SESSION_STATE.json` y la orquestación,
declarando completo el paso 2 de #343, que el supervisor tenía medido en rojo y
no había escrito en ningún sitio que Agy pudiera leer. El dueño: «Tú eres el
orquestador y supervisor, no puedes responsabilizar a Agy. Tú diste mal la
instrucción».

Después el supervisor leyó «13 intentos fallidos» de Agy como fallos de
`git commit` y le mandó una tercera nota sobre el entrecomillado en PowerShell.
Eran pruebas que agotaban el tiempo de espera con la CPU al 100 %.

## Evidence

- `git reflog` del árbol de Agy: entrega el 08-10 14:58; mezcla de
  `origin/main` el 09-10 10:52, siguiendo la primera nota.
- `main`: `f17f1c7` (11:17) y `14acc01` (11:22), de la sesión de Agy;
  `5dbe4fd` (11:01), el segundo encargo.
- L-202 rectifica L-201. El CONTRA independiente, corrido después, dio
  «aprobar con arreglos» con 5 hallazgos altos sobre lo ya mezclado.
- El registro de la sesión de Agy que pegó el dueño: las órdenes «failed» eran
  `pnpm --dir apps/api test …` con timeout, no commits.

## Lesson

Una entrega sin respuesta no es una cola: es un trabajador sin instrucción, y
va a llenarla con lo que tenga delante. El estado que sólo conoce el supervisor
(una suite en rojo) y no está escrito no existe para nadie más. Dos notas en
una hora no corrigen la primera: se suman. Y diagnosticar al trabajador sin ver
su pantalla produce una nota más, no una solución.

## Rule

1. Una entrega se contesta **en la sesión en que se ve**: o se integra, o se
   devuelve con hallazgos, o se dice por escrito cuándo y por qué espera.
2. Todo encargo termina con «al entregar» y con **la tarea siguiente**, para
   que el trabajador nunca quede esperando.
3. **Un solo integrador**, escrito en el encargo: la sesión principal mezcla en
   `main` y escribe LEDGER, `SESSION_STATE.json` y orquestación. La mezcla con
   `main`, la re-medición y el CONTRA son suyos; no se devuelven al trabajador.
4. Lo que el supervisor mide se escribe en `.claude/orquestacion.json` en el
   momento, también cuando es un rojo.
5. Una instrucción a un trabajador se corrige **reemplazándola entera**, con la
   hora y diciendo que la anterior queda retirada; antes de mandarla se mira su
   árbol (`git reflog`, `git status`) para saber qué hizo ya.
6. No se le manda a un trabajador un arreglo para un fallo que no se ha visto:
   se pide el texto del error o se mira su árbol.
7. Un encargo de arreglos pide **commits pequeños por hallazgo**, no una
   entrega única al final: veintiún hallazgos en un solo bloque son horas sin
   nada que medir.
8. Al informar al dueño, primero se revisa el encargo propio; no se presenta
   como fallo del trabajador lo que la instrucción no decía.

## Confidence Justification

Medido en un día con reflog y commits; el coste fue una mezcla sin CONTRA en
`main`, un asiento falso que hubo que rectificar y más de una hora del dueño.

## Invalidation Criteria

Si el dueño nombra a otro integrador, o si los trabajadores pasan a entregar por
PR con revisión obligatoria (hoy no: sin Actions y sin ramas persistentes).
