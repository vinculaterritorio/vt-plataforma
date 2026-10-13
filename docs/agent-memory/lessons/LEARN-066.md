---
id: LEARN-066
date: 2026-10-09
task: "#343 paso 2: suite completa del API sobre la rama tras la entrega del agente backend"
component: "apps/api/src/contrato-cobertura-de-respuestas.test.ts · apps/api/src/pruebas/contrato.ts"
type: LESSON
memory: procedimental
title: "Lo que sólo se exige en corrida completa no lo acredita una corrida enfocada: el trinquete del contrato y las listas siempre vacías"
status: ACTIVE
confidence: HIGH
tags: [contrato, trinquete, cobertura, openapi, suite-completa, verificacion]
symptoms:
  - "operaciones que no están en ningún lado … De ellas, sólo con listado vacío"
  - "Tests N passed | 5 skipped en una corrida de ficheros sueltos del API"
  - "un esquema gana un campo lista que para un actor llega siempre []"
  - "se añade una operación al contrato y nadie sube la cifra del trinquete"
references:
  - "apps/api/src/contrato-cobertura-de-respuestas.test.ts"
  - "apps/api/src/pruebas/contrato.ts"
  - "specs/001-vs01/contracts/openapi.yaml"
supersedes: []
relations:
  related_to: [LEARN-050, LEARN-043, LEARN-060]
---

# Lo que sólo se exige en corrida completa no lo acredita una corrida enfocada: el trinquete del contrato y las listas siempre vacías

## Observation

El agente backend entregó #343 con «47 ficheros, 937 en verde, 6 omitidas» y el
supervisor re-midió 22 ficheros, 555 en verde y 5 omitidas. Las dos veces las
omitidas eran el trinquete de cobertura del contrato, que con ficheros sueltos
se salta a propósito. La corrida completa (163 ficheros) lo puso en rojo: siete
escrituras de `/challenges` quedaban «sólo con listado vacío». La rama había
añadido al esquema `Challenge` la lista `receivedInvitations`, que a la dueña
le llegaba siempre `[]`; `esListadoVacio` da por vacía una respuesta cuando
todas las listas de objetos presentes en su primer nivel vienen vacías, y esas
siete operaciones sólo las llama la dueña.

El mismo día el CONTRA de #330 y #344 leyó en el diff la otra forma de romperlo:
una operación nueva en el contrato (`updateCapability`) con la cifra del
trinquete fija en 199.

## Evidence

- Corrida completa sobre `c47b564`: 2482 en verde, 2 rojos; el informe
  `apps/api/node_modules/.vt-contrato/_informe.json` listaba `soloVacias: 7`.
- Arreglo en `7d87a20` y `ba6050d`: el campo sólo viaja cuando
  `access = invitation`. Corrida completa siguiente: trinquete 7 de 7, 0 sólo
  vacías, sin tocar la cifra ni las listas de excepción.
- Esa segunda corrida dio 3 rojos de reloj con la CPU al 100 %, verdes a solas
  (40 de 40): una completa bajo carga ajena tampoco es una completa limpia.

## Lesson

Una omitida no es un verde: es una comprobación que no corrió. El trinquete del
contrato mide el conjunto y sólo existe en la corrida completa, así que ninguna
corrida enfocada, por grande que sea, dice nada de él. Y un campo lista en el
primer nivel de un esquema cambia qué cuenta como «respuesta con filas» para
todas las operaciones que devuelven ese esquema.

## Rule

1. Todo cambio que toque `openapi.yaml` o la forma de una respuesta se
   acredita con **una corrida completa del API** antes de darlo por medido; la
   enfocada sirve para construir, no para entregar. Las omitidas se nombran.
2. Un campo lista nuevo en el primer nivel de un esquema compartido: o viaja
   **sólo** a quien puede traerlo con filas (ausente para el resto, y el
   contrato lo dice), o va en un esquema propio. Nunca `[]` fijo para un actor.
3. Una operación nueva en el contrato sube la cifra del trinquete **con la
   cifra que imprime la corrida**, en el mismo cambio y con su línea de
   historial.
4. Arreglar el trinquete nunca es tocar `esListadoVacio`, `coberturaDe`, la
   cifra hacia abajo, `SIN_2XX_QUE_VALIDAR` ni `DESAJUSTES_CONOCIDOS`.

## Confidence Justification

Reproducido en rojo y en verde con corridas completas sobre SHA conocidos, con
la causa leída en `contrato.ts:230`.

## Invalidation Criteria

Si el trinquete pasa a exigirse también en corridas parciales, o si
`esListadoVacio` deja de mirar las listas presentes del primer nivel.
