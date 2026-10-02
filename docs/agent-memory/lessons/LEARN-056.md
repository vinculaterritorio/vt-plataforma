---
id: LEARN-056
date: 2026-10-02
task: "Admisibilidad entre organizaciones (0081) y su corrección (0082): la Secretaría Técnica leía un borrador cerrado sin enviar"
component: "db/migrations/0081, db/migrations/0082, apps/web (rótulos de visibilidad), RLS de challenge/need/file_asset"
type: RULE
memory: falla
title: "«Estado distinto de borrador» no equivale a «fue enviado»: una visibilidad atada al estado se abre por las aristas que no se pensaron"
status: ACTIVE
confidence: MEDIUM
tags:
  - rls
  - visibilidad
  - ciclo-de-estados
  - privacidad
  - admisibilidad
  - rotulos
symptoms:
  - "una política de lectura para otra organización usa status <> 'draft'"
  - "la pantalla promete «al enviarlo, X podrá leerlo» y existe un camino draft -> closed"
  - "la pantalla de la dueña dice «solo tu organización» mientras otra organización lee la fila"
  - "dos decisiones integradas el mismo día cambian el mismo campo de una respuesta y las pruebas de una esperan lo que la otra retiró"
references:
  - "file:db/migrations/0081_admisibilidad_la_revisa_la_secretaria_tecnica.sql"
  - "file:db/migrations/0082_admisibilidad_solo_lo_enviado.sql"
  - "file:db/migrations/0036_ciclo_del_desafio.sql"
  - "file:db/tests/m03-admisibilidad-solo-lo-enviado.sql"
  - "file:apps/web/src/services/labels.ts"
supersedes: []
relations:
  related_to:
    - LEARN-048
    - LEARN-040
---

# «Estado distinto de borrador» no equivale a «fue enviado»: una visibilidad atada al estado se abre por las aristas que no se pensaron

## Observation

La 0081 compartía un desafío con la organización revisora cuando `status <>
'draft'`. La intención era «cuando la dueña lo envía». Pero el ciclo (0036)
permite `draft -> closed`: un borrador que la empresa cierra sin enviarlo nunca
quedaba legible para la revisora, con su necesidad y sus documentos. Y un
segundo camino: devuelto por antecedentes, reescrito y cerrado sin reenviar.
Además, con la lectura ya compartida, la ficha de la dueña seguía diciendo
«Privada · solo tu organización».

## Evidence

- Antes de la 0082, como `vt_app_runtime` de la revisora: 1 desafío, 1 necesidad
  y 1 documento leídos de un borrador nunca enviado y cerrado.
- `db/tests/m03-admisibilidad-solo-lo-enviado.sql`: 0 PASA y 4 FALLA sin la
  0082; 22 PASA con ella. Con la política devuelta a `status <> 'draft'`: 18 y 4.
- Navegador, 02-10-2026: la revisora leía (HTTP 200) un desafío ya admisible y
  su necesidad mientras la ficha de la dueña decía «solo tu organización».

## Lesson

Un estado describe DÓNDE está una fila, no POR DÓNDE pasó. Atar una visibilidad
a «no está en el estado inicial» la abre por toda arista que salga de ese estado,
incluidas las que nadie tuvo presentes al escribir la política. El hecho que
autoriza —«fue enviado»— necesita su propio dato.

## Rule

1. Una política que comparte filas con otra organización se escribe sobre el
   HECHO que la autoriza (una columna que sólo escribe la transición que lo
   produce), no sobre la negación de un estado.
2. Antes de darla por buena se recorren TODAS las aristas del ciclo que salen de
   los estados privados y se ataca cada una en la suite SQL.
3. Cada política que amplía quién lee lleva, en el mismo cambio, el rótulo de la
   pantalla de la dueña que lo dice.

## Confidence Justification

MEDIUM: defecto reproducido y corregido con rojo/verde y mutación de control.
Una de las tres mutaciones sobrevive (las funciones son redundantes con la
política), así que la suite no acredita cada condición por separado.

## Invalidation Criteria

Si el ciclo del desafío deja de permitir cerrar un borrador, el caso concreto
desaparece; la regla sobre escribir políticas contra hechos sigue valiendo.
